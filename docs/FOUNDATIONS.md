# Occidental foundation contacts and 50-building replay

**The 4 ms gate remains open.** With 50 buildings loaded, one collapse in fast mode measured 2.30 ms p95, then 2.56 ms in a repeat. The worst tick went from 3.298 ms in the first batch to 11.311 ms in the repeat. All 50 collapsing at once reached 313.812 ms in the first batch and 169.384 ms in the repeat. The faster settings also change where pieces land and when they stop. Use the default solver for comparisons with Godot.

[All 112 timing rows](FOUNDATIONS.csv) · [Previous measurements](CONTACTS.md) · [Structural replay](WESTERN-SCALE.md)

## What changed

Godot 4.7.2 [wraps its height fields](https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/jolt_physics/shapes/jolt_height_map_shape_3d.cpp) in a [double-sided shape](https://github.com/godotengine/godot/blob/ed1daf0bf001b61586d9930840f2f1394092c079/modules/jolt_physics/shapes/jolt_custom_double_sided_shape.cpp). The native adapter had matched the terrain diagonal but ignored contacts from below. Ordinary contact generation now accepts both faces only on tagged terrain. The separate Jolt continuous sweep still uses its built-in settings.

The public controls compare a falling block and a 570 kg block straddling a flat height field from either side. In the latter cases the centre starts 9 cm above or below the surface with a 38.75 cm vertical half-extent. The lower block should be pushed down on the first step. The upper block should rise and settle.

| Full solver vs Godot | First sleep, both | Largest centre difference |
| --- | ---: | ---: |
| Fall onto box floor | 67 | 0.048 µm |
| Embedded from above | 31 | 0.014 µm |
| Embedded from below | Never in 180 steps | 1.785 µm |

Each comparison covers 181 observations including launch. Sleep flags agree throughout. The build also removes a support at tick 90 and checks that the resting piece wakes and falls in both modes.

## Western 9079 comparison

Each copy has 7,025 members. Both solvers passed the same structural checks against Western, including six shots, 90 failures by ID and tick, 2,038 lost supports and all 159 launches. Both settled all pieces. For a final pose to count, the centre must be within 5 cm **and** the angle within 5° at tick 660. The full parity check also requires every recorded sample and the complete sleep history to agree. Both solvers report `contact_parity=false`.

| Compared to Western | [Previous](CONTACTS.md) | Full | Fast |
| --- | ---: | ---: | ---: |
| Foundation fragments within tolerance | 9/22 | 9/22 | 9/22 |
| Pier fragments within tolerance | 3/18 | 7/18 | 5/18 |
| All final poses within tolerance | 112/159 | 116/159 | 109/159 |
| Identical sleep and wake sequences | 107/159 | 108/159 | 9/159 |
| Last rest tick (Western 286) | 225 | 225 | 237 |
| Median final error, mm | 0.92 | 0.90 | 2.21 |
| p95 final error, m | 0.420 | 0.420 | 0.867 |
| Worst final error, m | 2.23 | 2.23 | 4.51 |
| Median absolute error in last rest tick | 0 | 0 | 52 |

A separate Western capture sampled every tick through tick 6. Its foundation samples at ticks 0 and 6 exactly reproduced the original recording. Both solvers matched all 22 foundation launch poses, then only 10 at tick 1 and one at tick 2. The largest centre difference was 8.70 cm at tick 1 and 17.57 cm at tick 2. The discrepancy starts while both modes are still resolving the initial overlaps at full iterations. Switching off accelerated sleep cannot fix that first step. The isolated terrain fix improved four pier results but left the foundation count unchanged.

The next comparison needs the actual contact normals, penetrations and constraint order for the first step of the embedded pile. Standalone worlds have different body IDs and Jolt uses those IDs to sort contacts. Its contribution remains unverified.

## Timings

MINI S, Intel N100, Windows x64, one simulation thread. Rust 1.101.0 GNU release, LLVM-MinGW Clang 23.1.8, Godot 4.7.2's Jolt 5.5.0. Headless at fixed 60 Hz. GPU, browser, window and drawing buffer are unused. All times below are wall-clock milliseconds. Peak MiB is the process high-water mark including fixture parsing, structural data, Jolt and replay buffers. At 50 loaded with all active the Rust model and state alone account for 277.65 MiB.

Each size ran in its own process for three trials. The last three columns cover corner release through Western's final rest tick (0–286 inclusive, 861 samples). The CSV also includes the full 0–660 window, command tick, early collapse, intact, impacts and forced board removal. The six shots detach no members. The forced break measures launch only. Each active copy's native trajectory must repeat exactly at every tick, checked outside the timer.

### Fast, opt in with `--fast`

| Loaded | Active | Peak MiB | Impact worst | Mean | p95 | Worst |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 173.81 | 0.547 | 0.798 | 2.470 | 4.789 |
| 5 | 1 | 173.84 | 0.658 | 0.814 | 2.435 | 4.060 |
| 5 | 5 | 173.84 | 3.243 | 4.107 | 12.406 | 16.587 |
| 20 | 1 | 213.98 | 0.618 | 0.842 | 2.635 | 4.400 |
| 20 | 20 | 224.50 | 15.662 | 17.635 | 54.692 | 79.860 |
| 50 | 1 | 498.23 | 1.481 | 0.739 | 2.300 | 3.298 |
| 50 | 50 | 525.70 | 34.062 | 43.099 | 128.504 | 313.812 |

### Fast repeat after rebuilding the executable

| Loaded | Active | Peak MiB | Impact worst | Mean | p95 | Worst |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 1 | 498.05 | 1.112 | 0.863 | 2.565 | 11.311 |
| 50 | 50 | 526.67 | 31.827 | 39.440 | 119.847 | 169.384 |

The repeat used the same solver and private inputs after adding the public controls. It ran in a fresh process for another three trials. The CSV labels this run `repeat`. With one active, the worst tick in the first 83 steps took 3.437 ms. The 11.311 ms peak came later. These totals cannot distinguish a solver spike from an operating system delay.

### Full, default

| Loaded | Active | Peak MiB | Impact worst | Mean | p95 | Worst |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 173.71 | 0.811 | 3.320 | 11.658 | 20.254 |
| 5 | 1 | 173.77 | 0.881 | 3.352 | 11.517 | 24.498 |
| 5 | 5 | 173.77 | 3.859 | 16.577 | 57.730 | 78.902 |
| 20 | 1 | 215.74 | 1.011 | 3.330 | 11.681 | 28.011 |
| 20 | 20 | 240.08 | 12.546 | 63.424 | 222.796 | 298.517 |
| 50 | 1 | 499.53 | 0.697 | 3.114 | 10.922 | 12.516 |
| 50 | 50 | 557.95 | 31.129 | 155.542 | 551.886 | 759.656 |

Every loaded building steps on every tick. Each has a separate Jolt world. All active means simultaneous releases in every loaded building simulated sequentially with no cross-building collisions. Parsing, construction and validation are outside the timer. The first matrix shared the machine with development work. The repeat ran separately. Wall-clock peaks include scheduling delays. No trials or spikes were discarded.

## Why fast mode differs

- The full solver uses 20 velocity and 8 position iterations. Fast mode starts at 6 and 3. Bodies weighing at least 100 kg keep the full budget for their first two steps to handle deep overlap. Long, tilted pieces retain the full budget and ordinary sleep because they can pivot off a ledge. Jolt can raise iterations for the entire connected island.
- Fast mode limits enhanced internal edge removal to terrain. After three consecutive quiet steps it can hold a fragment against fixed geometry. This needs four upward contact points within 2 mm, estimated point speed below 3 cm/s and displacement below 1 mm including rotation. Held pieces retain collision shapes. Removing an overlapping support within 5 cm wakes them, as can an impact from a body moving over 1 m/s. Impact wake happens after the solve, so the first impact treats the held body as static.
- Early holds change load transfer and sleep histories. The fast mode is a speed experiment. Neither matching one isolated contact nor clearing the budget once establishes gameplay parity.

## Reproduce

Follow the [build and fixture instructions](CONTACTS.md#reproduce). The native build runs four controls in each mode. With the Godot executable available, run the three trajectory comparisons. Use the .exe suffix on Windows.

```text
python tools/compare_drop.py <godot-4.7.2-executable> target/contact-run/western_scale
target/contact-run/western_scale <export> 50 <pre-contact> <collisions.json>
target/contact-run/western_scale <export> 50 <pre-contact> <collisions.json> --fast
```

Repeat for 1, 5, 20 and 50. The host prints the solver on stderr. Use `CHECK_ONLY=1` for just the private reference comparison. Private Western data stays local.
