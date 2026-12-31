# Occidental browser measurements

The browser prototype runs JavaScript and WebGL 2. These measurements cannot predict native Rust rendering or a gaming PC. No Shadow PC results have been collected.

## Conditions

- 31 December 2026. AZW MINI S, Windows x64, Intel N100 and Intel UHD Graphics. Chrome 159.0.8154.113 headless using ANGLE Direct3D 11. The browser reported the hardware adapter.
- [Source under test](https://github.com/Kokanee25/SaltCreekEngine/commit/ced777f7a277859e1641d4369fac155e67eaaa98). Fixed Performance preset. Each scenario was run three times per configuration. Window figures are headless CSS viewport sizes. At DPR 1 they match the WebGL drawing buffers.
- The doorway view includes the bar and mirror. The wall view faces the east boards. Six shots pierce and remove three boards. A separate exterior view measures a controlled release of the entrance supports. [Camera locations and checks](RUNTIME.md).
- FPS uses all frames divided by total seconds. The p95 and worst columns pool the three trials. Draws are WebGL submissions per frame. Sim includes fixed updates and the synchronous part of fire or release. Draw CPU measures the draw function including any driver stalls. The two times do not sum to the browser interval. GPU time was not measured.
- Default uses Chrome's normal pacing. The second configuration requests `--disable-gpu-vsync` and `--disable-frame-rate-limit` together. A request does not prove that a physical display ran without a cap. The idle rate estimates animation callback cadence before scene rendering. Results include long stalls.

## Reproduce

Use Node, Chrome and Playwright with the packed saloon. Keep the raw reports on the review machine. The summary tool checks scenario outcomes before pooling intervals. For a repeat on another machine, preserve the hardware and driver details with the results.

```text
python tools/play.py
node tools/bench_milestone.cjs
node tools/bench_milestone.cjs --1080
node tools/bench_milestone.cjs --uncapped
node tools/bench_milestone.cjs --1080 --uncapped
node tools/summarize_bench.cjs out/milestone.json out/milestone-1080.json out/milestone-uncapped.json out/milestone-1080-uncapped.json
```

## Measurements recovered from the phone reports

[Trial results as CSV](BROWSER-TRIALS.csv) cover 75 scenario runs, 8,847 frame intervals and 166 separate Chrome memory readings. Each row summarizes one scenario in one trial. Blank columns indicate missing measurements. The machine, adapter and Performance preset above apply throughout. The earlier three-scenario tests ran headless Chrome 159 with default pacing, a 1280 × 720 viewport and a 1280 × 720 buffer. Their JSON did not record idle callback rate, DPR, per-frame CPU splits or hit IDs. They checked outcomes by counts. The four-scenario runs also enforce hit IDs.

The original [929f282 test](https://github.com/Kokanee25/SaltCreekEngine/commit/929f28230913da486e24a574f20e111d4353d04a) used the wall for the intact view. These three rows pool three trials each.

| Scenario | Frames | FPS | p95 ms | Worst ms | Mean / peak draws | Peak JS heap MiB | Peak Chrome private commit MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Intact wall | 409 | 33.72 | 36.20 | 36.90 | 24.00 / 24 | 98.89 | 795.60 |
| Six shots | 433 | 28.83 | 88.70 | 162.20 | 30.41 / 87 | 103.72 | 794.32 |
| Corner collapse | 270 | 22.61 | 54.30 | 95.40 | 28.34 / 81 | 101.19 | 793.37 |

The Windows sampler summed private committed bytes across a separate isolated Chrome instance including its GPU process. It captured 47 intact, 71 shooting and 48 collapse samples. This includes browser overhead and can miss brief peaks. The JS heap estimate overlaps it. Do not add the columns, interpret either as VRAM or compare either to the Rust model allocation. The CSV contains reviewed measurements only. Source reports stay local.

## Earlier board comparison

Same MINI S, Windows, Intel UHD, Chrome 159 headless, 1280 × 720 viewport and drawing buffer, Performance preset, default pacing. The original three-scenario benchmark had no doorway view or CPU split. It ran three times on each revision. The shooting figures below are separate from the new runs.

| Revision | Shots FPS | p95 ms | Worst ms | Peak draws | Frames over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 412e798 | 29.08 | 88.3 | 162.4 | 87 | 18 of 439 |
| 11a5ace | 30.51 | 70.8 | 106.7 | 36 | 2 of 428 |

All eight shadow comparisons matched a full redraw. In two board removals the changed portion of the room grid required 432 bytes each, compared with 4,587,520 for the complete grid. These are transfer sizes, not process memory.

## Four-scenario results

At 720p the doorway took 39 draws versus 24 for the wall. At 1080p every default-paced scenario missed a 16.7 ms frame budget at p95. With frame limiting disabled by request, a single 1080p east-wall interval lasted 4,337.8 ms. Its cause is unresolved. Some frames arrived in bursts. The uncapped-request figures are scheduling diagnostics and cannot establish how smoothly a player would see the game.

### 1280 × 720 · default

Viewport 1280 × 720, DPR 1, idle callbacks 55.56 Hz.

| View | Frames | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway to bar | 302 | 24.80 | 53.80 | 54.40 | 39.00 | 0.21 | 11.39 |
| East wall | 408 | 33.63 | 36.20 | 37.90 | 24.00 | 0.22 | 7.98 |
| Boards | 424 | 30.14 | 70.80 | 105.10 | 28.31 | 0.52 | 11.29 |
| Corner collapse | 273 | 22.87 | 54.30 | 88.60 | 28.33 | 2.08 | 11.25 |

### 1920 × 1080 · default

Viewport 1920 × 1080, DPR 1, idle callbacks 55.87 Hz.

| View | Frames | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway to bar | 179 | 14.52 | 72.40 | 73.50 | 39.00 | 0.26 | 12.00 |
| East wall | 210 | 17.03 | 71.80 | 75.60 | 24.00 | 0.66 | 9.20 |
| Boards | 233 | 15.23 | 126.00 | 143.70 | 30.45 | 1.21 | 17.23 |
| Corner collapse | 172 | 14.23 | 88.50 | 107.00 | 29.11 | 3.49 | 12.35 |

### 1280 × 720 · uncapped requested

Viewport 1280 × 720, DPR 1, idle callbacks 57.14 Hz.

| View | Frames | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway to bar | 285 | 23.40 | 57.40 | 74.90 | 39.00 | 0.16 | 40.77 |
| East wall | 540 | 41.70 | 24.60 | 739.60 | 24.00 | 0.11 | 18.79 |
| Boards | 855 | 25.81 | 129.20 | 1182.10 | 27.05 | 0.32 | 33.71 |
| Corner collapse | 267 | 20.31 | 77.80 | 345.10 | 28.36 | 1.46 | 46.23 |

### 1920 × 1080 · uncapped requested

Viewport 1920 × 1080, DPR 1, idle callbacks 57.47 Hz.

| View | Frames | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway to bar | 167 | 13.63 | 94.70 | 105.60 | 39.00 | 0.22 | 71.34 |
| East wall | 214 | 15.86 | 37.40 | 4337.80 | 24.00 | 0.11 | 49.60 |
| Boards | 788 | 15.31 | 90.70 | 2288.90 | 27.21 | 0.36 | 59.22 |
| Corner collapse | 188 | 11.86 | 158.90 | 846.10 | 28.93 | 2.12 | 80.82 |
