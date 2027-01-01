# Lighting 09 · Bounced sunlight on newly visible surfaces

The adaptive pass reduced error at all 19 checkpoints. It spent more GPU time. The most useful result came from the **inner lining**. After that board came out, the 512-path reference changed at 3,916 points. At those points the mean absolute error fell from 0.002849 to 0.001494, a **47.6% reduction** versus [Lighting 08](WALK.md).

## Measured results

All numbers below use a Windows Intel N100 with Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan and no browser. The capture window measured 640 × 360 with an internal 1280 × 720 view. The isolated replay used a 720 × 450 window and the same 160 × 90 input grid. Use these diagnostics for comparisons on this machine only.

* Across 96 poses, the reviewer checked 1,294,055 valid sites. Across the eight moving reference checkpoints, all 108,006 sites averaged **0.001669 → 0.001348** in absolute linear luminance error, down 19.2%. Every sample has equal weight.
* **21,992 unmatched points** averaged 0.002672 → **0.001456** (45.5% lower). The 128-path control averaged 0.001617. **86,014 matches** averaged 0.001413 → **0.001321** (6.5% lower). The 128-path control averaged 0.001744.
* Over four successive turn transitions with 43,416 matches, the average absolute change in signed error went from 0.001623 to 0.001544. This short check cannot establish stability over long motion.
* At the first solved pose after each break, error fell 44.6% for siding, 44.5% for lining and 42.6% for the wider breach. By the eighth pose the differences narrowed to 6.9%, 6.2% and 6.0%.

## Which light really changed?

For each release, retrace the same post-break points with only the newly broken members put back. Keep camera, normals, sun and the reference ray sequence fixed. Count absolute luminance differences above 0.000001. This isolates the effect of geometry on the bounce at the current positions. It does not recreate the pre-shot image. The direct opening is the separate 4,800-ray patch test.

| First pose | Direct opening | Changed points | Changed points reusing history | Error on changed points, 08 → 09 |
| --- | ---: | ---: | ---: | ---: |
| Siding off | 0% | 1 | 1 | One point cannot establish a trend |
| Lining off | 62.5% | 3,916 | 1,062 | 0.002849 → 0.001494 |
| Wider breach | 100% | 10,861 | 0 | 0.002854 → 0.001622 |

The inner lining blocked the sun after the first break. The whole-view gain there mostly measures lower sampling noise. **7,897 history rejections** for one removed board show the cost of tracking every geometric hit, including paths that returned no light. With the lining removed, 8,235 matches were rejected. The latter cut also lost seven unrelated members. They enter the dependency check and remain absent from both reference variants. Western reported 118 broken pieces after the wider release.

The test does not separate the effects of extra rays and reuse. Retained samples at changed points can still lag. Next, compare with a cold 64-path solve and test a narrower dependency rule on the same captured inputs. Measure error specifically on changed points and the cost of both approaches.

## GPU cost

For one isolated replay of all 96 poses, the sum of the GPU intervals rose from **7,420.01 to 10,959.74 ms** (+47.7%). Both versions ran in sequence, 08 first. Each segment includes its first dispatch. This measures only the history, gather and filter passes, including dependency work in 09. It excludes the diagnostic input copy, receiver extraction, draw, reconstruction, readback, sky, index builds and offline controls. It cannot establish a game frame rate.

| Poses | 08 median ms | 09 median ms | 08 p95 ms | 09 p95 ms |
| --- | ---: | ---: | ---: | ---: |
| All 96 | 76.76 | 111.80 | 89.66 | 205.82 |
| Moving 48 | 78.66 | 125.20 | 81.72 | 147.93 |
| Stationary after initial pose, 43 | 73.60 | 82.13 | 79.77 | 95.29 |

The first siding, lining and breach poses took 89.66 → 205.82 ms, 89.72 → 211.28 ms and 93.41 → 283.34 ms respectively. These individual intervals can include first-use costs.

## Checkpoint errors

Mean absolute error against the 512-path reference across 255,285 sites. Lower is closer. Rejected counts history matches dropped for damage only. A full reset never looks for matches. Reduction uses unrounded values.

