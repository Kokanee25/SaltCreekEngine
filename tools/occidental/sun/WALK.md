# Lighting 08 · Reusing bounced sunlight in motion

Can a moving camera keep most of the [Lighting 07](GATHER.md) accuracy with 16 paths per visible receiver instead of 128? This Godot lab runs a new GPU solve for every recorded pose. It records the rendered scene and measures **only the solar bounce** before material tint, exposure and final reconstruction. Western stays unchanged.

## Measured results

The 16-ray pass cut isolated GPU time by **81%**. On average across moving samples it stayed close to the 128-ray control. Surfaces without usable history were still worse. The next comparison should spend extra rays on those points and measure both groups separately.

Windows Intel N100 with Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan, no browser. The capture used a 640 × 360 window and 1280 × 720 internal view at fixed exposure. The isolated afternoon replay used a 720 × 450 window with 160 × 90 input sites. These are diagnostic measurements.

* GPU median after one warm-up and three timed runs on the same static inputs was **387.18 ms** for 128 paths and **72.98 ms** for 16 paths including reprojection and filtering. This excludes extracting points, drawing the scene, sky updates, reconstruction, index builds, damage rebuilds, capture and offline controls. It is not a frame time. Each of the two history buffers costs 921,600 bytes.
* Across 48 moving poses, 78.75% of valid sites found history. Across eight scored moving poses, 107,962 sites averaged 0.005191 error raw, 0.002920 accumulated, 0.001673 filtered and 0.001718 with 128 rays. Compare all valid samples weighted equally. The two nearest values differ by only 2.6%.
* Among those moving checkpoints, the 85,926 matches averaged 0.001433 filtered versus 0.001744 for 128 rays. The **22,036 unmatched sites regressed** to 0.002608 versus 0.001613. Unmatched points include newly exposed surfaces, grazing edges and conservative rejections.
* For the four transitions between walk-35 and walk-39, the mean absolute change in error over 43,363 matches was 0.007825 raw, 0.002192 accumulated, 0.001614 filtered and 0.002773 at 128 rays. Filtering reduced this fluctuation by 42% relative to the control. This is a short matched sample of motion, not a ghosting verdict.
* All 96 poses passed checks on 1,294,048 valid samples. Each fresh segment started with zero reuse. In the first frame after the siding release, filtered error was 29% higher than the control. By the eighth frame it was 27% lower. The lining still blocked the direct patch until its own release opened 62.5%. After the wider release the patch was fully open and Western reported 118 broken members.
* The first three snapshots accounted for 7,025 members each, including damaged pieces. The last two accounted for 7,018 each. Every comparison within a checkpoint shares its own live snapshot. Avoid attributing all between-snapshot changes to the two selected boards. Godot reported seven leaked textures, 219 ObjectDB instances and 13 resources at shutdown after capture.

### Checkpoint errors

Mean absolute linear luminance error against the 512-path solar reference at 255,219 sites. Smaller is closer. History is the accumulated 16-ray estimate before spatial filtering. The first pose is 00 in each segment.

| Pose | Points | Reuse | Raw 16 | History | Filtered 08 | 128-ray 07 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| noon-00 | 14289 | 0.0% | 0.000159 | 0.000159 | 0.000140 | 0.000143 |
| noon-07 | 14245 | 94.1% | 0.000160 | 0.000137 | 0.000111 | 0.000134 |
| walk-00 | 14203 | 0.0% | 0.003219 | 0.003219 | 0.001586 | 0.001118 |
| walk-07 | 14156 | 94.1% | 0.003227 | 0.001457 | 0.000952 | 0.001124 |
| walk-15 | 14213 | 78.9% | 0.003355 | 0.001772 | 0.001299 | 0.001166 |
| walk-23 | 14266 | 77.6% | 0.003332 | 0.001759 | 0.001238 | 0.001155 |
| walk-35 | 13125 | 79.8% | 0.005612 | 0.003370 | 0.001829 | 0.001812 |
| walk-36 | 13255 | 79.4% | 0.005861 | 0.003370 | 0.001861 | 0.001892 |
| walk-37 | 13353 | 81.3% | 0.005899 | 0.003368 | 0.001817 | 0.001909 |
| walk-38 | 13398 | 81.9% | 0.006106 | 0.003338 | 0.001805 | 0.001980 |
| walk-39 | 13454 | 81.8% | 0.006241 | 0.003428 | 0.001856 | 0.002078 |
| walk-55 | 12898 | 76.0% | 0.005375 | 0.003118 | 0.001739 | 0.001826 |
| walk-63 | 12898 | 97.5% | 0.005487 | 0.001984 | 0.001297 | 0.001826 |
| board-00 | 12911 | 0.0% | 0.005381 | 0.005381 | 0.002367 | 0.001840 |
| board-07 | 12880 | 97.4% | 0.005425 | 0.002277 | 0.001336 | 0.001832 |
| slot-00 | 12900 | 0.0% | 0.005475 | 0.005475 | 0.002397 | 0.001836 |
| slot-07 | 12911 | 97.5% | 0.005470 | 0.002260 | 0.001353 | 0.001854 |
| breach-00 | 12916 | 0.0% | 0.005992 | 0.005992 | 0.002684 | 0.002059 |
| breach-07 | 12948 | 97.2% | 0.005935 | 0.002521 | 0.001529 | 0.002043 |

