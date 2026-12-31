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

#[test]
fn landing_threshold_releases_the_remaining_span_once() {
    let b = fixture(false);
    let mut h = b.spawn();
    let left = b.index("left").unwrap();
    let right = b.index("right").unwrap();
    h.land(&[(left, 1., Vec3::NEG_Y)], 30000.);
    assert!(h.failures().is_empty());
    h.land(
        &[
            (left, 100., Vec3::NEG_Y),
            (left, 120., Vec3::NEG_Y),
            (right, 100., Vec3::NEG_Y),
        ],
        30000.,
    );
    assert_eq!(h.struck(), 2);
    assert_eq!(h.dropped(), 1);
    assert_eq!(h.failures().len(), 3);
    assert_eq!(h.pieces()[2].group, vec![b.index("beam").unwrap()]);
    assert!(h.pieces()[0].linear.y < 0.);
    assert_eq!(h.residual(), (0, 0));
}

#[test]
fn a_queue_longer_than_sixty_four_rounds_drains() {
    let mut b = fixture(false);
    let left = b.index("left").unwrap();
    let right = b.index("right").unwrap();
    let beam = b.index("beam").unwrap();
    // Independent beams sharing the same two feet. Losing one foot
    // overloads every beam, with one overload resolved per analysis.
    for n in 1..100 {
        let mut m = b.members[beam].clone();
        m.name = format!("beam{n:03}").into();
        let upper = b.len();
        for link in &mut m.supports {
            link.edge = b.edges;
            b.edges += 1;
            let lower = &mut b.members[link.lower];
            lower.incoming.push(Incoming {
                upper,
                edge: link.edge,
                t: 0.,
            });
            lower.touches.push(upper);
        }
        b.members.push(m);
    }
    let mut h = b.spawn();
    h.release(&[left]);
    for _ in 0..300 {
        if !h.pending() {
            break;
        }
        h.step(None);
    }
    assert!(!h.pending());
    assert_eq!(h.failures().len(), 101);
    assert_eq!(h.losses().count(), 200);
    assert!(!h.state[right].broken);
    assert_eq!(h.residual(), (0, 0));
    assert!(h.failures().last().unwrap().0 > 64);
}
