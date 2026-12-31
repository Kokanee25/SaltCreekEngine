# Headless Occidental scale test

## What was measured

The input is the existing browser export of the Occidental, including **1,569 boards and 208 assemblies**. A Node tool freezes the original geometry, links, load capacities and ray inputs before running the browser simulation to obtain comparison outcomes. Rust independently intersects board boxes, opens a small aperture, removes a board on a second solid hit, redistributes support loads, integrates springs and joint wear, and drops failed groups vertically. The expected outcomes are used only by checks.

This is the early test of the current model. The [full Western export](OCCIDENTAL-EXPORT.md) is still outstanding. The imported graph groups pieces and uses the browser's construction assumptions. It does not contain every authored stud or fastener. Position, size and material give an identity within each copy that survives row reordering. It can change when the source geometry is edited.

## Memory

Windows x64 MINI S, Intel N100, Rust 1.101.0 release build. One simulation thread. No graphics context, browser, window or drawing buffer. Each row is a fresh process with independent copies, including geometry and support links.

| Copies | Boards | Assemblies | Model bytes | Peak working set, KiB |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1,569 | 208 | 106,188 | 8,048 |
| 5 | 7,845 | 1,040 | 530,940 | 8,040 |
| 20 | 31,380 | 4,160 | 2,123,760 | 8,560 |
| 50 | 78,450 | 10,400 | 5,309,400 | 11,736 |

Model bytes include the house descriptor, board and assembly allocations, inline links and traversal order. The ratio is 67.7 bytes per board including its share of graph data. The process high-water mark also includes the loader, an intact template, runtime, temporary allocations and timing buffers. It can peak during import. These columns overlap. Neither predicts the memory of a furnished, rendered town.

## Step time

Each entry gives **mean / p95 / worst in microseconds** for the entire town at a fixed 60 Hz. Each size ran ten repeats. Commands and solver work are timed together. Validation, fixture parsing and reset copies are outside the timer. A single event targets the last building directly. Other buildings check whether they are sleeping. There is no spatial search across town.

| Copies | Intact | Six shot ticks per repeat | One active collapse | All corners at once |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.055 / 0.1 / 9.6 | 33.93 / 54.2 / 105.1 | 1.71 / 6.4 / 27.1 | 1.61 / 6.1 / 22.1 |
| 5 | 0.064 / 0.1 / 0.5 | 30.63 / 36.7 / 39.4 | 1.69 / 6.6 / 25.2 | 12.70 / 34.7 / 464.7 |
| 20 | 0.120 / 0.2 / 14.1 | 31.36 / 39.1 / 59.0 | 1.91 / 6.6 / 109.3 | 50.01 / 142.0 / 416.6 |
| 50 | 0.262 / 0.3 / 41.8 | 31.32 / 35.1 / 72.5 | 1.87 / 6.6 / 25.6 | 148.05 / 377.3 / 2,780.8 |

Per row there are 3,600 intact intervals, 60 shot intervals and 2,200 active intervals in each collapse test. Nearest-rank percentiles. The intact measurements are near the timer resolution and include clock overhead. The all-corners test releases 15 anchors per copy on the same tick. No collision between copies is simulated.

## Outcome check and outstanding difference

Six hits struck IDs 3400, 3400, 3399, 3399, 3398 and 3398. The three boards detached without releasing a panel. After reset, all 50 assembly IDs and their failure ticks matched the browser, including 17 wall panels. The last failure was at tick 143. **Rust reached sleep at tick 220 and JavaScript at 234.** Rust omits rotating fragments, debris contacts and the browser's settling model. This prevents a claim of physics equivalence. The low memory figure only clears an early feasibility check. The full test must be rerun after task 8 and before native rendering.

## Standalone simulation check

After separating the simulation from the desktop tools, all four sizes passed again on the same Windows x64 N100 in release mode. The 50-copy model still used 5,309,400 bytes. Peak working set was 11,792 KiB. The worst simultaneous collapse step took 2.1845 ms in this repeat. The same 50 groups failed on the same ticks and the 14-tick settling discrepancy remains. The difference between individual worst ticks is insufficient evidence of a speedup.

On this Windows host the previous desktop build graph had 83 distinct external package names. The isolated simulation graph has six, including two direct dependencies, `glam` and `serde_json`. Count unique names from `cargo tree --locked -p saltcreek-sim --prefix none --edges normal,build --format "{p}"`, excluding the root. This measures build dependencies, not memory savings. The separate all-target dependency check also sees packages that are inactive on this host.

## Reproduce

Run from the repository root with stable Rust, Node and Python. Only scene export uses the native scene builder. The replay and scale runs need no graphics hardware.

```text
python tools/play.py
node tools/test_play.cjs
node tools/export_replay.cjs
python tools/check_sim_dependencies.py
cargo test --release --locked -p saltcreek-sim --lib
cargo test --release --locked -p saltcreek-sim --test replay -- --ignored
cargo run --release --locked -p saltcreek-sim --example occidental_scale -- 1
cargo run --release --locked -p saltcreek-sim --example occidental_scale -- 5
cargo run --release --locked -p saltcreek-sim --example occidental_scale -- 20
cargo run --release --locked -p saltcreek-sim --example occidental_scale -- 50
```

The executable prints nanoseconds. Divide by 1,000 for the table. On Linux it reports VmHWM. On Windows it reports PeakWorkingSetSize. Other hosts currently report zero for that field, meaning unavailable.
