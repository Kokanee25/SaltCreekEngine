//! One process per town size. Use a release build and a single calling thread.
use saltcreek_sim::{House, Replay};
use std::{hint::black_box, time::Instant};

mod common;
use common::{peak_kib, stats};

fn main() {
    let size: usize = std::env::args().nth(1).expect("size").parse().unwrap();
    assert!([1, 5, 20, 50].contains(&size));
    let fixture = Replay::load(&std::fs::read("out/occidental-replay.json").unwrap());
    assert_eq!(fixture.rays.len(), 6);
    assert_eq!(fixture.hits, [3400, 3400, 3399, 3399, 3398, 3398]);
    assert_eq!(fixture.fallen.len(), 50);
    // Compare every new failure on the exact tick outside the timed loop.
    let mut probe = fixture.intact.clone();
    probe.release(&fixture.release);
    let mut seen = vec![false; 208];
    let mut events = Vec::new();
    let mut sleep = None;
    for tick in 0..=360 {
        if tick > 0 {
            probe.tick();
        }
        for id in probe.fallen() {
            if !seen[id] {
                events.push((tick, id));
                seen[id] = true;
            }
        }
        if probe.sleeping() {
            sleep.get_or_insert(tick);
        }
    }
    let mut expected = fixture.failures.clone();
    expected.sort_unstable();
    assert_eq!(events, expected, "assembly failure ticks diverged");
    println!(
        "Rust sleep tick {}, browser sleep tick {}",
        sleep.unwrap(),
        fixture.sleep_tick
    );
    drop(probe);
    let mut town = vec![fixture.intact.clone(); size];
    let target = size - 1;
    let mut idle = Vec::new();
    let mut shots = Vec::new();
    let mut collapse = Vec::new();
    let mut active = Vec::new();
    for _ in 0..10 {
        town[target] = fixture.intact.clone();
        for _ in 0..360 {
            let now = Instant::now();
            for house in black_box(&mut town) {
                house.tick();
            }
            idle.push(now.elapsed().as_nanos());
        }
        for (index, (ray, &expected)) in fixture.rays.iter().zip(&fixture.hits).enumerate() {
            let now = Instant::now();
            let actual = town[target].shoot(*ray);
            for house in black_box(&mut town) {
                house.tick();
            }
            shots.push(now.elapsed().as_nanos());
            assert_eq!(actual.unwrap().0, expected);
            assert_eq!(town[target].removed(), (index + 1) / 2);
            assert_eq!(town[target].pierced(), index / 2 + 1);
            for _ in 1..36 {
                for house in &mut town {
                    house.tick();
                }
            }
        }
        assert_eq!(town[target].removed(), 3);
        assert!(town[target].fallen().is_empty());
        town[target] = fixture.intact.clone();
        for i in 0..360 {
            let was_active = i == 0 || !town[target].sleeping();
            let now = Instant::now();
            if i == 0 {
                town[target].release(&fixture.release);
            }
            for house in black_box(&mut town) {
                house.tick();
            }
            let dt = now.elapsed().as_nanos();
            collapse.push(dt);
            if was_active {
                active.push(dt);
            }
        }
        assert!(town[target].sleeping());
        assert_eq!(
            town[target].fallen(),
            fixture.fallen,
            "corner release diverged"
        );
        assert!(town[..target]
            .iter()
            .all(|h| h.fallen().is_empty() && h.removed() == 0 && h.sleeping()));
    }
    // Separate stress case. Trigger every corner simultaneously and
    // measure the entire town per step until the last body sleeps.
    let mut simultaneous = Vec::new();
    for _ in 0..10 {
        town.fill(fixture.intact.clone());
        for i in 0..360 {
            let now = Instant::now();
            for house in black_box(&mut town) {
                if i == 0 {
                    house.release(&fixture.release);
                }
                house.tick();
            }
            simultaneous.push(now.elapsed().as_nanos());
            if town.iter().all(House::sleeping) {
                break;
            }
        }
        assert!(town
            .iter()
            .all(|h| h.sleeping() && h.fallen() == fixture.fallen));
    }
    println!(
        "copies={size} boards={} model_bytes={} peak_process_kib={}",
        1569 * size,
        town.iter().map(House::bytes).sum::<usize>(),
        peak_kib()
    );
    stats("intact", &mut idle);
    stats("shot_ticks", &mut shots);
    stats("collapse_active", &mut active);
    stats("collapse_all", &mut collapse);
    stats("all_corners_active", &mut simultaneous);
}
