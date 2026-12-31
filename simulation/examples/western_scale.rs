//! Run with an extracted Western 9079 fixture directory and a town size.
#[cfg(native_contacts)]
#[path = "common/contacts.rs"]
mod contacts;
use glam::{Mat3, Vec3};
use saltcreek_sim::{
    western::{Building, Instance},
    Ray,
};
use serde_json::Value;
use std::{collections::BTreeSet, hint::black_box, path::PathBuf, time::Instant};

fn vec3(v: &Value) -> Vec3 {
    Vec3::from_array(serde_json::from_value(v.clone()).unwrap())
}
fn number(v: &Value) -> f64 {
    v.as_f64().unwrap()
}

#[cfg(native_contacts)]
#[path = "common/landing.rs"]
mod landing;
#[path = "common/study.rs"]
mod study;
fn main() {
    #[cfg(native_contacts)]
    if std::env::args().nth(1).as_deref() == Some("--landing") {
        landing::run();
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--study") {
        study::run();
        return;
    }
    #[cfg(native_contacts)]
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--control")) {
        contacts::control();
        return;
    }
    let dir = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .expect("Western fixture directory"),
    );
    let bytes = |name: &str| std::fs::read(dir.join(format!("{name}.json"))).unwrap();
    let read = |name: &str| serde_json::from_slice::<Value>(&bytes(name)).unwrap();
    let extra = PathBuf::from(
        std::env::args_os()
            .nth(3)
            .expect("pre-contact capture directory"),
    );
    let state = std::fs::read_to_string(extra.join("start.txt"))
        .unwrap()
        .trim()
        .parse::<i64>()
        .unwrap() as u64;
    let scene = read("scene");
    let place = |b: Building| {
        b.placed(
            vec3(&scene["origin"]["p"]),
            rotation(&scene["origin"]),
            state,
        )
    };
    let building = place(Building::import(
        &bytes("members"),
        &bytes("materials"),
        &bytes("graph"),
    ));
    let b = &building;
    assert_eq!((b.len(), b.bearings()), (7025, 43864));
    assert_eq!(scene["tick_hz"], 60);
    let rays: Vec<_> = read("rays")
        .as_array()
        .unwrap()
        .iter()
        .map(|r| Ray(vec3(&r[0]), vec3(&r[1])))
        .collect();
    let anchors: Vec<_> = read("anchors")
        .as_array()
        .unwrap()
        .iter()
        .map(|a| b.index(a.as_str().unwrap()).unwrap())
        .collect();
    let intact = b.spawn();
    println!(
        "bytes={} + {}",
        b.allocated_bytes(),
        intact.allocated_bytes()
    );
    let size: usize = std::env::args().nth(2).expect("town size").parse().unwrap();
    assert!([1, 5, 20, 50].contains(&size));
    assert_eq!(anchors.iter().collect::<BTreeSet<_>>().len(), 25);
    assert!(anchors.iter().all(|&i| b.grounded(i)));
    assert_eq!(rays.len(), 6);
    check_loads(b, &intact, &read("loads"));
    let shots = read("shots");
    let corner = read("corner");
    let mut shot_house = intact.clone();
    for t in 0..246 {
        shot_house.step(if t % 36 == 0 {
            rays.get(t / 36).copied()
        } else {
            None
        });
    }
    check_shots(b, &shot_house, &shots);
    #[cfg(native_contacts)]
    let engine = {
        let context = std::env::args_os().nth(4).expect("static context JSON");
        contacts::Engine::new(&serde_json::from_slice(&std::fs::read(context).unwrap()).unwrap())
    };
    #[cfg(native_contacts)]
    let mut world = engine.create(b);
    #[cfg(native_contacts)]
    let mut trace = contacts::Trace::new();
    let mut corner_house = intact.clone();
    corner_house.release(&anchors);
    // This legacy measurement samples the recorded structural prefix
    // and follows its original debris only. The --study path above runs
    // the live graph through stability, including feedback from contacts.
    let end = archive_end(&corner);
    println!("archived contact replay through structural tick {end}, no impact feedback");
    for _t in 0..661 {
        if _t <= end {
            corner_house.step(None);
        }
        #[cfg(native_contacts)]
        {
            world.advance(&corner_house, _t);
            trace.sample(&world, _t);
        }
    }
    check_corner(b, &corner_house, &corner);
    let launches: Value =
        serde_json::from_slice(&std::fs::read(extra.join("launches.json")).unwrap()).unwrap();
    check_launch(b, &corner_house, &launches);
    println!("Verified all loads, impacts, failure ticks, link losses and fragment sizes");
    #[cfg(native_contacts)]
    {
        trace.check(b, &corner_house, &corner);
        drop(world);
        if std::env::var_os("CHECK_ONLY").is_some() {
            return;
        }
    }
    drop((intact, shot_house, corner_house));
    // Independent allocations, including geometry and connectivity.
    let buildings = vec![building; size];
    stress(
        &buildings,
        1,
        &rays,
        &anchors,
        &shots,
        &corner,
        &launches,
        #[cfg(native_contacts)]
        &engine,
        #[cfg(native_contacts)]
        &trace,
    );
    if size > 1 {
        stress(
            &buildings,
            size,
            &rays,
            &anchors,
            &shots,
            &corner,
            &launches,
            #[cfg(native_contacts)]
            &engine,
            #[cfg(native_contacts)]
            &trace,
        );
    }
}
mod common;
use common::{peak_kib, stats};

