//! Native host. The clock and device events stay outside saltcreek-sim.
mod desktop;
mod range;
mod recording;

use glam::Vec3;
use saltcreek_sim::{
    western::{Building, Instance},
    Ray, TICKS_PER_SECOND,
};
use std::time::Duration;

pub fn run(args: &[String]) -> Result<(), String> {
    let scene = range::scene();
    match args {
        [] => desktop::run(&scene, false, None, false),
        [arg] if arg == "--free" => desktop::run(&scene, false, None, true),
        [arg] if arg == "--walk-check" => range::walk_check(&scene),
        [arg] if arg == "--window-smoke" => desktop::run(&scene, true, None, false),
        [flag, path] if flag == "--record" => desktop::run(&scene, false, Some(path), false),
        [mode, flag, path] if mode == "--window-smoke" && flag == "--record" =>
            desktop::run(&scene, true, Some(path), false),
        [flag, path] if flag == "--replay" => recording::play(&scene, path),
        [arg] if arg == "--headless" => range::verify(&range::replay(&scene, 60)),
        _ => Err("usage: saltcreek-engine runtime [--free | --walk-check | --headless | --replay FILE | [--window-smoke] [--record FILE.screplay]]".into()),
    }
}

const HZ: u32 = TICKS_PER_SECOND;
const STEP: f32 = 1. / HZ as f32;
// Store nanoseconds multiplied by Hz. Rounding 1/60 s each tick would drift.
const TICK: u128 = 1_000_000_000;
const MAX_STEPS: u128 = 8;
const EYE_HEIGHT: f32 = 1.6;
const PLAYER_HEIGHT: f32 = 1.8;
const PLAYER_RADIUS: f32 = 0.30;

#[derive(Default)]
struct Clock {
    phase: u128,
    discarded: u128,
}

impl Clock {
    fn advance(&mut self, elapsed: Duration) -> u32 {
        self.phase += elapsed.as_nanos() * u128::from(HZ);
        let due = self.phase / TICK;
        self.phase %= TICK;
        // Drop wall time on long stalls, never skip simulation tick IDs.
        self.discarded += due.saturating_sub(MAX_STEPS);
        due.min(MAX_STEPS) as u32
    }

    fn until_tick(&self) -> Duration {
        Duration::from_nanos((TICK - self.phase).div_ceil(u128::from(HZ)) as u64)
    }
}

#[derive(Default, Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    forward: bool,
    back: bool,
    left: bool,
    right: bool,
    up: bool,
    down: bool,
    turn_left: bool,
    turn_right: bool,
    fire: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Pose {
    eye: Vec3,
    yaw: f32,
    pitch: f32,
}

impl Pose {
    fn update(&mut self, keys: &Input, world: Option<&Instance>) -> (Ray, Option<usize>) {
        let axis = |a: bool, b: bool| (a as i8 - b as i8) as f32;
        self.yaw += axis(keys.turn_right, keys.turn_left) * 1.5 * STEP;
        self.pitch = (self.pitch + axis(keys.up, keys.down) * 1.5 * STEP).clamp(-1.5, 1.5);
        let (sin, cos) = self.yaw.sin_cos();
        let forward = Vec3::new(sin, 0., -cos);
        let right = Vec3::new(cos, 0., sin);
        let motion = forward * axis(keys.forward, keys.back) + right * axis(keys.right, keys.left);
        let delta = motion.normalize_or_zero() * (2. * STEP);
        let contact = if let Some(world) = world {
            let offset = Vec3::Y * EYE_HEIGHT;
            let (feet, member) =
                world.walk_capsule(self.eye - offset, delta, PLAYER_HEIGHT, PLAYER_RADIUS);
            self.eye = feet + offset;
            member
        } else {
            self.eye += delta;
            None
        };
        let (elevation, flat) = self.pitch.sin_cos();
        (Ray(self.eye, forward * flat + Vec3::Y * elevation), contact)
    }
}

struct Runtime<'a> {
    scene: &'a Building,
    world: Instance<'a>,
    start: Pose,
    pose: Pose,
    clock: Clock,
    input: Input,
    paused: bool,
    tick: u32,
    shots: u32,
    blocked: u32,
    free_camera: bool,
    contact: Option<usize>,
    split_work: Option<f32>,
}

impl<'a> Runtime<'a> {
    fn new(scene: &'a Building, start: Pose, split_work: Option<f32>) -> Self {
        Self {
            scene,
            world: scene.spawn(),
            start,
            pose: start,
            clock: Clock::default(),
            input: Input::default(),
            paused: false,
            tick: 0,
            shots: 0,
            blocked: 0,
            free_camera: false,
            contact: None,
            split_work,
        }
    }

    fn pause(&mut self, paused: bool) {
        self.paused = paused;
        self.input = Input::default();
        self.clock.phase = 0;
    }

