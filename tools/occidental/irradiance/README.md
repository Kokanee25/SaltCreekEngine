# Daylight at the bar · Lighting 04

[Counter 01](../counter/README.md) is the control throughout. The [Godot fixture](../counter/study.gd) keeps the rebuilt oak, finish maps, Glass 02 pair, six-face room capture, live planar reflection, sun, lens and exposure in both passes. It changes how seven surfaces receive light. This study runs against the existing export in isolation. It leaves Western and the standalone renderer untouched.

## Reproduce

Build the [counter kit](../counter/README.md#reproduce) first. Use the same Python environment, Godot 4.7.2 Forward+ and Western build 9079.

```sh
python -m unittest discover -s tools/occidental/irradiance
python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --irradiance out/Counter-01/kit
```

Add `--quick` for a 768 × 432 diagnostic sweep with 256 paths per probe and two extra gain settings. Only the full run generates the private **Occidental.html**. Open locally, select **Old Rye** or **Window**, and use **Add bounce**, **Add sky** or **Contact**. Each mode holds the other contributions fixed. **Zero light** compares the new shaders at zero gain against the earlier materials. **Reset** restores those materials after the treatments. **Camera arc** samples nine corresponding positions in two 33-frame passes. Keep images, comparison data and raw reports outside Git.

## What moves and what stays fixed

* The [field](../daylight/field.gd) stamps member bounds into 10 cm cells, skipping glass and broken members. Each valid probe traces 512 paths over eight frames. The [compute shader](../daylight/trace.glsl) stores two RGB signals and two luminance-weighted direction vectors with their weights. One signal reaches the sky or ground proxy directly. The other gets there after one cosine-weighted bounce off a proxy surface. Godot still handles the sun.
* Four half-float planes stack 44 depth slices each. The [material code](light.gdshaderinc) interpolates eight neighbouring probes at a 12 cm normal offset. It discounts invalid samples, estimates angular response from the first moments and adds irradiance in the surface shaders. There is no full-screen lighting adjustment. This intact-room run uses one field throughout. The only field readback is an end check against the single-precision compute buffer.
* [Seven receivers](receiver.gd) share the field. Paper, cork and oak tint the return by albedo. The two liquids add it to incident light before absorption. The two glass surfaces take a small tinted contribution. The reflected pair shares the same shader instances. Two fixed vessel approximations soften the **added** light on the oak. The previous contact patches and room reflection stay in place.
* The pilot compared gains at fixed exposure. We chose 3.4 for sky and 5 for bounce to improve label readability. These are artistic weights. Absolute brightness, colour and the amount of pre-existing ambient light counted twice need an independent reference. This test cannot establish physical accuracy, multi-bounce transport, occlusion by hands, moving glass or refresh after damage.

## Results · 2027-01-01

Windows Intel N100 mini PC, Intel UHD Graphics, native Godot 4.7.2 Forward+ Vulkan, 640 × 360 window, 1280 × 720 game viewport, 640 × 360 HDR reflection. Western 9079 with 7,025 members, noon sun, exposure 0.9 and multiplier 2.8. No browser rendering. These are local diagnostics only. Gaming performance remains untested.

The [reviewer](review.py) checks the fixture and the actual shader bindings in 22 static conditions and two moving passes. The first full attempt used a 22-frame spacing. The label drift of 3.891 exceeded the 3.257 bounce signal, so that comparison was rejected. The repeat spaces captures 24 frames apart to match the observed subpixel pattern. The material gains and pass criteria stayed fixed.

| Region | Before | Both | Sky added | Bounce added | Blocked | Control drift |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Label | 30.745 | 55.204 | 20.751 | 3.087 | 0.010 | 0.202 |
| Oak | 28.470 | 30.993 | 2.233 | 0.282 | 0.009 | 0.006 |
| Whiskey | 38.918 | 40.642 | 1.434 | 0.288 | 0.006 | 0.010 |
| Around bases | 19.542 | 22.284 | 2.430 | 0.304 | 0.723 | 0.017 |

These are means on a 0–255 display scale from lossless captures, with RGB weights 0.2126, 0.7152 and 0.0722. Sky and bounce each compare the final treatment with that term removed. Blocked is the unoccluded result minus the treatment. Drift is the larger mean absolute difference of the zero and reset controls against Counter 01. These differences need not add linearly after shading and tone mapping. The label and bases are in Old Rye. The oak and whiskey are in Window. Regions include neighbouring pixels at edges.

| View | Control GPU ms | Both GPU ms | Visible draws | Mirror draws |
| --- | ---: | ---: | ---: | ---: |
| Window | 272.92 | 275.60 | 302 | 5 |
| Old Rye | 293.07 | 294.74 | 556 | 5 |
| Serving side | 306.80 | 309.80 | 481 | 5 |
| Rail | 339.46 | 341.17 | 652 | 6 |
| Close-up | 302.51 | 305.19 | 188 | 5 |
| Finish | 260.34 | 263.65 | 132 | 5 |

These are median main viewport GPU measurements from ten samples per condition in one run. The two passes keep the same visible and reflection draw counts in each view. The moving passes cover 33 poses each. Median, nearest-rank p95 and worst viewport GPU times were 309.78, 319.69, 319.69 ms for the control and 312.36, 323.98, 323.98 ms for the treatment. The arc includes periodic image readback. Render timings can lag a pose. Both passes retain the field, so the paired difference does not include its startup or isolate all overhead.

Field readiness took 14.20 seconds of elapsed time including setup and waiting for rendered frames. The grid and buffers contain 12,904,320 bytes plus a 732,160-byte texture. These are payload sizes only. Of 22,880 probes, 19,177 were valid. The largest absolute error over 274,560 recovered values was 0.000246, comparing RGB, validity, visibility and recombined moments with the compute buffer.

The largest visible difference is on the paper. The pour and oak change less. Most of the extra light comes from the unreflected sky and ground term. The contact correction only subtracts a small part of the added light. No comparison with Unreal or a calibrated reference was made.

One intermediate launch stopped during Vulkan startup without captures. The completed run had no capture errors. After completion Godot reported seven texture RIDs, 223 ObjectDB instances and 13 resources still in use, matching the earlier counter run. Shutdown cleanup remains unresolved.
