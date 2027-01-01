# Lighting 06 · Where sunlight bounces

Does adding a single diffuse solar bounce improve the furnished Occidental at the same exposure? [The live pass](../daylight/trace.glsl) runs in Godot. [The offline control](../../../src/render/calibration/sun.rs) traces **only that bounce**. Both keep Western's direct lighting, lamps, ambient, reflections and post effects. The numerical comparison before shading is the stronger test of light transport.

## Results

Windows, Intel N100 with Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan. No browser. The capture window was 640 × 360 with a 1280 × 720 internal target. Exposure stayed at 0.9 × 2.8. All numbers below are local diagnostics. No gaming GPU performance verdict.

**Image error.** Mean absolute error in stops over 16 × 9 tiles of the lossless images, against the hybrid path reference. Lower is closer. Reset is the difference between two Western captures. Open is geometric visibility of the test patch.

| Case | Western | With sky | With sun bounce | Reset | Open |
| --- | ---: | ---: | ---: | ---: | ---: |
| 08:00 windows | 0.22927 | 0.00069 | 0.00060 | 0.00113 | — |
| 12:00 bar | 0.45187 | 0.00133 | 0.00049 | 0.00064 | — |
| 16:45 stairs | 0.22072 | 0.02845 | 0.02189 | 0.00239 | 0.0% |
| One siding board | 0.22181 | 0.02870 | 0.02195 | 0.00221 | 0.0% |
| Lining out too | 0.22119 | 0.02929 | 0.02213 | 0.00199 | 62.5% |
| Wall down | 0.32554 | 0.03937 | 0.01980 | 0.00113 | 100.0% |

The morning difference is smaller than the reset variation. Noon changes very little. The strongest evidence comes from the afternoon. Western alone is further away in part because the hybrid reference already contains the earlier sky pass. Use the two middle columns to judge the new work.

**Solar term alone.** Mean linear luminance before receiver tint across 79,073 valid sites. MAE is the mean absolute per-site error. The reference mean also equals the error of always predicting zero. Weak indicates a total interpolation weight below 0.05. Every valid site is scored, including poorly supported ones.

| Case | Sites | Probes | Traced | MAE | Split | Weak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 08:00 windows | 13203 | 0.000051 | 0.000042 | 0.000079 | 0.000034 | 5.2% |
| 12:00 bar | 14245 | 0.000024 | 0.000084 | 0.000083 | 0.000064 | 7.9% |
| 16:45 stairs | 12911 | 0.006084 | 0.005632 | 0.006211 | 0.000805 | 13.2% |
| One siding board | 12904 | 0.006082 | 0.005706 | 0.006242 | 0.000812 | 12.7% |
| Lining out too | 12897 | 0.006058 | 0.005826 | 0.006243 | 0.000814 | 13.2% |
| Wall down | 12913 | 0.010635 | 0.009231 | 0.007020 | 0.000914 | 10.8% |

At 16:45 with the wall intact, 2,945 sites at building x ≥ 12.3 m average 0.01861 versus 0.00705 traced. The other 9,966 average 0.00238 versus 0.00521. The global mean hides these opposite errors. The closed wall and small opening still have worse pointwise error than predicting zero. Probe spacing, conservative stair and window occupancy, and visibility rejection need separate tests before any gain adjustment.

The initial room has 7,025 members. By the afternoon three trim records are absent from the live list without a broken flag. The same 7,022 starting IDs account for each afternoon snapshot including its broken members. One then two forced releases left the test patch 0% then 62.5% open. Western recorded 41 cumulative forced releases and 118 broken members after the wider release. The long diagonal debris also appears in the Western control. It is visible to the camera and absent from both bounce models. Each pair uses the same snapshot. Avoid interpreting morning-to-afternoon changes as an isolated lighting test.

### Cost

Whole-view GPU medians in ms over ten settled frames. The last column measures wall time in ms for one CPU reference process, including I/O. Neither the offline solve nor the initial field update is part of the frame medians. The sky and solar modes share a shader that also evaluates probe visibility. Subtracting those columns does not measure the cost of tracing the sun.

| Case | Western | With sky | With sun bounce | CPU reference |
| --- | ---: | ---: | ---: | ---: |
| 08:00 windows | 480.7 | 499.4 | 500.5 | 7330 |
| 12:00 bar | 518.7 | 539.4 | 539.9 | 8368 |
| 16:45 stairs | 414.1 | 431.8 | 432.4 | 7292 |
| One siding board | 414.1 | 431.6 | 433.0 | 8028 |
| Lining out too | 412.7 | 430.1 | 430.9 | 7939 |
| Wall down | 363.1 | 380.5 | 382.2 | 6801 |

