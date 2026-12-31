use super::*;
use serde_json::{json, Value};

// A small public regression fixture. Two feet share a beam. Removing
// either leaves a cantilever that exceeds the joint moment limit.
fn fixture_data(beam: &str) -> (Vec<Value>, Value, Value) {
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
    let rows = vec![
        make("left", true, -1.),
        make("right", true, 1.),
        make(beam, false, 0.),
    ];
    let mat = json!({"wood_parameters":{"framing":{"bending":40000000.}},
        "hole_weakening":1.6,"joint_moment_Nm":120.,"joint_uplift_N":600.});
    let graph = json!({
        "rests_on":[{"from":beam,"index":1,"to":"right","at":[1,1,0],"box":null},
                    {"from":beam,"index":0,"to":"left","at":[-1,1,0],"box":null}],
        "touches":{"left":[beam],"right":[beam],(beam):["left","right"]},
        "holds_up":{"left":[beam],"right":[beam],(beam):[]}
    });
    (rows, mat, graph)
}

fn fixture(reversed: bool) -> Building {
    let (mut rows, mat, graph) = fixture_data("beam");
    if reversed {
        rows.reverse()
    }
    import(rows, mat, graph)
}

fn import(rows: Vec<Value>, mat: Value, graph: Value) -> Building {
    Building::import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&mat).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    )
}

#[test]
fn edits_preserve_authored_targets_and_bearing_endpoints() {
    let original = fixture(false);
    let (mut rows, mat, mut graph) = fixture_data("beam");
    // Insert a distant grounded member before every old slot, then move
    // the beam and change its thickness without replacing its authored ID.
    let mut extra = rows[0].clone();
    extra["id"] = json!("added");
    extra["transform"]["p"][0] = json!(5);
    graph["holds_up"]["added"] = json!([]);
    graph["touches"]["added"] = json!([]);
    rows[2]["transform"]["p"][1] = json!(1.5);
    rows[2]["size"][2] = json!(0.04);
    rows[2]["colliders"][0]["size"][2] = json!(0.04);
    rows[2]["self_weight_N"] = json!(400.);
    for bearing in graph["rests_on"].as_array_mut().unwrap() {
        bearing["at"][1] = json!(1.5);
    }
    rows.push(extra);
    rows.reverse();
    let edited = import(rows, mat, graph);
    for old in 0..original.len() {
        assert_eq!(edited.index(original.id(old)), Some(old + 1));
    }
    let mut h = edited.spawn();
    let shot = |y| Ray(Vec3::new(0., y, -1.), Vec3::Z);
    h.step(Some(shot(1.)));
    for _ in 0..35 {
        h.step(None);
    }
    assert!(h.impacts().is_empty());
    h.step(Some(shot(1.5)));
    assert_eq!(h.impacts().len(), 1);
    assert_eq!(edited.id(h.impacts()[0].member), "beam");
    assert_eq!(h.load(edited.index("left").unwrap()).0, 400.);
    let support = original.id(original.index("left").unwrap());
    h.release_named([support]).unwrap();
    let failed: Vec<_> = h.failures().iter().map(|&(_, i)| edited.id(i)).collect();
    assert_eq!(failed, ["left", "beam"]);
    let lost: Vec<_> = h
        .losses()
        .map(|(a, b)| (edited.id(a), edited.id(b)))
        .collect();
    assert_eq!(lost, [("beam", "left"), ("beam", "right")]);
    assert!(h
        .pieces()
        .iter()
        .all(|p| failed.contains(&edited.id(p.source))));
}

#[test]
fn replacement_at_identical_pose_rejects_entire_stale_command() {
    let original = fixture(false);
    // Change only the source ID and its graph references. Same slot and box.
    let (rows, mat, graph) = fixture_data("replacement");
    let edited = import(rows, mat, graph);
    let old = original.index("beam").unwrap();
    assert_eq!(edited.id(old), "replacement");
    assert_eq!(edited.world_box(old), original.world_box(old));
    let mut h = edited.spawn();
    assert_eq!(h.release_named(["left", original.id(old)]), Err("beam"));
    assert!(h.failures().is_empty() && h.pieces().is_empty() && !h.pending());
    assert_eq!(h.losses().count(), 0);
    h.release_named(["replacement"]).unwrap();
    assert_eq!(h.failures(), &[(0, old)]);
}

#[test]
#[should_panic(expected = "empty source ID")]
fn blank_source_id_is_invalid() {
    let (rows, mat, graph) = fixture_data("  ");
    import(rows, mat, graph);
}

