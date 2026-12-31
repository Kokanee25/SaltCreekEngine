//! Cross-building correctness checks on independent Godot lab captures.
//! Inputs to the solve are the intact export, initial random state and
//! commands. Compare observations only after running the scenario.
use super::*;

type Event<'a> = (&'a str, u32);

fn first_difference(actual: &[Event], reference: &[Event]) -> Option<usize> {
    let common = actual
        .iter()
        .zip(reference)
        .take_while(|(a, b)| a == b)
        .count();
    (common < actual.len().max(reference.len())).then_some(common)
}

#[test]
fn identical_totals_cannot_mask_a_different_collapse() {
    let want = [("post", 0), ("stone", 55)];
    assert_eq!(first_difference(&want, &want), None);
    assert_eq!(
        first_difference(&[("post", 0), ("other", 55)], &want),
        Some(1)
    );
    assert_eq!(
        first_difference(&[("post", 0), ("stone", 53)], &want),
        Some(1)
    );
    assert_eq!(first_difference(&[want[1], want[0]], &want), Some(0));
    assert_eq!(first_difference(&want[..1], &want), Some(1));
    assert_eq!(first_difference(&want, &want[..1]), Some(1));
}

// The reference event log and the end-state snapshot come from separate
// observations. Check both before treating either as a parity target.
fn validate_reference(case: &Value) -> Result<(), &'static str> {
    if case["tick_hz"] != 60 {
        return Err("expected a 60 Hz recording");
    }
    let last = case["last_tick"]
        .as_u64()
        .and_then(|n| u32::try_from(n).ok())
        .ok_or("invalid last tick")?;
    let sequence = case["sequence"].as_array().ok_or("missing event log")?;
    let mut logged = BTreeSet::new();
    let mut previous = 0;
    for event in sequence {
        let tick = event["tick"].as_u64().ok_or("invalid event tick")?;
        if tick < previous || tick > u64::from(last) {
            return Err("event outside the ordered recording window");
        }
        previous = tick;
        let id = event["id"].as_str().ok_or("missing event ID")?;
        if !logged.insert(id) {
            return Err("duplicate failure event");
        }
    }
    let broken = case["broken_ids"]
        .as_array()
        .ok_or("missing final broken IDs")?;
    if broken.len() != logged.len()
        || broken
            .iter()
            .any(|id| !id.as_str().is_some_and(|id| logged.remove(id)))
    {
        return Err("final broken IDs disagree with the event log");
    }
    Ok(())
}

#[test]
fn strict_reference_accepts_a_long_run_and_checks_its_final_state() {
    use serde_json::json;
    let events: Vec<_> = (0..100)
        .map(|t| json!({"id":format!("member{t}"),"tick":t}))
        .collect();
    // The final snapshot has no ordering guarantee.
    let ids: Vec<_> = events.iter().rev().map(|e| &e["id"]).collect();
    let mut case = json!({"tick_hz":60,"last_tick":99,"sequence":events,"broken_ids":ids});
    assert_eq!(validate_reference(&case), Ok(()));
    case["last_tick"] = json!(64);
    assert!(validate_reference(&case).is_err());
    case["last_tick"] = json!(99);
    case["sequence"].as_array_mut().unwrap().truncate(64);
    assert!(validate_reference(&case).is_err());
}

