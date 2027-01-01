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