#[test]
#[should_panic(expected = "duplicate source ID")]
fn duplicate_source_id_is_invalid() {
    let (mut rows, mat, graph) = fixture_data("beam");
    rows.push(rows[0].clone());
    import(rows, mat, graph);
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
fn releasing_a_group_rechecks_its_surviving_neighbours() {
    let mut b = fixture(false);
    let beam = b.index("beam").unwrap();
    let left = b.index("left").unwrap();
    let right = b.index("right").unwrap();
    // Six hundred grounded members touch the beam without supporting it.
    // One neighbour is shared with a foot. Charge each surviving row once.
    for i in 0..600 {
        let mut m = b.members[right].clone();
        m.name = format!("side{i:03}").into();
        m.incoming.clear();
        let id = b.len();
        b.members[beam].touches.push(id);
        if i == 0 {
            b.members[left].touches.push(id);
            m.touches.push(left);
        }
        b.members.push(m);
    }
    let mut h = b.spawn();
    h.release(&[left, right]);
    assert_eq!(h.dropped(), 1);
    // The detached group was already unsupported. Its release still costs
    // the command handoff, one worker tick and three 200-row slices.
    assert_eq!(h.next, Some(5));
    for _ in 0..5 {
        h.step(None);
        assert!(h.pending());
    }
    h.step(None);
    assert!(!h.pending());
    assert_eq!(h.failures(), &[(0, left), (0, right), (0, beam)]);
    assert_eq!(h.residual(), (0, 0));
}

#[test]
fn empty_rechecks_share_a_tick_until_the_round_budget_runs_out() {
    let mut b = fixture(false);
    let beam = b.index("beam").unwrap();
    let support = b.index("left").unwrap();
    let side = b.index("right").unwrap();
    let mut release = vec![support];
    for i in 0..48 {
        let mut m = b.members[support].clone();
        m.name = format!("foot{i}").into();
        m.incoming.clear();
        m.touches.clear();
        release.push(b.len());
        b.members.push(m);
    }
    b.members[beam].capacity = None;
    // A queued release of four disconnected groups of 40. Only the
    // third group borders live structure, so only it needs a worker.
    for group in 0..4 {
        let first = b.len();
        for j in 0..40 {
            let mut m = b.members[beam].clone();
            m.name = format!("loose{group}_{j}").into();
            let id = b.len();
            m.supports.retain(|link| link.lower == support);
            m.supports[0].edge = b.edges;
            b.members[support].incoming.push(Incoming {
                upper: id,
                edge: b.edges,
                t: 0.,
            });
            b.edges += 1;
            m.touches = vec![support];
            b.members[support].touches.push(id);
            if j > 0 {
                m.touches.push(first);
                b.members[first].touches.push(id);
            }
            if group == 2 && j == 0 {
                m.touches.push(side);
                b.members[side].touches.push(id);
            }
            b.members.push(m);
        }
    }
    let mut h = b.spawn();
    h.release(&release);
    let first_tick = h.next.unwrap();
    for _ in 0..first_tick {
        h.step(None);
    }
    h.step(None);
    assert_eq!(h.dropped(), 120);
    // Three rounds cost 150 units. Preparation starts next tick, then
    // the worker returns two ticks after release starts.
    assert_eq!(h.next, Some(first_tick + 2));
    h.step(None);
    assert_eq!(h.dropped(), 120);
    h.step(None);
    assert_eq!(h.dropped(), 160);
    assert_eq!(h.failures()[release.len() + 120].0, first_tick + 2);
    assert!(!h.pending());
    assert_eq!(h.residual(), (0, 0));
}

#[test]
fn dispatch_deadlines_cover_partial_slices_and_exhausted_ticks() {
    let b = fixture(false);
    let mut h = b.spawn();
    // Row counts alone test the queue arithmetic, independent of a solve.
    for (rows, remaining, delay) in [
        (0, 0, 1),
        (150, 20, 1),
        (151, 20, 2),
        (450, 70, 3),
        (451, 70, 4),
        (2682, 70, 17),
        (3705, 70, 24),
        (452, 70, 4),
        (1080, 0, 8),
        (607, 70, 5),
    ] {
        h.schedule(rows, remaining);
        assert_eq!(h.next, Some(delay), "{rows} rows, {remaining} units left");
    }
}

#[test]
fn landing_during_a_queued_check_does_not_apply_old_loads() {
    let b = fixture(false);
    let mut h = b.spawn();
    let left = b.index("left").unwrap();
    let beam = b.index("beam").unwrap();
    // A previous analysis is due on tick 2. The landing breaks a foot
    // immediately. Its overload must wait for the replacement analysis.
    h.next = Some(2);
    h.land(&[(left, 100., Vec3::NEG_Y)], 30000.);
    assert_eq!(h.failures(), &[(0, left)]);
    assert_eq!(h.next, Some(2));
    for _ in 0..3 {
        h.step(None);
    }
    assert_eq!(h.next, Some(3));
    assert_eq!(h.failures(), &[(0, left)]);
    h.step(None);
    assert_eq!(h.failures(), &[(0, left), (3, beam)]);
    assert_eq!(h.struck(), 1);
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

#[test]
fn material_table_drives_shots_and_strength() {
    let cases = [
        ("weathered_pine", 42.),
        ("painted_ochre", 42.),
        ("painted_rust", 42.),
        ("painted_white", 42.),
        ("painted_red", 42.),
        ("painted_green", 42.),
        ("sign", 42.),
        ("floor", 48.),
        ("framing", 55.),
        ("dark_trim", 70.),
        ("glass", 8.),
        ("iron", 4000.),
        ("oak", 120.),
        ("walnut", 120.),
        ("green_pine", 120.),
        ("rough", 120.),
        ("saloon_red", 120.),
        ("stone", 120.),
    ];
    for (n, (wood, rate)) in cases.into_iter().enumerate() {
        let (mut rows, mut mat, graph) = fixture_data("beam");
        rows[2]["wood"] = json!(wood);
        let strength = 20_000_000. + n as f64 * 1000.;
        mat["wood_parameters"][wood] = json!({"bending":strength,"stiffness":8e9});
        for table in [false, true] {
            let expected = if table {
                mat["resistance_by_wood"] = json!({"framing":55.,(wood):rate*1.1});
                rate * 1.1
            } else {
                rate
            };
            let b = import(rows.clone(), mat.clone(), graph.clone());
            let i = b.index("beam").unwrap();
            let m = &b.members[i];
            assert_eq!(m.timber, !matches!(wood, "glass" | "iron" | "stone"));
            assert_eq!(m.stiffness, 8e9);
            assert!((m.capacity.unwrap() - strength * 0.02 * 0.1 * 0.1 / 6.).abs() < 0.001);
            let mut h = b.spawn();
            h.step(Some(Ray(Vec3::new(0., 1., -1.), Vec3::Z)));
            let hit = &h.impacts()[0];
            assert_eq!(hit.member, i);
            assert!((hit.after - (hit.before - 2. * expected).max(0.)).abs() < 0.001);
        }
    }
}

#[test]
#[should_panic(expected = "missing material resistance")]
fn partial_table_is_not_legacy() {
    let (rows, mut mat, graph) = fixture_data("beam");
    mat["resistance_by_wood"] = json!({});
    import(rows, mat, graph);
}

#[test]
fn bores_work_backwards_and_only_remove_their_own_volume() {
    let b = fixture(false);
    let mut h = b.spawn();
    let fire = |h: &mut Instance, x: f32, sign: f32| {
        h.step(Some(Ray(Vec3::new(x, 1., -sign), sign * Vec3::Z)));
        for _ in 0..35 {
            h.step(None)
        }
    };
    fire(&mut h, 0., 1.);
    fire(&mut h, 0., -1.);
    fire(&mut h, 0.9 * BORE_RADIUS, -1.);
    assert_eq!(h.impacts().len(), 1);
    fire(&mut h, 1.1 * BORE_RADIUS, -1.);
    assert_eq!(h.impacts().len(), 2);
    let hole = &h.impacts()[0];
    let (a, b) = hole.bore_interval(-Vec3::X * 0.1, Vec3::X).unwrap();
    assert!((b - a - 2. * BORE_RADIUS).abs() < 1e-6);
    assert!(hole.bore_interval(Vec3::Z, Vec3::X).is_none());
}

#[test]
fn repeated_hits_extend_a_blind_bore_without_double_charging() {
    let mut b = fixture(false);
    let i = b.index("beam").unwrap();
    b.members[i].resistance = 600.;
    let mut h = b.spawn();
    for count in 1..=3 {
        h.step(Some(Ray(Vec3::new(0., 1., -1.), Vec3::Z)));
        let hit = &h.impacts()[count - 1];
        assert!((hit.exit.z - (-0.01 + count as f32 * 0.0082247).min(0.01)).abs() < 1e-5);
        assert_eq!(hit.after > 0., count == 3);
        for _ in 0..35 {
            h.step(None)
        }
    }
    let total: f64 = h.impacts().iter().map(|hit| hit.before - hit.after).sum();
    assert!((total - 1200.).abs() < 0.01);
}

#[test]
fn grain_split_keeps_length_mass_and_momentum() {
    let b = fixture(false).placed(Vec3::new(3., 2., 4.), Mat3::from_rotation_z(0.8), 1);
    let i = b.index("beam").unwrap();
    let mut h = b.spawn();
    h.step(Some(Ray(Vec3::new(0., 1.02, -1.), Vec3::Z)));
    assert!(!h.split_from_hit(0, 1e6));
    assert!(h.split_from_hit(0, 100.));
    assert!(!h.split_from_hit(0, 100.));
    assert_eq!(h.losses().count(), 2);
    let p = h.pieces();
    assert_eq!(p.len(), 2);
    let mass = p[0].mass + p[1].mass;
    assert!((mass - 200. / 9.81).abs() < 1e-5);
    let com = (p[0].center * p[0].mass + p[1].center * p[1].mass) / mass;
    assert!(com.distance(b.world_box(i).0) < 1e-5);
    assert!((p[0].linear * p[0].mass + p[1].linear * p[1].mass).length() < 1e-5);
    for (part, width) in p.iter().zip([0.07, 0.03]) {
        assert!(part.size.abs_diff_eq(Vec3::new(2., width, 0.02), 1e-6));
        assert_eq!(part.basis, b.world_box(i).1);
    }
}

#[test]
fn grain_split_skips_non_timber_and_slivers() {
    for (wood, y) in [("iron", 1.), ("glass", 1.), ("framing", 1.049)] {
        let (mut rows, mut mat, graph) = fixture_data("beam");
        rows[2]["wood"] = json!(wood);
        mat["wood_parameters"][wood] = mat["wood_parameters"]["framing"].clone();
        let b = import(rows, mat, graph);
        let mut h = b.spawn();
        h.step(Some(Ray(Vec3::new(0., y, -1.), Vec3::Z)));
        assert_eq!(h.impacts().len(), 1);
        assert!(!h.split_from_hit(0, 1.));
        assert!(h.failures().is_empty());
    }
}

#[test]
fn imported_beam_flex_is_isolated() {
    let (rows, mut mat, graph) = fixture_data("beam");
    mat["wood_parameters"]["framing"]["stiffness"] = json!(10e9);
    let b = import(rows, mat, graph);
    let h = b.spawn();
    let mut j = b.joist("beam").unwrap();
    j.remove_post();
    for _ in 0..300 {
        j.step(2., 100.);
    }
    let ei = 10e9 * 0.02 * 0.1_f64.powi(3) / 12.;
    assert!((j.sag(2.) - (200. + 100. * 8. / 3.) / ei).abs() < 1e-6);
    assert_eq!(h.load(b.index("left").unwrap()).0, 300.);
    assert!(h.failures().is_empty());
}

#[test]
fn sleeping_keeps_hit_history_and_ticks() {
    let b = fixture(false);
    let mut cold = Sleeper::new(&b);
    let bytes = cold.allocated_bytes();
    let mut control = b.spawn();
    for tick in 0..300 {
        let ray = match tick {
            120 | 200 => Some(Ray(Vec3::new(0., 1., -6.), Vec3::Z)),
            260 => Some(Ray(Vec3::new(0.25, 1., -1.), Vec3::Z)),
            _ => None,
        };
        cold.step(ray);
        control.step(ray);
        match tick {
            20 => {
                cold.wake();
                assert!(cold.allocated_bytes() > bytes);
                assert!(cold.try_sleep(true));
                assert_eq!(cold.allocated_bytes(), bytes);
            }
            120 => assert!(!cold.try_sleep(true)),
            155 | 240 => {
                assert!(!cold.try_sleep(false));
                assert!(cold.try_sleep(true));
                assert!(cold.allocated_bytes() > bytes);
            }
            190 => assert!(cold.sleeping()),
            _ => {}
        }
    }
    let h = cold.wake();
    assert_eq!(h.tick, control.tick);
    assert_eq!(h.impacts().len(), 2);
    assert_eq!(h.impacts().len(), control.impacts().len());
    for (a, b) in h.impacts().iter().zip(control.impacts()) {
        assert_eq!(
            (a.tick, a.member, a.entry, a.exit),
            (b.tick, b.member, b.entry, b.exit)
        );
    }
    h.release_named(["left"]).unwrap();
    control.release_named(["left"]).unwrap();
    assert!(!cold.try_sleep(false));
    assert!(cold.try_sleep(true));
    assert_eq!(cold.wake().failures(), control.failures());
    assert_eq!(cold.wake().pieces().len(), control.pieces().len());
}

#[test]
fn cavity_at_tick_boundary_cannot_skip_the_remaining_material() {
    let mut b = fixture(false);
    let i = b.index("beam").unwrap();
    b.members[i].resistance = 600.;
    let mut h = b.spawn();
    h.step(Some(Ray(Vec3::new(0., 1., -1.), Vec3::Z)));
    let distance = 260. / 60. + 0.01 - 0.001;
    h.step(Some(Ray(Vec3::new(0., 1., -distance), Vec3::Z)));
    assert_eq!(h.impacts().len(), 2);
    assert!(h.impacts()[1].exit.z > h.impacts()[0].exit.z);
    assert_eq!(h.impacts()[1].after, 0.);
}