fn check_loads(b: &Building, h: &Instance, loads: &Value) {
    assert_eq!(loads["members"].as_object().unwrap().len(), b.len());
    let (mut ground, mut load_error, mut util_error) = (0., 0_f64, 0_f64);
    for i in 0..b.len() {
        let exp = &loads["members"][b.id(i)];
        let (load, u) = h.load(i);
        if b.grounded(i) {
            ground += load;
        }
        assert!(load.is_finite() && u.is_finite());
        load_error = load_error.max((load - number(&exp["load_N"])).abs());
        util_error = util_error.max((u - number(&exp["utilisation"])).abs());
    }
    println!(
        "ground_N={ground:.6} max_load_error_N={load_error:.8} max_util_error={util_error:.10}"
    );
    assert!(load_error < 1e-4 && util_error < 1e-6);
    assert!((ground - number(&loads["ground_load_N"])).abs() < 1e-5);
}

fn check_shots(b: &Building, h: &Instance, shots: &Value) {
    assert_eq!(shots["tick_hz"], 60);
    let commands = shots["commands"].as_array().unwrap();
    assert_eq!(commands.len(), 6);
    for (i, c) in commands.iter().enumerate() {
        assert_eq!(c["tick"], i * 36)
    }
    let exp: Vec<_> = commands
        .iter()
        .flat_map(|c| c["hits"].as_array().unwrap())
        .collect();
    assert_eq!(exp.len(), 14);
    assert_eq!(h.impacts().len(), exp.len());
    for (hit, r) in h.impacts().iter().zip(exp) {
        assert_eq!(r["member_id"], b.id(hit.member));
        assert_eq!(r["tick_observed"], hit.tick);
        assert_eq!(r["through"], hit.after > 0.);
        assert!(hit.entry.distance(vec3(&r["hole_local"]["entry"])) < 1e-5);
        assert!(hit.exit.distance(vec3(&r["hole_local"]["exit"])) < 1e-5);
        assert!((hit.before - number(&r["before_J"])).abs() < 0.02);
        assert!((hit.after - number(&r["after_J"])).abs() < 0.02);
    }
    assert!(h.failures().is_empty() && h.losses().next().is_none());
    assert!(shots["broken_ids"].as_array().unwrap().is_empty());
    assert!(shots["support_losses"].as_array().unwrap().is_empty());
}

// Exercise the private valley fixture without changing it or running a collapse.
#[test]
#[ignore = "requires OCCIDENTAL_9079 pointing to the private valley export"]
fn shifted_member_slots() {
    use serde_json::json;
    let dir = PathBuf::from(std::env::var_os("OCCIDENTAL_9079").unwrap());
    let bytes = |name: &str| std::fs::read(dir.join(format!("{name}.json"))).unwrap();
    let read = |name: &str| serde_json::from_slice::<Value>(&bytes(name)).unwrap();
    let scene = read("scene");
    let origin = &scene["origin"];
    let mat = bytes("materials");
    let import = |rows: &[u8], graph: &[u8]| {
        Building::import(rows, &mat, graph).placed(vec3(&origin["p"]), rotation(origin), 1)
    };
    let original = import(&bytes("members"), &bytes("graph"));
    assert_eq!(original.len(), 7025);

    // An unrelated grounded addition sorts before every existing member.
    // The graph remains keyed by source ID, even with reversed input rows.
    let mut rows: Vec<Value> = serde_json::from_slice(&bytes("members")).unwrap();
    let mut extra = rows.iter().find(|r| r["grounded"] == true).unwrap().clone();
    let name = "identity-test-addition";
    extra["id"] = json!(name);
    extra["stack_key"] = json!(
        rows.iter()
            .map(|r| number(&r["stack_key"]))
            .fold(f64::INFINITY, f64::min)
            - 1.
    );
    extra["transform"]["p"][0] = json!(1000.);
    rows.push(extra);
    rows.reverse();
    let mut graph = read("graph");
    graph["holds_up"][name] = json!([]);
    graph["touches"][name] = json!([]);
    let edited = import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    );
    assert_eq!(edited.index(name), Some(0));
    assert_eq!(edited.bearings(), original.bearings());
    let before = original.spawn();
    let after = edited.spawn();
    for i in 0..original.len() {
        assert_eq!(original.id(i), edited.id(i + 1));
        assert_eq!(original.world_box(i), edited.world_box(i + 1));
        assert_eq!(before.load(i), after.load(i + 1));
    }
    let rays = read("rays");
    let shots = read("shots");
    for b in [&original, &edited] {
        let mut h = b.spawn();
        for r in rays.as_array().unwrap() {
            h.step(Some(Ray(vec3(&r[0]), vec3(&r[1]))));
            for _ in 1..36 {
                h.step(None);
            }
        }
        check_shots(b, &h, &shots);
    }
    println!(
        "shifted={} bearings={} shots=6 impacts=14",
        original.len(),
        edited.bearings()
    );
}

