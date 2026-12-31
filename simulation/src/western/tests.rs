use super::*;
use serde_json::json;

// A small public regression fixture. Two feet share a beam. Removing
// either leaves a cantilever that exceeds the joint moment limit.
fn fixture(reversed: bool) -> Building {
    let pose = json!({"basis":[[1,0,0],[0,1,0],[0,0,1]],"p":[0,0,0]});
    let make = |id: &str, grounded: bool, x: f32| {
        let size = if grounded {
            [0.1, 0.1, 0.1]
        } else {
            [2., 0.1, 0.02]
        };
        let mut v = json!({
            "id":id,"transform":pose,"axis_index":0,"kind":"beam","size":size,
            "wood":"framing","grounded":grounded,"stack_key":if grounded{0}else{1},
            "self_weight_N":200.,"colliders":[{"shape":"BoxShape3D","local":pose,"size":size,"disabled":false}],
            "section_left":1.,"broken":false,"holes":[],"extra_load_N":0.,"extra_points":[]
        });
        v["transform"]["p"] = json!([x, if grounded { 0 } else { 1 }, 0]);
        v
    };
    let mut rows = vec![
        make("left", true, -1.),
        make("right", true, 1.),
        make("beam", false, 0.),
    ];
    if reversed {
        rows.reverse()
    }
    let mat = json!({"wood_parameters":{"framing":{"bending":40000000.}},
        "hole_weakening":1.6,"joint_moment_Nm":120.,"joint_uplift_N":600.});
    let graph = json!({
        "rests_on":[{"from":"beam","index":1,"to":"right","at":[1,1,0],"box":null},
                    {"from":"beam","index":0,"to":"left","at":[-1,1,0],"box":null}],
        "touches":{"left":["beam"],"right":["beam"],"beam":["left","right"]},
        "holds_up":{"left":["beam"],"right":["beam"],"beam":[]}
    });
    Building::import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&mat).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    )
}
#[test]
fn independent_copies_and_reordered_inputs() {
    for reversed in [false, true] {
        let b = fixture(reversed);
        let mut h = b.spawn();
        let mut other = h.clone();
        let beam = b.index("beam").unwrap();
        let left = b.index("left").unwrap();
        assert_eq!(h.load(left).0, 300.);
        h.release(&[left]);
        assert_eq!(h.failures(), &[(0, left), (0, beam)]);
        assert_eq!(h.losses().count(), 2);
        assert!(other.failures().is_empty());
        let ray = Ray(Vec3::new(0., 1., -1.), Vec3::Z);
        other.step(Some(ray));
        assert_eq!(other.impacts()[0].member, beam);
        assert!(other.impacts()[0].after > 0.);
        assert_eq!(other.losses().count(), 0);
        for _ in 0..35 {
            other.step(None)
        }
        other.step(Some(ray));
        assert_eq!(
            other.impacts().len(),
            1,
            "open hole blocks the repeated ray"
        );
    }
}