#[test]
fn strict_reference_rejects_malformed_clocks_and_member_lists() {
    use serde_json::json;
    let good = json!({"tick_hz":60, "last_tick":7, "broken_ids":["a", "b"],
                      "sequence":[{"id":"a","tick":7},{"id":"b","tick":7}]});
    assert_eq!(validate_reference(&good), Ok(()));
    for (field, value) in [
        ("tick_hz", json!(30)),
        ("last_tick", json!(-1)),
        ("broken_ids", Value::Null),
        ("broken_ids", json!(["b", "b"])),
        ("broken_ids", json!(["a", "c"])),
        ("broken_ids", json!(["a", "b", "c"])),
        ("sequence", json!([{"id":"a","tick":7},{"id":"b","tick":6}])),
        ("sequence", json!([{"id":"a","tick":7},{"id":"a","tick":7}])),
    ] {
        let mut bad = good.clone();
        bad[field] = value;
        assert!(validate_reference(&bad).is_err(), "accepted {field}");
    }
}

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
    let mut extended = None;
    let mut trace = false;
    let mut strict = false;
    for arg in std::env::args_os().skip(3) {
        if arg == "--trace" {
            trace = true;
        } else if arg == "--require-collapse" {
            strict = true;
        } else if arg != "--fast" {
            assert!(
                !arg.to_string_lossy().starts_with("--") && extended.is_none(),
                "unexpected study argument"
            );
            extended = Some(PathBuf::from(arg));
        }
    }
    if strict {
        assert!(
            cfg!(native_contacts),
            "collapse checks require native contacts"
        );
        assert!(
            extended.is_none(),
            "use the normal uncapped queue for verification"
        );
    }
    let mut failed = vec![];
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
        if strict {
            validate_reference(&c)
                .unwrap_or_else(|why| panic!("invalid collapse reference in {name}: {why}"));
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
                world.feedback(&mut h, trace.then_some((name, tick)));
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
        let lost = world.lost();
        #[cfg(not(native_contacts))]
        let lost = 0;
        #[cfg(native_contacts)]
        println!("case={name} lost_below_world={lost}");
        assert_eq!(h.residual(), (0, 0));
        let at_window = h
            .failures()
            .iter()
            .filter(|(t, _)| *t as usize <= until)
            .count();
        let seq = c["sequence"].as_array().unwrap();
        let got: Vec<_> = h.failures().iter().map(|&(t, id)| (b.id(id), t)).collect();
        let want: Vec<_> = seq
            .iter()
            .map(|row| {
                (
                    row["id"].as_str().unwrap(),
                    u32::try_from(row["tick"].as_u64().unwrap()).unwrap(),
                )
            })
            .collect();
        let actual: BTreeSet<_> = got.iter().map(|&(id, _)| id).collect();
        let reference: BTreeSet<_> = want.iter().map(|&(id, _)| id).collect();
        assert_eq!(actual.len(), got.len());
        assert_eq!(reference.len(), want.len());
        let prefix = got
            .iter()
            .zip(&want)
            .take_while(|(a, b)| a.0 == b.0)
            .count();
        let timed = got.iter().zip(&want).filter(|(a, b)| a == b).count();
        let losses: BTreeSet<_> = h.losses().map(|(a, z)| (b.id(a), b.id(z))).collect();
        let expected: BTreeSet<_> = c["support_losses"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| (row[0].as_str().unwrap(), row[1].as_str().unwrap()))
            .collect();
        let first = first_difference(&got, &want);
        let matches = first.is_none() && expected == losses;
        if trace {
            eprintln!(
                "{}",
                serde_json::json!({
                    "case":name, "first_index":first,
                    "actual":first.and_then(|i| got.get(i)),
                    "expected":first.and_then(|i| want.get(i)),
                    "additional":actual.difference(&reference).collect::<Vec<_>>(),
                    "missing":reference.difference(&actual).collect::<Vec<_>>(),
                    "first_additional_loss":losses.difference(&expected).next(),
                    "first_missing_loss":expected.difference(&losses).next()
                })
            );
        }
        let complete = c["queue_idle"] == true
            && c["left_overloaded"].as_array().unwrap().is_empty()
            && c["left_falling"].as_array().unwrap().is_empty();
        if !matches || !complete || lost != 0 {
            failed.push(name);
        }
        if name == "forced" || name == "hung" {
            assert!(matches, "{name} regression");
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
    assert!(
        !strict || failed.is_empty(),
        "collapse mismatch or unfinished reference in {failed:?}"
    );
}
