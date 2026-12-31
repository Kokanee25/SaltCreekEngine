//! One process per town size. Use a release build and a single calling thread.
use saltcreek_engine::replay::{House, Replay};
use std::{hint::black_box, time::Instant};

#[cfg(windows)]
fn peak_kib() -> usize {
    // PROCESS_MEMORY_COUNTERS, including the two leading DWORDs.
    #[repr(C)]
    struct Counters {
        size: u32,
        faults: u32,
        peak: usize,
        other: [usize; 7],
    }
    #[link(name = "psapi")]
    extern "system" {
        fn GetProcessMemoryInfo(handle: isize, counters: *mut Counters, size: u32) -> i32;
    }
    let size = std::mem::size_of::<Counters>() as u32;
    let mut info = Counters {
        size,
        faults: 0,
        peak: 0,
        other: [0; 7],
    };
    // SAFETY: -1 is the Windows current process pseudo-handle. The OS
    // writes no more than the size of our live C-layout buffer.
    assert_ne!(unsafe { GetProcessMemoryInfo(-1, &mut info, size) }, 0);
    info.peak / 1024
}
#[cfg(target_os = "linux")]
fn peak_kib() -> usize {
    std::fs::read_to_string("/proc/self/status")
        .unwrap()
        .lines()
        .find(|s| s.starts_with("VmHWM:"))
        .unwrap()
        .split_whitespace()
        .nth(1)
        .unwrap()
        .parse()
        .unwrap()
}
#[cfg(not(any(windows, target_os = "linux")))]
fn peak_kib() -> usize {
    0
}

fn stats(label: &str, times: &mut [u128]) {
    times.sort_unstable();
    println!(
        "{label} n={} mean_ns={:.1} p95_ns={} worst_ns={}",
        times.len(),
        times.iter().sum::<u128>() as f64 / times.len() as f64,
        times[(times.len() * 95).div_ceil(100) - 1],
        times.last().unwrap()
    );
}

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