fn archive_end(c: &Value) -> usize {
    c["events"].as_array().unwrap().last().unwrap()["tick"]
        .as_u64()
        .unwrap() as usize
}
fn check_corner(b: &Building, h: &Instance, c: &Value) {
    assert_eq!(c["tick_hz"], 60);
    assert_eq!(c["last_tick"], 660);
    // The recorder enumerates failures in source order within a tick.
    let mut events = vec![];
    for e in c["events"].as_array().unwrap() {
        for id in e["failed"].as_array().unwrap() {
            events.push((e["tick"].as_u64().unwrap() as u32, id.as_str().unwrap()));
        }
    }
    let mut actual = h
        .failures()
        .iter()
        .map(|&(t, i)| (t, b.id(i)))
        .collect::<Vec<_>>();
    events.sort_unstable();
    actual.sort_unstable();
    assert_eq!(actual.len(), 90);
    assert_eq!(actual, events);
    let lost: BTreeSet<_> = c["support_losses"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| (e[0].as_str().unwrap(), e[1].as_str().unwrap()))
        .collect();
    let got: BTreeSet<_> = h.losses().map(|(u, l)| (b.id(u), b.id(l))).collect();
    assert_eq!(got.len(), 2038);
    assert_eq!(got.symmetric_difference(&lost).next(), None);
    let debris = c["debris"].as_array().unwrap();
    assert_eq!(debris.len(), 159);
    let mut unmatched = h.pieces().to_vec();
    for piece in debris {
        assert_eq!(piece["members"].as_array().unwrap().len(), 1);
        assert_eq!(piece["shapes"].as_array().unwrap().len(), 1);
        let size = vec3(&piece["shapes"][0]["size"]);
        let pos = unmatched.iter().position(|v| {
            piece["members"][0] == b.id(v.source)
                && piece["first"] == v.tick
                && size.abs_diff_eq(v.size, 1e-5)
        });
        assert!(
            pos.is_some(),
            "missing piece {} {} {:?}",
            piece["members"][0],
            piece["first"],
            size
        );
        unmatched.swap_remove(pos.unwrap());
    }
    assert!(unmatched.is_empty());
}

