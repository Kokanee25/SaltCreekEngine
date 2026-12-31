//! End-to-end native regression. A release drops two connected blocks.
//! Only a sufficiently energetic impact may break the separate target.
use super::*;
use serde_json::json;

pub fn run() {
    let trace = std::env::args_os().any(|arg| arg == "--trace");
    contacts::check_strike_energy();
    contacts::joist_landing();
    let mut rows = vec![];
    let identity = json!({"p":[0,0,0],"basis":[[1,0,0],[0,1,0],[0,0,1]]});
    let mut add = |id: &str, p: [f32; 3], size: [f32; 3], grounded: bool, kg: f32| {
        rows.push(json!({
            "id":id,"kind":"board","wood":"framing","axis_index":0,"grounded":grounded,
            "self_weight_N":kg*9.81,"size":size,"stack_key":if grounded{0}else{1},
            "transform":{"p":p,"basis":identity["basis"]},
            "colliders":[{"shape":"BoxShape3D","local":identity,"disabled":false,"size":size}],
            "broken":false,"section_left":1.0,"holes":[],"extra_load_N":0,"extra_points":[]
        }));
    };
    // A narrow rear ledge drops clear of the target. The falling pair
    // must strike it directly, without the ledge cushioning the blow.
    add("support", [0., 2.4, -0.15], [0.3, 0.1, 0.05], true, 1.);
    add("target", [0., 0., 0.], [1.5, 0.1, 0.16], true, 10.);
    for (name, x) in [("a", -0.125), ("b", 0.125)] {
        add(name, [x, 2.6, 0.], [0.25, 0.3, 0.3], false, 50.);
    }
    let graph = json!({
        "holds_up":{"support":["a","b"],"target":[],"a":[],"b":[]},
        "touches":{"support":["a","b"],"target":[],"a":["support","b"],"b":["support","a"]},
        "rests_on":[{"from":"a","to":"support","index":0,"at":[-0.1,2.45,-0.14],"box":null},
                    {"from":"b","to":"support","index":0,"at":[0.1,2.45,-0.14],"box":null}]
    });
    let materials = json!({"wood_parameters":{"framing":{}},"joint_moment_Nm":120.,"joint_uplift_N":600.,"hole_weakening":1.6});
    let b = Building::import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&materials).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    );
    for (toughness, should_break, limit, split) in [
        (3000., true, None, false),
        (3000000., false, None, false),
        (3000000., false, Some(1e6), false),
        (3000000., false, Some(0.1), true),
        (3000., true, Some(0.1), true),
    ] {
        let mut context = json!({"boxes":[],"ground":[],"speed":1.5,"toughness":toughness});
        if let Some(v) = limit {
            context["group_break_j_kg"] = json!(v);
        }
        let engine = contacts::Engine::new(&context);
        let mut w = engine.create(&b);
        let mut h = b.spawn();
        h.release(&[b.index("support").unwrap()]);
        assert_eq!(h.dropped(), 2);
        assert_eq!(h.pieces().len(), 2);
        assert_eq!(h.pieces()[1].group.len(), 2);
        assert!((h.pieces()[1].mass - 100.).abs() < 0.01);
        for t in 0..120 {
            h.step(None);
            w.advance(&h, t);
            w.feedback(&mut h, trace.then_some(("landing", t)));
            if t < 20 {
                assert_eq!(h.struck(), 0);
                assert!(!h.pieces()[1].retired);
            }
        }
        assert_eq!(h.pieces()[1].retired, split);
        if split {
            let children: Vec<_> = h
                .pieces()
                .iter()
                .filter(|p| p.group.is_empty() && matches!(b.id(p.source), "a" | "b"))
                .collect();
            assert_eq!(children.len(), 2);
            assert_ne!(children[0].source, children[1].source);
            assert!((children[0].mass + children[1].mass - 100.).abs() < 0.001);
            assert!(children
                .iter()
                .all(|p| p.center.y < 1. && p.linear.is_finite()));
            assert_eq!(h.dropped(), 2);
        }
        let target = b.index("target").unwrap();
        assert_eq!(h.struck(), usize::from(should_break));
        assert_eq!(
            h.failures().iter().any(|&(_, id)| id == target),
            should_break
        );
        assert!(!h.pending());
        assert_eq!(h.residual(), (0, 0));
        println!(
            "toughness={toughness} split={split} impact_breaks={}",
            h.struck()
        );
    }
}
