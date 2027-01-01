//! Public synthetic input for the native host. No game data or filesystem access.
use super::*;
use serde_json::{json, Value};

pub(super) fn scene() -> Building {
    let local = json!({"basis":[[1,0,0],[0,1,0],[0,0,1]],"p":[0,0,0]});
    let panel = |id: &str, wood: &str, z: f32| {
        let size = [2., 0.3, 0.02];
        json!({
            "id":id,"transform":{"basis":local["basis"],"p":[0,1.6,z]},
            "kind":"beam","axis_index":0,"size":size,"wood":wood,
            "grounded":true,"stack_key":0,"self_weight_N":100.,
            "colliders":[{"shape":"BoxShape3D","local":local,"size":size,"disabled":false}],
            "section_left":1.,"broken":false,"holes":[],"extra_load_N":0.,"extra_points":[]
        })
    };
    let rows = [panel("board", "framing", 0.), panel("stop", "iron", -3.5)];
    let mat = json!({"wood_parameters":{"framing":{"bending":40000000.},"iron":{"bending":200000000.}},
        "hole_weakening":1.6,"joint_moment_Nm":120.,"joint_uplift_N":600.});
    let graph =
        json!({"rests_on":[],"touches":{"board":[],"stop":[]},"holds_up":{"board":[],"stop":[]}});
    Building::import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&mat).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    )
}

pub(super) fn session(scene: &Building) -> Runtime<'_> {
    // Synthetic split work in J/m², the same control as the grain unit test.
    Runtime::new(
        scene,
        Pose {
            eye: Vec3::new(0., 1.6, 3.),
            yaw: 0.,
            pitch: 0.,
        },
        Some(100.),
    )
}

pub(super) const END: u32 = 120;

pub(super) fn script(tick: u32, input: &mut Input) {
    input.forward = tick <= 30;
    input.fire = matches!(tick, 31 | 61);
}

pub(super) fn replay(scene: &Building, hz: u32) -> Runtime<'_> {
    let mut r = session(scene);
    let mut last = Duration::ZERO;
    for i in 1..=hz * 2 {
        let now = Duration::from_nanos(u64::from(i) * 1_000_000_000 / u64::from(hz));
        r.advance(now - last, script);
        last = now;
    }
    r
}

pub(super) fn report(r: &Runtime) -> Value {
    let hits: Vec<_> = r
        .world
        .impacts()
        .iter()
        .map(|h| (h.tick, r.scene.id(h.member)))
        .collect();
    let failed: Vec<_> = r
        .world
        .failures()
        .iter()
        .map(|&(tick, id)| (tick, r.scene.id(id)))
        .collect();
    json!({"scene":"synthetic-range","ticks":r.tick,"hz":HZ,"shots":r.shots,"blocked":r.blocked,
        "travel_mm":(r.pose.eye.distance(r.start.eye)*1000.).round() as u32,
        "hits":hits,"failures":failed,"pieces":r.world.pieces().len(),
        "idle":!r.world.pending() && !r.world.in_flight()})
}

pub(super) fn verify(r: &Runtime) -> Result<(), String> {
    let actual = report(r);
    println!("{actual}");
    let expected = json!({"scene":"synthetic-range","ticks":END,"hz":60,"shots":2,"blocked":0,
        "travel_mm":1000,"hits":[[31,"board"],[32,"stop"],[62,"stop"]],
        "failures":[[31,"board"]],"pieces":2,"idle":true});
    if actual != expected || !r.pose.eye.abs_diff_eq(Vec3::new(0., 1.6, 2.), 1e-5) {
        return Err(format!("Unexpected runtime replay: {actual}"));
    }
    Ok(())
}

