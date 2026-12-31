//! Cross-building correctness checks on independent Godot lab captures.
//! Inputs to the solve are the intact export, initial random state and
//! commands. Compare observations only after running the scenario.
use super::*;

pub fn run() {
    let dir = PathBuf::from(std::env::args_os().nth(2).expect("lab export directory"));
    let bytes = |name: &str| std::fs::read(dir.join(format!("{name}.json"))).unwrap();
    let read = |name: &str| serde_json::from_slice::<Value>(&bytes(name)).unwrap();
    let scene = read("scene");
    let seed = std::fs::read_to_string(dir.join("start.txt"))
        .unwrap()
        .trim()
        .parse::<i64>()
        .unwrap() as u64;
    let b = Building::import(&bytes("members"), &bytes("materials"), &bytes("graph")).placed(
        vec3(&scene["origin"]["p"]),
        rotation(&scene["origin"]),
        seed,
    );
    assert_eq!(scene["members"], b.len());
    assert_eq!(scene["bearings"], b.bearings());
    assert_eq!(scene["tick_hz"], 60);
    println!(
        "members={} bearings={} contacts={}",
        b.len(),
        b.bearings(),
        cfg!(native_contacts)
    );
    check_loads(&b, &b.spawn(), &read("loads"));
    let rays = read("rays");
    let shots = read("shots");
    let commands = shots["commands"].as_array().unwrap();
    assert_eq!(commands.len(), rays.as_array().unwrap().len());
    let mut gun = b.spawn();
    let mut same = 0;
    for (i, c) in commands.iter().enumerate() {
        let start = gun.impacts().len();
        let ray = &rays[i];
        assert_eq!(c["tick"], i * 36);
        gun.step(Some(Ray(vec3(&ray[0]), vec3(&ray[1]))));
        for _ in 1..36 {
            gun.step(None);
        }
        let want = c["hits"].as_array().unwrap();
        let got = &gun.impacts()[start..];
        if want.len() == got.len()
            && got.iter().zip(want).all(|(hit, row)| {
                row["member_id"] == b.id(hit.member)
                    && row["tick_observed"] == hit.tick
                    && (number(&row["before_J"]) - hit.before).abs() < 0.02
                    && (number(&row["after_J"]) - hit.after).abs() < 0.02
            })
        {
            same += 1;
        }
    }
    println!(
        "shot_sequences={same}/{} impacts={}",
        commands.len(),
        gun.impacts().len()
    );
    #[cfg(native_contacts)]
    let engine = contacts::Engine::new(&read("collisions"));
    let extended = std::env::args_os()
        .nth(3)
        .filter(|s| s != "--fast")
        .map(PathBuf::from);
    if let Some(extra) = &extended {
        for file in [
            "members.json",
            "graph.json",
            "materials.json",
            "scene.json",
            "start.txt",
            "anchors.json",
        ] {
            assert!(
                std::fs::read(dir.join(file)).unwrap() == std::fs::read(extra.join(file)).unwrap(),
                "mismatched {file}"
            );
        }
    }
    for name in ["forced", "hung", "corner", "wide"] {
        let mut c = read(name);
        let input = match name {
            "corner" => read("anchors"),
            "wide" => c["anchors"].clone(),
            _ => serde_json::json!([c["id"]]),
        };
        if let Some(extra) = &extended {
            let path = extra.join(format!("{name}.json"));
            if name == "corner" || (name == "wide" && path.exists()) {
                c = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
                if name == "wide" {
                    assert_eq!(input, c["anchors"]);
                }
                assert_eq!(c["queue_idle"], true);
                assert!(
                    c["left_overloaded"].as_array().unwrap().is_empty()
                        && c["left_falling"].as_array().unwrap().is_empty()
                );
                println!("continued={name}");
            }
        }
        let names = input.as_array().unwrap();
        assert!(!names.is_empty());
        let mut h = b.spawn();
        #[cfg(native_contacts)]
        let mut world = engine.create(&b);
        let until = c["last_tick"].as_u64().unwrap() as usize;
        h.release_named(names.iter().map(|s| s.as_str().unwrap()))
            .expect("release refers to a missing member");
        let mut tick = 0;
        loop {
            h.step(None);
            #[cfg(native_contacts)]
            {
                world.advance(&h, tick);
                world.feedback(&mut h);
            }
            #[cfg(native_contacts)]
            let settled = world.quiet(&h);
            #[cfg(not(native_contacts))]
            let settled = true;
            if tick >= until && !h.pending() && settled {
                break;
            }
            tick += 1;
            #[cfg(native_contacts)]
            if tick % 1000 == 0 {
                eprintln!(
                    "{name}: tick={tick} awake={} lost={} pending={}",
                    world.awake(),
                    world.lost(),
                    h.pending()
                );
            }
            // A stalled physics world is a failed check, never a successful
            // truncated comparison. Structural work has no round limit.
            assert!(
                tick < until + 6000 || h.pending(),
                "unsettled bodies in {name}"
            );
        }
        #[cfg(native_contacts)]
        println!("case={name} lost_below_world={}", world.lost());
        assert_eq!(h.residual(), (0, 0));
        let at_window = h
            .failures()
            .iter()
            .filter(|(t, _)| *t as usize <= until)
            .count();
        let actual: BTreeSet<_> = h.failures().iter().map(|&(_, id)| b.id(id)).collect();
        assert_eq!(actual.len(), h.failures().len());
        let seq = c["sequence"].as_array().unwrap();
        let reference: BTreeSet<_> = seq.iter().map(|e| e["id"].as_str().unwrap()).collect();
        assert_eq!(reference.len(), seq.len());
        let prefix = h
            .failures()
            .iter()
            .zip(seq)
            .take_while(|((_, id), e)| e["id"] == b.id(*id))
            .count();
        let timed = h
            .failures()
            .iter()
            .zip(seq)
            .filter(|((t, id), e)| e["id"] == b.id(*id) && e["tick"] == *t)
            .count();
        let losses: BTreeSet<_> = h.losses().map(|(a, z)| (b.id(a), b.id(z))).collect();
        let expected: BTreeSet<_> = c["support_losses"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| (row[0].as_str().unwrap(), row[1].as_str().unwrap()))
            .collect();
        if name == "forced" || name == "hung" {
            assert!(
                actual == reference && expected == losses && timed == seq.len(),
                "{name} regression"
            );
        }
        let mut accounted = vec![0u8; b.len()];
        for piece in h.pieces() {
            if piece.retired {
                continue;
            }
            if piece.group.is_empty() {
                accounted[piece.source] += 1;
            }
            for &id in &piece.group {
                assert_eq!(accounted[id], 0, "duplicate group member");
                accounted[id] = 1;
            }
        }
        assert!(h
            .failures()
            .iter()
            .all(|&(_, id)| matches!(accounted[id], 1 | 2)));
        let groups = h.pieces().iter().filter(|p| p.group.len() > 1).count();
        println!(
            concat!(
                "{} godot={} by_window={} total={} shared={} prefix={} timed={} ",
                "dropped={} impact_breaks={} groups={} bodies={} bearing_diff={} ",
                "last_failure={} checked_to={} godot_over={} godot_hanging={}"
            ),
            name,
            seq.len(),
            at_window,
            actual.len(),
            actual.intersection(&reference).count(),
            prefix,
            timed,
            h.dropped(),
            h.struck(),
            groups,
            h.pieces().len(),
            losses.symmetric_difference(&expected).count(),
            h.failures().last().unwrap().0,
            tick,
            c["left_overloaded"].as_array().unwrap().len(),
            c["left_falling"].as_array().unwrap().len()
        );
    }
}
