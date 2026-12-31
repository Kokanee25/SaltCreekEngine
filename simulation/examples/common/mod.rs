#[cfg(windows)]
pub fn peak_kib() -> usize {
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
pub fn peak_kib() -> usize {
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
pub fn peak_kib() -> usize {
    0
}

pub fn stats(label: &str, times: &mut [u128]) {
    times.sort_unstable();
    println!(
        "{label} n={} mean_ns={:.1} p95_ns={} worst_ns={}",
        times.len(),
        times.iter().sum::<u128>() as f64 / times.len() as f64,
        times[(times.len() * 95).div_ceil(100) - 1],
        times.last().unwrap()
    );
}
