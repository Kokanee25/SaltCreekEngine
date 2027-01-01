# Lighting 07 · Where reflected sunlight lands

[Lighting 06](README.md) overlit the window wall while leaving the interior too dark. We kept its sky treatment and tested the transport of **one diffuse solar bounce**. The new GPU pass starts paths at visible surfaces. Its spatial index chooses which pieces a ray needs to test. The original board dimensions and rotations decide what it actually hits. There are no regional gains or fitted brightness multipliers.

## Results

Windows Intel N100, Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan. The capture used a 640 × 360 window, a 1280 × 720 scene target and fixed exposure of 0.9 × 2.8. No browser. This is a light transport comparison on a diagnostic machine.

**Raw solar bounce.** Linear luminance before applying the receiver colour. The first numerical light column is the mean traced value. The next three report mean absolute error per point against that reference. Split is half the mean absolute difference between two 256-path reference sets. All 79,144 valid sites count.

| Scenario | Sites | Reference | 06 error | Voxel error | 07 error | Split |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 08:00 windows | 13203 | 0.000042 | 0.000079 | 0.000981 | 0.000074 | 0.000034 |
| 12:00 bar | 14245 | 0.000084 | 0.000083 | 0.000099 | 0.000134 | 0.000064 |
| 16:45 stairs | 12911 | 0.005632 | 0.006211 | 0.005364 | 0.001840 | 0.000805 |
| One siding board | 12904 | 0.005706 | 0.006242 | 0.005447 | 0.001841 | 0.000812 |
| Lining out too | 12898 | 0.005826 | 0.006243 | 0.005490 | 0.001841 | 0.000814 |
| Wall down | 12983 | 0.009281 | 0.006957 | 0.007658 | 0.002052 | 0.000912 |

The intact afternoon point error fell 70%. The wall release fell 71%. The noon signal is weak and its pointwise result regressed. At 128 paths a rare hit can overestimate one point while the next receives nothing. The room average alone would have missed this failure.

**Where it lands.** Mean light divided by the reference mean within each region. A value of 1.00 means equal to two decimals. Values can still differ at individual points.

| Scenario | Wall 06 | Wall voxel | Wall 07 | Room 06 | Room voxel | Room 07 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 16:45 stairs | 2.64 | 0.93 | 1.00 | 0.46 | 0.26 | 1.00 |
| One siding board | 2.61 | 0.96 | 1.00 | 0.46 | 0.26 | 1.00 |
| Lining out too | 2.54 | 0.93 | 1.00 | 0.44 | 0.26 | 1.00 |
| Wall down | 2.01 | 1.32 | 1.00 | 0.74 | 0.51 | 1.00 |

At 16:45, tracing at the visible receivers removes much of the window-wall excess even with the old grid. The interior still gets only 26% of the traced mean in the voxel trial. Intersecting the actual members changes that to 100% rounded. The 2,945 wall sites average 0.007023 versus 0.007048 traced. The 9,966 remaining sites average 0.005233 versus 0.005214.

**Finished picture.** Mean absolute error in stops over 144 tiles. Reset is the difference between repeated Western frames. Open is direct access to the sun over the test patch. Compare the freshly captured 06 and 07 on each row. Different launches can load different trim and settle debris differently.

| Scenario | 06 error | 07 error | Reset | Open |
| --- | ---: | ---: | ---: | ---: |
| 08:00 windows | 0.00065 | 0.00050 | 0.00184 | — |
| 12:00 bar | 0.00050 | 0.00068 | 0.00085 | — |
| 16:45 stairs | 0.02189 | 0.00159 | 0.00207 | 0.0% |
| One siding board | 0.02196 | 0.00146 | 0.00169 | 0.0% |
| Lining out too | 0.02226 | 0.00152 | 0.00157 | 62.5% |
| Wall down | 0.01963 | 0.00123 | 0.00094 | 100.0% |

Morning and noon changes are below reset variation. The afternoon image error fell by about 93% for the intact saloon and one-board case and 94% for the wider release. This describes a small difference in overall luminance, not the percentage of an image that looks real.

### Snapshot checks and cost

