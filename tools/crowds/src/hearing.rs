//! Immediate noise and reaction decisions. Godot owns the physics snapshot,
//! the two RNG streams, callback order and the simulation frame counter.
use std::collections::BTreeSet;
pub type Point = [f32; 3];

fn distance(a: Point, b: Point) -> f64 {
    let [x, y, z] = std::array::from_fn(|i| a[i] - b[i]);
    f64::from((x * x + y * y + z * z).sqrt())
}

pub const NO_RAY: f64 = -2.;
pub const MUFFLED: f64 = -1.;

/// Nonnegative results give the radius of localization error. Zero is audible.
/// 0..2 deaf ears, -1 when this listener cannot receive the signal.
pub fn listen(at: Point, loudness: f64, fuse: bool, eye: Point, ears: i32, hit: Point) -> f64 {
    if !(0..=2).contains(&ears) {
        return NO_RAY;
    }
    let d = distance(eye, at);
    if d > loudness {
        return NO_RAY;
    }
    let mut reach = loudness;
    if hit != [f32::INFINITY; 3] && distance(hit, at) > 0.3 {
        reach *= if fuse { 0. } else { 0.5 };
    }
    reach *= 1. - 0.35 * f64::from(ears);
    if d > reach {
        MUFFLED
    } else {
        d * 0.12
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Response {
    Hold,
    Replace,
    Reconsider,
    Start(i64),
}

#[derive(Default)]
pub struct Starts {
    taken: BTreeSet<i64>,
    last_cleanup: i64,
}

impl Starts {
    pub fn reset(&mut self, taken: &[i64]) {
        self.taken.clear();
        self.taken.extend(taken);
        self.last_cleanup = 0;
    }

    pub fn claim(&mut self, now: i64, mut due: i64) -> i64 {
        if now - self.last_cleanup > 600 {
            self.taken = self.taken.split_off(&now);
            self.last_cleanup = now;
        }
        while !self.taken.insert(due) {
            due += 1;
        }
        due
    }
}

#[derive(Clone, Copy)]
pub struct Stimulus {
    pub tick: i64,
    pub hz: i64,
    pub at: Point,
    pub body: Point,
    pub stage: i32,
    pub old_fear: f64,
    pub revealed: bool,
    pub nerve: f64,
    pub shaken: bool,
    pub strength: f64,
    pub reach: f64,
}

impl Stimulus {
    pub fn apply(self, starts: &mut Starts) -> (Response, f64, f64) {
        let d = distance(self.at, self.body);
        let fraction = (1. - d / self.reach).clamp(0., 1.);
        let fear = self.strength * (0.15 + 0.85 * fraction) + if self.shaken { 0.15 } else { 0. };
        let response = if self.stage == 0 {
            let reserve = 0.15 * self.nerve.clamp(0., 1.) * if self.shaken { 0.5 } else { 1. };
            let delay = 0.15 + reserve + 0.2 * (d / 60.).clamp(0., 1.);
            let ticks = ((d / 343. + delay) * self.hz as f64).ceil() as i64;
            Response::Start(starts.claim(self.tick, self.tick + ticks.max(1)))
        } else if fear <= self.old_fear && !self.revealed {
            Response::Hold
        } else if self.stage == 3 && self.old_fear <= self.nerve && fear > self.nerve {
            Response::Reconsider
        } else {
            Response::Replace
        };
        (response, d, fear)
    }
}

/// Called on the character's actual tick. A sleeping listener might tick late.
pub fn start(tick: i64, due: i64, elapsed: f64, unseen_shot: bool, fear: f64, nerve: f64) -> i32 {
    if tick < due || elapsed < 0. {
        0
    } else if unseen_shot && fear <= nerve {
        2
    } else {
        1
    }
}

/// The host resolves the current target and nearby allies before applying a note.
pub fn plausible(at: Point, last: Point, age: f64) -> bool {
    if last == [f32::INFINITY; 3] {
        return false;
    }
    let dx = at[0] - last[0];
    let dz = at[2] - last[2];
    f64::from((dx * dx + dz * dz).sqrt()) <= 3. + 2. * age.min(15.)
}

/// Presume the hunted target (+1), react to a fuse (-1), startle (-2), or ignore.
pub fn alert(kind: &str, calm: bool, target_possible: bool, ally_near: bool) -> i32 {
    match kind {
        "footsteps" | "gunshot" | "shout" | "speech" | "scuffle"
            if target_possible && !ally_near =>
        {
            1
        }
        "fuse" => -1,
        "gunshot" if calm => -2,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const EMPTY: Point = [f32::INFINITY; 3];
    fn shot() -> Stimulus {
        Stimulus {
            tick: 7,
            hz: 60,
            at: [0.; 3],
            body: [0.; 3],
            stage: 0,
            old_fear: 0.,
            revealed: false,
            nerve: 0.,
            shaken: false,
            strength: 1.,
            reach: 40.,
        }
    }
    #[test]
    fn range_edges() {
        let at = [0.; 3];
        assert_eq!(listen(at, 10., false, [10., 0., 0.], 0, EMPTY), 1.2);
        assert_eq!(listen(at, 10., false, [5., 0., 0.], 0, [1.; 3]), 0.6);
        assert_eq!(listen(at, 10., false, [3.5, 0., 0.], 1, [1.; 3]), MUFFLED);
        assert_eq!(listen(at, 10., false, [3., 0., 0.], 2, EMPTY), 0.36);
        assert_eq!(
            listen(at, 10., true, [1.; 3], 0, [0.29, 0., 0.]),
            3f32.sqrt() as f64 * 0.12
        );
        assert_eq!(listen(at, 10., true, [1.; 3], 0, [0.3, 0., 0.]), MUFFLED);
        assert_eq!(listen(at, 10., true, at, 0, [1.; 3]), 0.);
        assert_eq!(listen(at, 10., true, at, -1, EMPTY), NO_RAY);
    }
    #[test]
    fn reservations_are_shared_and_expire() {
        let mut q = Starts::default();
        q.reset(&[17]);
        assert_eq!(shot().apply(&mut q).0, Response::Start(16));
        assert_eq!(shot().apply(&mut q).0, Response::Start(18));
        q.claim(702, 710);
        assert_eq!(q.taken.len(), 1);
        assert_eq!(start(17, 18, 0., true, 0., 0.), 0);
        assert_eq!(start(20, 18, 0., true, 0., 0.), 2);
    }
    #[test]
    fn seen_shooter_and_escalation() {
        let mut q = Starts::default();
        let mut s = shot();
        s.stage = 3;
        s.old_fear = 1.;
        assert_eq!(s.apply(&mut q).0, Response::Hold);
        s.revealed = true;
        assert_eq!(s.apply(&mut q).0, Response::Replace);
        s.old_fear = 0.;
        assert_eq!(s.apply(&mut q).0, Response::Reconsider);
        assert!(q.taken.is_empty());
    }
    #[test]
    fn anonymous_alert_priority() {
        assert_eq!(alert("gunshot", true, true, false), 1);
        assert_eq!(alert("gunshot", true, true, true), -2);
        assert_eq!(alert("gunshot", false, true, true), 0);
        assert_eq!(alert("fuse", true, true, false), -1);
        assert_eq!(alert("glass", true, true, false), 0);
    }
    #[test]
    fn horizontal_hunt_radius_caps() {
        assert!(plausible([33., 22., 0.], [0.; 3], 50.));
        assert!(!plausible([33.1, 0., 0.], [0.; 3], 50.));
        assert!(!plausible([0.; 3], EMPTY, 1.));
    }
}