## What runs on the GPU

1. Extract one world-space position and normal from each 8 × 8 pixel block at the opaque pass. Use the actual current camera. [Gather](../daylight/gather.glsl) 16 cosine-weighted directions toward oriented building members. Vary the disk rotation and the radial stratification each frame. Test the path to the sun at the next hit.
2. [Reproject](../daylight/temporal.glsl) each point through the previous pose and lens. Search the nearest 3 × 3 previous sites. Reject missing or off-screen samples, surface normal agreement below 0.94, differences over 14 mm from either tangent plane and positions beyond 1.4 sample spacings clamped to 35–180 mm. Pick the closest compatible match. This assumes stationary surfaces within each segment. Nearby parallel surfaces can still alias.
3. Average the matched result with the new rays. Cap the effective weight at eight observations, then use an exponential update of one eighth. Store the accumulated estimate before blurring. Apply a separate 5 × 5 spatial filter weighted by pixel distance, world distance, plane separation and normal agreement. [Reconstruct](../daylight/resolve.glsl) at full resolution. There is no feedback from the spatially filtered image.
4. A damage or lighting change starts a new field and two new history buffers. The first accepted frame must use zero previous samples. The field rebuild, settling and the lack of debris in solar visibility remain limitations. This measures recovery after the reset. It does not measure real shot latency or continuous destruction.

## Test design

* The [camera](walk.gd) holds the shaded noon bar for eight frames. At 16:45 it pauses inside the doorway, moves to the bar, turns toward the staircase and holds the final pose. The 64-frame route includes 48 moving poses. It is a camera stress test without player collision. The simulation is paused while each segment is drawn.
* A ray selects exterior siding, then the interior lining. The last release opens the wider wall section. Use Western's forced breaks and wait for the structure to settle at each stage. Capture eight frames after each rebuild. The geometric sunlight test is the same 4,800-ray patch as [Lighting 06](README.md).
* Record 96 frames. After each live resolve, read back the receiver, raw estimate, previous index, age, accumulated light and final estimate. For 19 checkpoints only, run the original 128-path shader on the same points **after** saving the live result. This does not touch history. Generate the independent 512-path Rust reference after Godot exits. The 128-path and CPU controls never enter the live lighting.
* The [reviewer](walk.py) independently checks the previous camera projection, surface compatibility and blend equation for every reused sample. It checks every fresh sample against the raw value, including all cuts. Compare the pointwise errors and the change in signed error at reprojected matches during four consecutive turn transitions. The latter excludes newly visible points and does not detect every visible artifact.

## Reproduce privately

Use [the same isolated fixture as Lighting 07](GATHER.md#reproduction). Set REPLAY_GD to [replay.gd](../calibration/replay.gd). The isolated GPU benchmark uses the saved Lighting 07 afternoon snapshot and receiver buffer. Keep capture and timing outputs separate. Provide absolute paths to Godot.

```sh
cargo build --release --bin saltcreek-engine
python tools/occidental/run.py GODOT WESTERN_9079 OUTPUT --temporal ENGINE_EXECUTABLE
python -m unittest discover -s tools/occidental/sun
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script REPLAY_GD -- LIGHTING_07/late/scene.json REPLAY_OUTPUT --temporal
```

Use the generated Occidental.html locally. Play or scrub the scene. Next comparison jumps between reference checkpoints. The maps stay on the last scored frame between checkpoints and identify it by number. Playback speed is for review. To rebuild the viewer from existing output, use `python tools/occidental/sun/walk.py OUTPUT ENGINE_EXECUTABLE`. The offline jobs reuse saved traces only with identical scene and sample inputs. All geometry, measurements, frames and review files stay private.