* Western returned 7,025 members initially and 7,021 at 16:45 before damage, with four upstairs joists absent. The last two states also lost twelve street railing balusters beyond the voxel grid. [Restoring them](restore.py) in separate replays changed no CPU or voxel value. Maximum absolute GPU board difference was 1.49 × 10⁻⁸. The reviewer requires the exact restored member list, identical receiver data and agreement within 10⁻⁷. Any unreported interior omission fails the check. The wide snapshot had 118 broken members. The conspicuous diagonal debris also appears in the Western control.
* An isolated compute replay of the intact afternoon points on the same machine used a 720 × 450 window with no scene target. Median GPU timestamps over three runs after one warm-up were **197.23 ms** with voxels and **386.95 ms** with oriented boxes for 128 paths per site. These timings exclude the sky, rasterisation, index construction, readback and reconstruction. The 17,811,192 bytes of lab buffers include both controls. Stamp and index preparation took 395.24 ms in this capture.
* This is a frozen-view quality experiment. The GPU solves once and reuses that result for the paused picture. Settled frame timing does not include the solve. Moving cameras, disocclusion and gaming GPU performance are unproven. Before reducing path counts, keep the raw-site test and the noon regression. Godot again reported seven leaked textures, 219 ObjectDB instances and 13 outstanding resources after capture.

## Controls

* Every row uses the same frozen Western scene for six images. The sequence is Western, room skylight, Lighting 06, Lighting 07, traced solar bounce and Western repeated. Exposure, camera, forced releases and the eight-frame sampling phase must match. Existing lamps, direct light, sky and grading are shared for 06, 07 and the reference. Only the solar bounce changes. This test cannot judge a whole path-traced image.
* Lighting 06 places 22,880 probes half a metre apart. Its first-hit and sun rays traverse 10 cm occupied cells, and six directional lobes supply nearby receivers. The new path keeps that calculation available as the control. Each case rebuilds the field.
* Freeze one visible point near the centre of each 8 × 8 block of pixels. The [compute shader](../daylight/gather.glsl) launches a group of 64 lanes per point. Each lane traces two stratified, cosine-weighted directions. The disk rotation varies by site. A first hit returns material reflectance times the incident cosine and solar energy only if the next segment sees the sun. Average the 128 results. This shader never reads the offline light values.
* Trace these same directions twice. The diagnostic pass intersects the old 10 cm voxel grid. Lighting 07 walks a separate index of 57 × 48 × 84 bins with three bins per metre. Each bin has a contiguous list of possible member IDs in a GPU buffer. Transform rays to member coordinates and intersect the actual boxes. Keep the nearest entry until traversal reaches that distance. This includes overhangs outside the old grid. The voxel comparison therefore tests both shape and coverage changes. The first comparison from 06 to the voxel control also changes sampling and the receiver origin, so it cannot assign all the difference to interpolation.
* [The capture script](study.gd) freezes the GPU buffer on the render thread before the CPU copy. It saves both GPU results before invoking the [independent Rust solver](../../../src/render/calibration/sun.rs). Rust uses oriented boxes in a BVH, a different direction sequence and two sets of 256 paths. Both methods start 12 mm off the receiver. The [reviewer](review.py) requires identical positions, normals and baseline data, valid path counts and matching damage. A first attempt with differing sample positions was discarded.
* Reconstruct the 07 and reference bounce from their respective 160 × 90 samples with the same spatial, depth and normal weights. The 06 resolve uses its original per-pixel interpolation. Compare lossless frames and also score the raw samples before any reconstruction or receiver tint. The full-frame comparison favours methods with shared reconstruction. Pointwise errors are the main transport evidence. Both methods still share colour proxies, omit loose debris, transmit through glass and exclude terrain and neighbouring buildings.
* The window-wall region starts at building x = 12.3 m. It is used only for reporting. Visibility of the test patch comes from 4,800 independent geometric rays. A forced release removes the exterior siding. The optional second release removes its inner lining. The wider release uses the earlier lab's section and waits for damage to settle.

## Reproduction

Use the [private Lighting 06 setup](README.md#reproduce-privately) with the same desktop Vulkan device, Western build 9079 and locally built Rust executable. Supply absolute paths to Godot. The replay requires the intact afternoon snapshot and its sibling samples.bin. Keep the output directories separate and empty.

```sh
cargo build --release --bin saltcreek-engine
python tools/occidental/run.py GODOT WESTERN_9079 OUTPUT --gather ENGINE_EXECUTABLE
python -m unittest discover -s tools/occidental/sun
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script REPLAY_GD -- OUTPUT/late/scene.json REPLAY_OUTPUT --gather
```

Use [replay.gd](../calibration/replay.gd) as REPLAY_GD. The first command after compilation runs the game and generates the private viewer. Rebuild just the viewer with `python tools/occidental/sun/review.py OUTPUT`. Use `--sun` for the previous lab. Keep exports, buffers, captures, hardware logs and HTML private.