The isolated afternoon replay on the same device used a 720 × 450 window with no scene target. GPU timestamps around the sky and solar compute dispatches totalled 2437.38 ms for eight 64-path batches. A separate 64-path replay took 379.07 ms for all 22,880 probes and 114.35 ms for the 4,384 probes marked after removing siding. These are medians of five after one warm-up. The incremental and full 64-path results matched byte for byte across the sky and six solar lobes. This checks invalidation within the same model. The 512-path images always use a full rebuild. Multi-batch incremental history would need to preserve bounds across all batches.

Capture buffers total 16,022,400 bytes including 2,196,480 for the solar field and 921,600 for the diagnostic samples. This excludes drivers, game resources and process memory. Shutdown still reported seven leaked textures, 219 ObjectDB instances and 13 resources after the last capture. Cleanup remains open.

## What the camera sees

* At 08:00 look across the tables toward the front windows. The actual morning sun faces the yard. Bright windows alone do not imply that sun reaches the floor.
* At 12:00 look past the stove toward the shaded bar.
* At 16:45 face the window wall and stairs. Keep that camera, sun and exposure for the damage trials.
* Cast a horizontal ray through the wall, select the nearest oriented box and use Western's forced member release. The first board is siding. A second release on the same line removes the lining as a separate positive control. The beam test projects 4,800 positions across a fixed 24 × 100 cm patch from 40 cm inboard toward the sun. It measures direct geometric access independently of either light estimate.
* Release the wider wall section using the earlier lab's selection, then wait for damage to settle. The release count and eventual broken count can differ. This is a forced opening with a settled view. Weapon penetration, live shot latency and moving debris shadows remain untested.

Each row contains Western with the lab disabled, the earlier room skylight, skylight plus solar bounce, skylight plus the traced solar contribution, and a return to Western. Pause the world, lock exposure, align sample phase and check damage, camera and light before scoring. The slider shows compressed previews. Use the original PNGs and linear buffers to measure small differences.

## How the comparison works

1. Read direction and linear colour times energy from Western's directional light. Snapshot the attached members separately for every case. Glass transmits freely. The two models share five diffuse colours. Loose bodies, people, furniture outside the member set, terrain and neighbouring buildings do not participate as bounce blockers.
2. Rebuild 22,880 probes at 50 cm spacing over 13 × 10 × 22 m. The existing 10 cm grid stamps axis-aligned member bounds. In each of eight batches of 64 directions per free probe, test the first opaque hit for visibility toward the sun. Accumulate reflectance times light and incident cosine into six cosine lobes using the uniform-sphere weight. A miss contributes no solar bounce. The sun segment participates in the path bounds used for dirty updates.
3. [Resolve](../daylight/resolve.glsl) the new contribution at opaque pixels using depth, normal, facing and trilinear weights. Six occupancy tests along each link reject blocked neighbours. Add the solar term multiplied by a receiver colour proxy in HDR. The rest of the scene uses the [room skylight](../daylight/README.md) with its existing grade. The [oak and paper fit](../calibration/README.md) only applies to those separate material receivers. This test cannot rule out duplicated ambient light, validate real albedos or establish multi-bounce accuracy.
4. At one pixel per 8 × 8 block export position, normal and pre-material solar estimate. Trace two shifted cosine-weighted sets of 256 paths at each valid point against the actual oriented boxes in the Rust BVH. Offset starts by 12 mm to allow for reconstructed depth. Each path tests the sun at its next hit. No probe estimates inform the traced result. The split diagnostic is half the absolute luminance difference between the two sets, averaged over sites. It measures sampling noise only.
5. Compare the two estimates directly in linear luminance. For the reference picture only, reconstruct the traced samples using nearby depth, position and normal agreement, then use the same colour proxy and post processing. Thin silhouettes can lack a matching sample. A comparison of the finished frames alone hides errors because most of the image is shared. The bounce maps show unsmoothed samples on a common scale.

## Reproduce privately

Use the [isolated Western 9079 setup](../README.md) and a Forward+ Vulkan device. Use an empty output directory and absolute paths for the Godot replay. Install NumPy and Pillow for the reviewer.

```sh
cargo build --release --bin saltcreek-engine
python tools/occidental/run.py GODOT WESTERN_9079 OUTPUT --sun ENGINE_EXECUTABLE
python tools/occidental/sun/review.py OUTPUT
python -m unittest discover -s tools/occidental/sun
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script REPLAY_GD -- OUTPUT/late/scene.json OUTPUT --sun
```

Use the executable just built for `ENGINE_EXECUTABLE` and [replay.gd](../calibration/replay.gd) for `REPLAY_GD`. The capture command already runs the reviewer. Rerun it alone to regenerate Occidental.html and comparison.json. The optional `--quick` capture uses 768 × 432, 128 paths per free probe and 64 paths per reference site. Keep all captures, private geometry, reports and the offline viewer out of Git.