/// Keep walking through a shot, then replay the intact approach after reset.
/// The generated recording stays in memory. Playback runs the same player
/// controller and checks each tick's position, blocking member and damage.
pub(super) fn walk_check(scene: &Building) -> Result<(), String> {
    let mut g = session(scene);
    let mut writer = recording::Recorder::new(Vec::new()).map_err(|e| e.to_string())?;
    let mut contacts = Vec::new();
    let mut crossing = None;
    let mut split = None;
    let mut previous = None;
    for (round, end) in [(0, 210), (1, 90)] {
        if round == 1 {
            writer.reset(g.tick).map_err(|e| e.to_string())?;
            g.reset();
            previous = None;
        }
        for tick in 1..=end {
            let input = Input {
                forward: true,
                fire: round == 0 && tick == 91,
                ..Input::default()
            };
            g.step(input);
            writer.tick(&g, input).map_err(|e| e.to_string())?;
            let z = (g.pose.eye.z * 1000.).round() as i32;
            if g.contact != previous {
                contacts.push((round, tick, g.blocker().unwrap_or("clear").to_owned(), z));
                previous = g.contact;
            }
            if round == 0 && z < 0 && crossing.is_none() {
                crossing = Some(tick);
            }
        }
        if round == 0 {
            split = Some(report(&g));
        }
    }
    let bytes = writer.finish().map_err(|e| e.to_string())?;
    let checked = recording::verify(scene, &bytes[..])?;
    let result =
        json!({"contacts":contacts,"crossed_at":crossing,"before_reset":split,"replay":checked});
    if result["contacts"]
        != json!([
            [0, 81, "board", 310],
            [0, 92, "clear", 277],
            [0, 196, "stop", -3190],
            [1, 81, "board", 310]
        ])
        || crossing != Some(101)
        || result["before_reset"]["travel_mm"] != 6190
        || result["before_reset"]["pieces"] != 2
        || result["before_reset"]["failures"] != json!([[91, "board"]])
        || result["before_reset"]["hits"] != json!([[91, "board"], [91, "stop"]])
        || checked["verified_ticks"] != 300
        || checked["resets"] != 1
        || checked["final"]["pieces"] != 0
        || checked["final"]["shots"] != 0
        || checked["final"]["travel_mm"] != 2690
    {
        return Err(format!("Walking check diverged: {result}"));
    }
    println!("{result}");
    Ok(())
}

#[cfg(test)]
mod walk_tests {
    use super::*;
    use glam::Mat3;

    #[test]
    fn walk_shoot_cross_stop_and_reset() {
        walk_check(&scene()).unwrap();
    }

    #[test]
    fn exact_endpoint_stays_blocked_without_creeping() {
        let scene = scene();
        let world = scene.spawn();
        let sweep = |pos, delta| world.walk_capsule(pos, delta, PLAYER_HEIGHT, PLAYER_RADIUS);
        let (p, hit) = sweep(Vec3::Z * 1.31, -Vec3::Z);
        assert_eq!(hit, scene.index("board"));
        assert_eq!(sweep(p, -Vec3::Z), (p, hit));
        assert_eq!(sweep(p, Vec3::X * 0.1).1, None);
        assert_eq!(sweep(p, Vec3::Z).1, None);
    }

    #[test]
    fn bore_alone_does_not_clear_a_body_sized_path() {
        let scene = scene();
        let mut g = session(&scene);
        g.split_work = None;
        for tick in 1..=120 {
            g.step(Input {
                forward: true,
                fire: tick == 10,
                ..Input::default()
            });
        }
        assert_eq!(scene.id(g.world.impacts()[0].member), "board");
        assert!(g.world.failures().is_empty());
        assert_eq!(g.blocker(), Some("board"));
        assert!((g.pose.eye.z - 0.31).abs() < 1e-5);
        g.step(Input {
            back: true,
            ..Input::default()
        });
        assert_eq!(g.blocker(), None);
        assert!(g.pose.eye.z > 0.34);
    }

    #[test]
    fn fast_diagonal_slides_along_a_rotated_board_and_can_go_round() {
        let rotation = Mat3::from_rotation_y(0.65);
        let origin = Vec3::new(4., 0., -2.);
        let scene = scene().placed(origin, rotation, 1);
        let world = scene.spawn();
        let start = origin + rotation * Vec3::Z * 3.;
        let (stop, id) = world.walk_capsule(
            start,
            rotation * Vec3::new(0.5, 0., -10.),
            PLAYER_HEIGHT,
            PLAYER_RADIUS,
        );
        assert_eq!(id, scene.index("board"));
        assert!(stop.abs_diff_eq(origin + rotation * Vec3::new(0.5, 0., 0.31), 1e-5));
        let (side, _) = world.walk_capsule(stop, rotation * Vec3::X, PLAYER_HEIGHT, PLAYER_RADIUS);
        let (past, id) =
            world.walk_capsule(side, -rotation.z_axis * 2., PLAYER_HEIGHT, PLAYER_RADIUS);
        assert_eq!(id, None);
        assert!((past - side).abs_diff_eq(-rotation.z_axis * 2., 1e-5));
    }

    #[test]
    fn opening_is_local_and_works_from_both_sides() {
        let scene = scene();
        let mut a = scene.spawn();
        let b = scene.spawn();
        let cross = |world: &Instance| {
            world.walk_capsule(-Vec3::Z, Vec3::Z * 2., PLAYER_HEIGHT, PLAYER_RADIUS)
        };
        a.release(&[scene.index("board").unwrap()]);
        assert_eq!(cross(&a), (Vec3::Z, None));
        let (position, id) = cross(&b);
        assert_eq!(id, scene.index("board"));
        assert!((position.z + 0.31).abs() < 1e-5);
    }
}
