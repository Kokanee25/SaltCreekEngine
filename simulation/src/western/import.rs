use super::*;
use serde_json::Value;
use std::collections::HashMap;

fn num(x: &Value) -> f64 {
    x.as_f64().expect("expected number")
}
fn point(x: &Value) -> Vec3 {
    let p = Vec3::new(num(&x[0]) as _, num(&x[1]) as _, num(&x[2]) as _);
    assert!(p.is_finite());
    p
}
fn basis(x: &Value) -> Mat3 {
    Mat3::from_cols(point(&x[0]), point(&x[1]), point(&x[2]))
}

// Legacy exports omit the shot table. Preserve the game material categories
// for that format. A present table must cover every imported member.
fn resistance(materials: &Value, wood: &str) -> f64 {
    let rate = if let Some(table) = materials.get("resistance_by_wood") {
        table[wood].as_f64().expect("missing material resistance")
    } else {
        match wood {
            "weathered_pine" | "painted_ochre" | "painted_rust" | "painted_white"
            | "painted_red" | "painted_green" | "sign" => 42.,
            "floor" => 48.,
            "framing" => 55.,
            "dark_trim" => 70.,
            "glass" => 8.,
            "iron" => 4000.,
            _ => 120.,
        }
    };
    assert!(rate.is_finite() && rate > 0., "invalid material resistance");
    rate
}

fn member(v: &Value, materials: &Value) -> Member {
    let size = point(&v["size"]);
    let transform = &v["transform"];
    let frame = basis(&transform["basis"]);
    let axis = v["axis_index"].as_u64().unwrap() as usize;
    let kind = v["kind"].as_str().unwrap();
    let wood = v["wood"].as_str().unwrap();
    let params = &materials["wood_parameters"][wood];
    let shapes = v["colliders"].as_array().unwrap();
    assert_eq!(shapes.len(), 1);
    let shape = &shapes[0];
    assert!(shape["shape"] == "BoxShape3D" && shape["disabled"] == false);
    assert_eq!(point(&shape["local"]["p"]), Vec3::ZERO);
    assert_eq!(basis(&shape["local"]["basis"]), Mat3::IDENTITY);
    assert!(v["extra_load_N"] == 0. && v["extra_points"].as_array().unwrap().is_empty());
    assert!(
        v["section_left"] == 1.
            && v["broken"] == false
            && v["holes"].as_array().unwrap().is_empty()
    );
    let collider = point(&shape["size"]) * 0.5;
    assert!(size.min_element() > 0. && collider.min_element() > 0. && axis < 3);
    assert!((frame.transpose() * frame).abs_diff_eq(Mat3::IDENTITY, 1e-5));
    let upright = frame.col(axis).normalize().y.abs() > 0.7;
    let [mut deep, mut wide] = [[1, 2], [0, 2], [0, 1]][axis];
    if frame.col(wide).normalize().y.abs() > frame.col(deep).normalize().y.abs() {
        std::mem::swap(&mut deep, &mut wide);
    }
    let h = (size[deep] as f64).max(0.001);
    let b = (size[wide] as f64).max(0.001);
    let capacity = match kind {
        "stud" | "post" | "cripple" if upright => {
            let k = num(&materials[if kind == "post" {
                "free_buckling_factor"
            } else {
                "braced_buckling_factor"
            }]);
            let inertia = h.max(b) * h.min(b).powi(3) / 12.;
            let euler = std::f64::consts::PI.powi(2) * num(&params["stiffness"]) * inertia
                / (k * size[axis] as f64).powi(2);
            Some(euler.min(num(&params["compression"]) * b * h))
        }
        "joist" | "floor_board" | "plate" | "beam" | "header" | "ledger" | "rafter"
        | "roof_board" | "ridge" | "furniture_top" | "cap" | "bent_sill" | "stringer" | "girt"
            if !upright =>
        {
            Some(num(&params["bending"]) * b * h * h / 6.)
        }
        _ => None,
    };
    Member {
        name: v["id"].as_str().unwrap().into(),
        center: point(&transform["p"]),
        basis: frame,
        size,
        collider,
        axis,
        upright,
        grounded: v["grounded"].as_bool().unwrap(),
        weight: num(&v["self_weight_N"]),
        capacity,
        resistance: resistance(materials, wood),
        timber: matches!(
            wood,
            "weathered_pine"
                | "painted_ochre"
                | "painted_rust"
                | "painted_white"
                | "painted_red"
                | "painted_green"
                | "sign"
                | "floor"
                | "framing"
                | "dark_trim"
                | "oak"
                | "walnut"
                | "green_pine"
                | "rough"
                | "saloon_red"
        ),
        stiffness: params["stiffness"].as_f64().unwrap_or(0.) as f32,
        supports: vec![],
        incoming: vec![],
        touches: vec![],
        partners: vec![],
    }
}