| Pose | Valid | Reused | Rejected | 08 | 09 | 07 (128 paths) | Reduction vs 08 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| noon-00 | 14289 | 0 | 0 | 0.000140 | 0.000119 | 0.000143 | 15.4% |
| noon-07 | 14245 | 13409 | 0 | 0.000111 | 0.000109 | 0.000134 | 2.0% |
| walk-00 | 14156 | 0 | 0 | 0.001623 | 0.000939 | 0.001116 | 42.1% |
| walk-07 | 14175 | 13567 | 0 | 0.000920 | 0.000839 | 0.001120 | 8.8% |
| walk-15 | 14237 | 11235 | 0 | 0.001295 | 0.001037 | 0.001162 | 19.9% |
| walk-23 | 14263 | 11085 | 0 | 0.001252 | 0.000970 | 0.001155 | 22.5% |
| walk-35 | 13162 | 10475 | 0 | 0.001821 | 0.001473 | 0.001799 | 19.1% |
| walk-36 | 13275 | 10680 | 0 | 0.001840 | 0.001493 | 0.001896 | 18.9% |
| walk-37 | 13337 | 10840 | 0 | 0.001790 | 0.001483 | 0.001916 | 17.1% |
| walk-38 | 13386 | 10912 | 0 | 0.001818 | 0.001493 | 0.001983 | 17.9% |
| walk-39 | 13441 | 10984 | 0 | 0.001856 | 0.001514 | 0.002089 | 18.4% |
| walk-55 | 12905 | 9803 | 0 | 0.001740 | 0.001371 | 0.001825 | 21.2% |
| walk-63 | 12905 | 12605 | 0 | 0.001266 | 0.001192 | 0.001825 | 5.9% |
| board-00 | 12898 | 4816 | 7897 | 0.002367 | 0.001311 | 0.001826 | 44.6% |
| board-07 | 12921 | 12721 | 0 | 0.001325 | 0.001233 | 0.001817 | 6.9% |
| slot-00 | 12870 | 4316 | 8235 | 0.002385 | 0.001324 | 0.001850 | 44.5% |
| slot-07 | 12900 | 12602 | 0 | 0.001323 | 0.001241 | 0.001837 | 6.2% |
| breach-00 | 12952 | 0 | 0 | 0.002723 | 0.001562 | 0.002068 | 42.6% |
| breach-07 | 12968 | 12750 | 0 | 0.001577 | 0.001482 | 0.002053 | 6.0% |

## What runs

* [Lighting 08](WALK.md) and 09 receive matching positions, normals, camera and exposure on every pose. Each has its own history. The displayed room uses 09. Only solar bounce at the 160 × 90 sample grid is scored. Neither the full picture nor direct sunlight is scored.
* [Reproject](../daylight/temporal.glsl) before tracing. Use [64 paths](../daylight/gather.glsl) for a point with no surviving match, 16 otherwise. Keep the previous eight-observation weight cap and spatial filter. A fresh point can be newly visible, a grazing edge, a failed match or a damage rejection.
* Each sampled position keeps a 1,024-bit set. Record the member hit by each bounce ray and any blocker on the way to the sun. Take the union along the matched history before the spatial filter. This set can outlive most of the radiance it describes. Different members can share a bit. Both cost extra resets. The set covers traced paths only. It cannot prove that every change to the true light field was discovered.
* [Compare the solid inventories](../daylight/field.gd) at a cut. When only a small number of solids disappeared, reuse compatible histories whose sets miss all removed tags. A new solid, changed solid, changed sun or more than 16 removals starts cold. The 16-member limit is a conservative lab choice. The two path buffers and damage bits add 3,686,528 bytes at this resolution. The extra paired 08 control takes 2,764,800 bytes. These counts exclude process overhead.
* The lab still pauses Western, waits for forced breaks to settle, rebuilds the sky grid and solid index and carries history by CPU readback between segments. Debris can appear in the picture without occluding solar paths. This measures the first solved view after rebuilding. Live shot latency, continuous debris occlusion, general light leaks and gaming hardware performance remain open.

## Checks and reproduction

Use the private [Lighting 07 fixture](GATHER.md#reproduction) with Godot 4.7.2 and Western 9079. Use fresh output and timing folders. Keep the capture, geometry, timings and review files local.

```sh
cargo build --release --bin saltcreek-engine
python tools/occidental/run.py GODOT WESTERN_9079 OUTPUT --adaptive ENGINE_EXECUTABLE
python -m unittest discover -s tools/occidental/sun
```

For each of noon, walk, board, slot and breach, give the following command absolute paths, replacing CASE with the segment name and REPLAY_GD with [replay.gd](../calibration/replay.gd).

```sh
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script REPLAY_GD -- OUTPUT/CASE/scene.json TIMINGS --adaptive
```

Use the paired replay logs for timings. Live capture can miss timestamp pairs during readbacks. The [reviewer](walk.py) checks both histories, their inputs, projections, filter ages, sample budgets and the damage decisions against saved dependency bits. It runs the independent 512-path Rust solve after the game exits. The 128-path 07 control also uses the same points. Neither control feeds live history.

In Occidental.html, choose Turn, Siding, Lining or Wall down. Toggle **Show path decisions** to see retained points in blue, damage rejections in orange and unmatched points in cream. The lower maps show the last scored checkpoint, identified by frame. The room view and path decisions follow every frame. Use the first frame of each release for the gain and loss maps. The scrubber plays captures at review speed.

The fixture warned about two bed slat draws during loading. After the completed capture, shutdown reported seven leaked textures, 219 ObjectDB instances and 13 resources still in use.