fn rotation(v: &Value) -> Mat3 {
    let a = &v["basis"];
    Mat3::from_cols(vec3(&a[0]), vec3(&a[1]), vec3(&a[2]))
}
fn check_launch(b: &Building, h: &Instance, launches: &Value) {
    let expected = launches.as_array().unwrap();
    assert_eq!(expected.len(), h.pieces().len());
    let mut max = [0_f32; 5];
    for (p, r) in h.pieces().iter().zip(expected) {
        assert_eq!(r["id"], b.id(p.source));
        let errors = [
            (p.mass - number(&r["mass"]) as f32).abs(),
            p.center.distance(vec3(&r["pose"]["p"])),
            (p.basis - rotation(&r["pose"]))
                .to_cols_array()
                .into_iter()
                .map(f32::abs)
                .fold(0., f32::max),
            p.linear.distance(vec3(&r["linear"])),
            p.angular.distance(vec3(&r["angular"])),
        ];
        for (a, d) in max.iter_mut().zip(errors) {
            assert!(d.is_finite());
            *a = a.max(d);
        }
    }

    assert!(max.iter().all(|&v| v < 1e-4));
}
const TRIALS: usize = 3;
fn stress(
    buildings: &[Building],
    n: usize,
    rays: &[Ray],
    anchors: &[usize],
    shots: &Value,
    corner: &Value,
    launches: &Value,
    #[cfg(native_contacts)] engine: &contacts::Engine,
    #[cfg(native_contacts)] trace: &contacts::Trace,
) {
    let size = buildings.len();
    let end = archive_end(corner);

    let models = buildings
        .iter()
        .map(Building::allocated_bytes)
        .sum::<usize>();
    let mut peak_model = 0;
    let mut results: [Vec<u128>; 7] = Default::default();
    let mut board = None;
    for _ in 0..TRIALS {
        for scenario in 0..4 {
            let mut town = buildings.iter().map(Building::spawn).collect::<Vec<_>>();
            #[cfg(native_contacts)]
            let mut worlds: Vec<_> = buildings.iter().map(|b| engine.create(b)).collect();
            let ticks = [600, 246, 1, 661][scenario];
            for t in 0..ticks {
                let fire = if scenario == 1 && t % 36 == 0 {
                    rays.get(t / 36).copied()
                } else {
                    None
                };
                let active_shot = fire.is_some() || town[0].in_flight();
                let before = Instant::now();
                for (j, h) in town.iter_mut().enumerate() {
                    if j < n && t == 0 {
                        if scenario == 2 {
                            h.release(&[board.unwrap()]);
                        }
                        if scenario == 3 {
                            h.release(anchors);
                        }
                    }
                    if scenario != 3 || j >= n || t <= end {
                        h.step(if j < n { fire } else { None });
                    }
                    #[cfg(native_contacts)]
                    worlds[j].advance(h, t);
                }
                black_box(&town);
                let elapsed = before.elapsed().as_nanos();
                #[cfg(native_contacts)]
                if scenario == 3 {
                    for w in &worlds[..n] {
                        trace.verify(w, t);
                    }
                }
                match scenario {
                    0 => results[0].push(elapsed),
                    1 if active_shot => results[1].push(elapsed),
                    1 => {}
                    2 => results[2].push(elapsed),
                    _ => {
                        if t <= 82 {
                            results[3].push(elapsed);
                        }
                        if t == 0 {
                            results[4].push(elapsed);
                        }
                        results[5].push(elapsed);
                        if t <= 286 {
                            results[6].push(elapsed);
                        }
                    }
                }
            }
            peak_model =
                peak_model.max(models + town.iter().map(Instance::allocated_bytes).sum::<usize>());
            for (j, h) in town.iter().enumerate() {
                let b = &buildings[j];
                if j >= n || scenario == 0 {
                    assert!(h.failures().is_empty() && h.impacts().is_empty());
                    continue;
                }
                match scenario {
                    1 => {
                        check_shots(b, h, shots);
                        board = Some(h.impacts()[0].member);
                    }
                    2 => {
                        assert_eq!(h.failures(), &[(0, board.unwrap())]);
                        assert!(h.losses().count() > 0);
                    }
                    _ => {
                        check_corner(b, h, corner);
                        check_launch(b, h, launches);
                    }
                }
            }
        }
    }
    assert_eq!(results[1].len(), 8 * TRIALS);
    println!(
        "copies={size} active={n} models={models} model_and_state={peak_model} process_peak_kib={}",
        peak_kib()
    );
    for (label, times) in [
        "intact",
        "impact_ticks",
        "forced_board",
        "corner_0_82",
        "corner_command",
        "corner_0_660",
        "corner_0_286",
    ]
    .iter()
    .zip(&mut results)
    {
        stats(label, times);
    }
}

#[test]
#[ignore = "requires OCCIDENTAL_9079 pointing to the private valley export"]
fn dormant_storage() {
    let dir = PathBuf::from(std::env::var_os("OCCIDENTAL_9079").unwrap());
    let read = |name: &str| std::fs::read(dir.join(format!("{name}.json"))).unwrap();
    let b = Building::import(&read("members"), &read("materials"), &read("graph"));
    assert_eq!(b.len(), 7025);
    let mut cold = saltcreek_sim::western::Sleeper::new(&b);
    let dormant = cold.allocated_bytes();
    for _ in 0..3600 {
        cold.step(None)
    }
    assert_eq!(cold.allocated_bytes(), dormant);
    let normal = b.spawn();
    let active = cold.wake();
    for i in 0..b.len() {
        assert_eq!(normal.load(i), active.load(i));
    }
    println!(
        "bytes model={} eager={} cold={} awake={}",
        b.allocated_bytes(),
        normal.allocated_bytes(),
        dormant,
        cold.allocated_bytes()
    );
    assert!(cold.try_sleep(true));
    assert_eq!(cold.allocated_bytes(), dormant);
}