// A wide bearing contributes at both ends of its contact patch.
fn taps(m: &Member, bounds: &Value, at: Vec3) -> [f64; 2] {
    if bounds.is_null() {
        return [m.project(at); 2];
    }
    let min = point(&bounds[0]);
    let size = point(&bounds[1]);
    let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
    for i in 0..8 {
        let t = m.project(
            min + size * Vec3::new((i & 1) as _, ((i >> 1) & 1) as _, ((i >> 2) & 1) as _),
        );
        lo = lo.min(t);
        hi = hi.max(t);
    }
    if hi - lo > 0.1 {
        [lo, hi]
    } else {
        [(lo + hi) * 0.5; 2]
    }
}

impl Building {
    /// Import the intact box-member format. Panics on malformed or unsupported
    /// fixtures. Source IDs, not row positions, identify every endpoint.
    pub fn import(rows: &[u8], materials: &[u8], graph: &[u8]) -> Self {
        let mat: Value = serde_json::from_slice(materials).unwrap();
        let mut rows: Vec<Value> = serde_json::from_slice(rows).unwrap();
        for row in &rows {
            assert!(
                row["id"].as_str().is_some_and(|id| !id.trim().is_empty()),
                "empty source ID"
            );
        }
        rows.sort_unstable_by(|a, b| {
            num(&a["stack_key"])
                .total_cmp(&num(&b["stack_key"]))
                .then_with(|| a["id"].as_str().cmp(&b["id"].as_str()))
        });
        let mut members: Vec<_> = rows.iter().map(|v| member(v, &mat)).collect();
        let ids: HashMap<_, _> = rows
            .iter()
            .enumerate()
            .map(|(i, v)| (v["id"].as_str().unwrap(), i))
            .collect();
        assert_eq!(ids.len(), members.len(), "duplicate source ID");
        let index = |v: &Value| ids[v.as_str().unwrap()];
        let g: Value = serde_json::from_slice(graph).unwrap();
        let links = g["rests_on"].as_array().unwrap();
        let mut ordered: Vec<_> = links.iter().collect();
        ordered.sort_unstable_by_key(|e| (index(&e["from"]), e["index"].as_u64().unwrap()));
        for (edge, e) in ordered.into_iter().enumerate() {
            let (u, l) = (index(&e["from"]), index(&e["to"]));
            assert!(l < u, "support graph must follow stack order");
            assert_eq!(e["index"], members[u].supports.len());
            let at = point(&e["at"]);
            let taps = taps(&members[u], &e["box"], at);
            let t = members[l].project(at);
            members[u].supports.push(Bearing {
                lower: l,
                edge,
                taps,
            });
            members[l].incoming.push(Incoming { upper: u, edge, t });
        }
        for i in 0..members.len() {
            let m = &members[i];
            assert!(
                m.grounded || !m.supports.is_empty(),
                "floating member {}",
                m.name
            );
            let values = |key: &str| {
                g[key][&*m.name]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(index)
                    .collect::<Vec<_>>()
            };
            let mut reverse = values("holds_up");
            reverse.sort_unstable();
            assert!(reverse
                .iter()
                .copied()
                .eq(m.incoming.iter().map(|s| s.upper)));
            let touches = values("touches");
            let partners = if rows[i]["kind"] == "rafter" {
                touches
                    .iter()
                    .copied()
                    .filter(|&j| {
                        rows[j]["kind"] == "rafter"
                            && !m.direction().abs_diff_eq(members[j].direction(), 1e-5)
                    })
                    .collect()
            } else {
                vec![]
            };
            members[i].partners = partners;
            members[i].touches = touches;
        }
        // Trim construction slack so the first building and deep clones have
        // the same retained vector capacities.
        for m in &mut members {
            m.incoming.shrink_to_fit();
            m.supports.shrink_to_fit();
            m.touches.shrink_to_fit();
            m.partners.shrink_to_fit();
        }
        Self {
            radius: members
                .iter()
                .map(|m| m.center.length() + m.collider.length())
                .fold(0., f32::max),
            translation: Vec3::ZERO,
            rotation: Mat3::IDENTITY,
            start_state: 1,
            members,
            edges: links.len(),
            joint: num(&mat["joint_moment_Nm"]),
            uplift: num(&mat["joint_uplift_N"]),
            weakening: num(&mat["hole_weakening"]),
        }
    }
}