    fn reset(&mut self) {
        let paused = self.paused;
        let free_camera = self.free_camera;
        *self = Self::new(self.scene, self.start, self.split_work);
        self.paused = paused;
        self.free_camera = free_camera;
    }

    fn blocker(&self) -> Option<&str> {
        self.contact.map(|id| self.scene.id(id))
    }

    // Apply recorded input at tick boundaries even if one wake spans several ticks.
    fn advance(&mut self, elapsed: Duration, mut before: impl FnMut(u32, &mut Input)) {
        self.drive(elapsed, &mut before, |_, _| Ok(())).unwrap()
    }

    fn drive(
        &mut self,
        elapsed: Duration,
        mut before: impl FnMut(u32, &mut Input),
        mut after: impl FnMut(&Self, Input) -> std::io::Result<()>,
    ) -> std::io::Result<()> {
        if self.paused {
            return Ok(());
        }
        for _ in 0..self.clock.advance(elapsed) {
            before(self.tick + 1, &mut self.input);
            let command = self.input;
            self.step(command);
            after(self, command)?;
        }
        Ok(())
    }

    fn step(&mut self, command: Input) {
        self.tick += 1;
        self.input = command;
        // Movement precedes fire. A split removes the blocker on the next sweep.
        let (ray, contact) = self
            .pose
            .update(&self.input, (!self.free_camera).then_some(&self.world));
        self.contact = contact;
        // Each press is consumed once. Never defer a shot to a different aim.
        let mut fire = None;
        if std::mem::take(&mut self.input.fire) {
            if self.world.in_flight() {
                self.blocked += 1;
            } else {
                self.shots += 1;
                fire = Some(ray);
            }
        }
        let first = self.world.impacts().len();
        self.world.step(fire);
        if let Some(work) = self.split_work {
            for i in first..self.world.impacts().len() {
                self.world.split_from_hit(i, work);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_cadence_does_not_change_hits_or_failures() {
        let scene = range::scene();
        let expected = range::replay(&scene, 60);
        range::verify(&expected).unwrap();
        for hz in [24, 30, 59, 90, 144, 240] {
            let actual = range::replay(&scene, hz);
            assert_eq!(actual.pose, expected.pose);
            assert_eq!(range::report(&actual), range::report(&expected), "{hz} Hz");
        }
    }

    #[test]
    fn clock_carries_fraction_and_bounds_a_stall() {
        let mut c = Clock::default();
        assert_eq!(c.advance(Duration::from_nanos(16_666_666)), 0);
        assert_eq!(c.until_tick(), Duration::from_nanos(1));
        assert_eq!(c.advance(Duration::from_nanos(1)), 1);
        assert_eq!(c.advance(Duration::from_secs(1)), 8);
        assert_eq!(c.discarded, 52);
        assert_eq!(c.advance(Duration::ZERO), 0);
    }

    #[test]
    fn pause_cancels_pending_controls_and_reset_restores_the_board() {
        let b = range::scene();
        let mut r = range::session(&b);
        r.input.fire = true;
        r.input.right = true;
        r.advance(Duration::from_millis(10), |_, _| {});
        r.pause(true);
        r.advance(Duration::from_secs(60), |_, _| panic!());
        r.pause(false);
        r.advance(Duration::from_millis(20), |_, _| {});
        assert_eq!((r.tick, r.shots, r.pose), (1, 0, r.start));
        for _ in 0..2 {
            r.input.fire = true;
            r.advance(Duration::from_millis(50), |_, _| {});
            assert_eq!(r.shots, 1);
            assert_eq!(r.world.pieces().len(), 2);
            r.reset();
            assert_eq!(r.tick, 0);
            assert!(r.world.impacts().is_empty() && r.world.pieces().is_empty());
        }
    }

    #[test]
    fn rapid_fire_while_busy_cannot_retarget_or_panic() {
        let b = range::scene();
        let mut r = range::session(&b);
        r.advance(Duration::from_millis(100), |tick, keys| {
            keys.fire = tick <= 2
        });
        assert_eq!((r.shots, r.blocked), (1, 1));
        assert_eq!(r.world.impacts().len(), 2);
    }

    #[test]
    fn turning_changes_the_shot_and_diagonals_do_not_move_faster() {
        let b = range::scene();
        let mut r = range::session(&b);
        r.input.turn_right = true;
        for _ in 0..10 {
            r.advance(Duration::from_millis(100), |_, _| {});
        }
        r.input = Input {
            fire: true,
            forward: true,
            left: true,
            ..Input::default()
        };
        r.advance(Duration::from_millis(100), |_, _| {});
        assert!((r.pose.eye.distance(r.start.eye) - 0.2).abs() < 1e-5);
        assert_eq!(r.shots, 1);
        assert!(r.world.impacts().is_empty());
    }
}
