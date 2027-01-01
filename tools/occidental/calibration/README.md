# Lighting 05 · Diffuse daylight calibration

[Lighting 04](../irradiance/README.md) used artistic gains. Here we measure the sky and once-reflected light reaching oak and paper before material tint and exposure. Use `--calibrated` for the new comparison. Western and the older lab remain unchanged.

## Method

* The [CPU path tracer](../../../src/render/calibration.rs) uses the offline renderer's BVH with oriented solids at actual member thickness from Western 9079. The earlier whole-scene stills have different geometry and lights. The reference reads neither voxel occupancy nor probe values.
* Both models include 6,939 opaque members of 7,025, skipping 86 panes. They share five diffuse reflectances and one sky/ground function. That isolates transport error but cannot validate those assumptions. No solar disk, emissives, self-shadowing by the cosmetic kit, transmission, multiple bounces or Godot ambient term. This cannot rule out double-counted ambient light in the final image.
* Sample a cosine hemisphere at each receiver. Escaping rays contribute sky. A hit gets one cosine-weighted ray about the solid normal. If it escapes, add exterior radiance times surface albedo to bounce. Estimate irradiance divided by π in linear RGB with two shifted Halton sequences of 16,384 paths per point.
* [Replay](replay.gd) saves the GPU's 512-path atlas. [Fit](fit.py) mirrors the material shader's normal offset, interpolation, validity and angular response before contact shading. Each scalar gain minimises squared linear luminance error through the origin using RGB weights 0.2126, 0.7152 and 0.0722.
* A shared pair of gains fitted to one half of each surface worsened combined error on the opposite side of the label from 1.019 to 1.176 stops. We discarded it. Fit the surfaces separately using 216 tabletop points and 96 around the label. Validate with another 312 shifted positions on the same square metre and cylinder, using new sample shifts. These coefficients are local to this geometry, orientation and sky.

## Held-out measurements

Windows Intel N100, Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan, no browser. The isolated compute replay reported a 720 × 450 window, no rendered scene and a 26 × 3520 RGBA16F atlas. Rust and NumPy run on CPU without a window.

| Surface | Sky before | Sky fitted | Bounce before | Bounce fitted |
| --- | ---: | ---: | ---: | ---: |
| Oak | 3.4 | 0.5905 | 5 | 1.0786 |
| Paper | 3.4 | 1.9676 | 5 | 2.5802 |

| Light | Earlier MAE | Fitted MAE | Fitted bias | Fitted p95 | Reference replicate MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sky and ground | 2.208 | 0.540 | +0.134 | 2.698 | 0.140 |
| One bounce | 1.582 | 0.443 | −0.249 | 1.255 | 0.107 |
| Sum | 1.905 | 0.304 | −0.096 | 0.826 | 0.066 |

Values in stops. Compare log2 luminances floored at 0.00001, then average absolute differences (MAE), signed differences (bias) or take the 95th percentile of absolute differences. Replicate MAE compares the two reference estimates. Bounce linear RGB MAE fell from 0.002525 to 0.000328. Combined MAE fell from 2.361 to 0.249 stops on oak and 0.880 to 0.427 on paper. Sky alone still misses at grazing angles. Opposing errors can cancel in the sum.

## One siding board

130 × 100 × 220 occupancy cells at 10 cm. 26 × 20 × 44 probes at 50 cm. The grid spans 13 × 10 × 22 m (2,860 m³ bounding volume including solids and open air). Of 22,880 probes, 19,177 were valid.

Replay uses the [same dispatch](../daylight/field.gd) at **64 paths per probe** for the original damage experiment. Reset occupancy and path bounds, then remove the same board. Six updates retraced 3,405 probes each. Every updated buffer matched the first and a fresh post-removal rebuild byte for byte. Exclude one warm-up. Five trials, same device as above.

| Work in ms | 1 | 2 | 3 | 4 | 5 | Median | Worst |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU restamp and enqueue | 11.80 | 12.95 | 10.76 | 12.71 | 12.02 | 12.02 | 12.95 |
| GPU selective trace | 158.83 | 159.18 | 158.94 | 159.12 | 159.14 | 159.12 | 159.18 |
| GPU full intact trace | 663.47 | 682.83 | 673.14 | 674.90 | 681.26 | 674.90 | 682.83 |

The separate full post-removal control took 674.99 ms once. Timestamps bracket only the compute dispatch including the skip test. The [Godot 4.7 Vulkan driver](https://github.com/godotengine/godot/blob/4.7-stable/drivers/vulkan/rendering_device_driver_vulkan.cpp#L6105-L6135) returns nanoseconds. CPU times exclude render-thread uploads. No end-to-end shot latency, scene rendering or debris simulation is included. This is a mini PC diagnostic. Gaming GPU performance remains unknown.

## Godot check

Same hardware, Western build 9079 at noon, 640 × 360 host window, 1280 × 720 viewport and 640 × 360 planar reflection, exposure 0.9 × 2.8. The oak and paper use the fitted coefficients in both the main and reflected views where present. Other receivers keep their earlier settings. These checks use rendered pixels, separately from the linear-light fit.

| Fixed crop | Lighting 04 | Calibrated | Fitted bounce contribution | Reset drift |
| --- | ---: | ---: | ---: | ---: |
| Window oak | 30.994 | 28.928 | 0.062 | 0.006 |
| Old Rye label | 55.207 | 45.437 | 1.741 | 0.015 |

Mean display luma on a 0–255 scale from lossless frames. Subtract the sky-only treatment to estimate the bounce contribution. Reset drift is the mean absolute difference after restoring the old settings. The changes are small on oak and more visible on paper. Better agreement on incoming diffuse light does not guarantee a better final picture. Use the lossless measurements for small changes that JPEG compression may obscure.

The [reviewer](review.py) validated 18 static conditions and 66 moving frames. All seven receivers and their reflected copies kept the expected settings. Exposure and per-view visible draw counts stayed fixed. Godot reported seven leaked texture RIDs, 223 ObjectDB instances and 13 resources still in use after capture at shutdown, matching Lighting 04. Cleanup is unresolved.

## Reproduce privately

Start with an empty directory outside Git and the original intact 9079 members.json including transform basis, quaternion, position, size, kind and wood. Supply absolute paths for Godot. Use the Python environment and counter kit from [Lighting 04](../irradiance/README.md).

```sh
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script ABSOLUTE_PATH_TO_REPLAY_GD -- MEMBERS_JSON OUTPUT_DIRECTORY
cargo run --release --bin saltcreek-engine -- calibrate MEMBERS_JSON OUTPUT_DIRECTORY/matched.json
python tools/occidental/calibration/fit.py OUTPUT_DIRECTORY
python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_GAME_DIRECTORY --calibrated out/Counter-01/kit
python -m unittest discover -s tools/occidental/calibration
```

Require a completed replay with field.f16 and replay.json. Compare gains from fit.json with the frozen values in [receiver.gd](../irradiance/receiver.gd). Bounce.svg shows held-out light values on shared scales. Both sides of the private Occidental.html viewer are Godot captures.
