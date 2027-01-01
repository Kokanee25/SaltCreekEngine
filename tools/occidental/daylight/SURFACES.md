# Lab 03 · The bar at noon

Run `python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --surfaces` with the [Lab 01 prerequisites](README.md#run-locally). For a short 768 × 432 diagnostic, add `--quick`. The local export and Godot 4.7.2 Forward+ are required. Keep the results private. The script uses a temporary save profile and changes materials in memory only.

Open `Occidental.html` from that directory and drag the divider. Choose **Post**, **Stove**, **Back bar** or **Chairs** to magnify both sides. The zoom enlarges the original image. Use **Materials only** and **Light only** to judge which changes help. Use **Reset** to inspect residual differences at the end. Rebuild the viewer with `python tools/occidental/daylight/surfaces.py OUTPUT_DIRECTORY`. JPEGs serve the viewer. The measurements use the lossless PNGs.

## Controls

The [fixture](../capture.gd) pauses the same room at noon, disables automatic exposure and keeps the Lab 02 compositor active. The camera, lens, world, 64 rays per probe and exposure stay fixed. The test records Lab 02, materials alone, both treatments, lights alone and a reset. The original light and material properties are restored between captures. The same materials can be shared by multiple batches in the isolated export.

The [comparison](surfaces.py) checks capture order, exposure, camera, active probe generation, settings, timing samples, missing treatments and reset drift. A mean absolute difference of over 0.05 stops on reset rejects the run. Each treatment must change the image more than the reset and by more than 0.01 stops. These thresholds check for a detectable change. They say nothing about whether the result looks better.

Compare 16 × 9 tiles after converting display RGB to linear light. Report mean absolute change, signed bias and mean absolute change after subtracting bias, in stops. The local contrast measurement is the mean absolute difference between horizontally adjacent log-luminance pixels in the same rectangle. It includes edges and shading. Lower contrast on the vertical post is useful only if its texture remains legible. The fixed boxes include background pixels. This is a one-view study, with no conclusion about moving reflections or off-screen light.

## What changed

- [Material controls](surfaces.gd) soften the scan contrast on structural timber and reduce normal strength. Furniture, finished wood and traffic-worn floors use different values. The original wear and geometry remain in place on the structural shader.
- A separate [oak shader](oak.gdshader) handles whole single-material prop batches. It samples the oak colour and roughness textures already loaded by the game. It compares the grain with a coarse mip of the same scan and applies a stain plus a thin clear coat. It projects along dominant axes in batch space. That can put grain across a rail, repeat across pieces or show a seam at a bevel. The technique needs a per-piece grain axis before wider use. These batches include more than the foreground chairs.
- The box stove retains its original maps. Changes to tint, metal response, roughness and normal scale aim to keep the dark body legible without making the pipe look polished.
- The light treatment retunes the existing light sources at the openings, reduces some ambient fill, adjusts screen-space occlusion and indirect lighting and enables screen-space reflections. The sun, exposure and probe field stay fixed. The light sources at the windows are an approximation. There is no independent measurement of direct versus bounced light here.

## Rejected passes

All passes used Western 9079 in Godot 4.7.2 Forward+ on Windows, Intel N100 and Intel UHD Graphics, Vulkan, no browser. Host window 640 × 360, viewport 1280 × 720. Day 1, noon, tonemap exposure 0.9, camera multiplier 2.8. This machine is used for diagnostics only.

The first version added four shadowed spotlights over the window lights. The pipe picked up bright blue highlights and the foreground chair backs looked bleached. The wood changes reached the structural post, but the chairs used a separate prop shader. That version added 804 frame draws against its baseline.

The second version reused the existing lights and applied oak to the prop batches. It added 60 frame draws against its baseline. The pipe lost the strong blue highlights. The chair looked too smooth and its patch was 1.59 stops brighter than Lab 02. The third version uses a darker stain, more grain variation, a less matte stove finish and less fill from the windows. The viewer includes only the final test.

## Final run

Same machine and settings as the rejected passes. Each GPU entry is the median of ten settled whole-viewport measurements. Draw counts cover a single frame. All three stop columns compare with the fresh Lab 02 baseline.

| Condition | Mean absolute change | Bias | Spatial change | GPU ms | Draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lab 02 | 0 | 0 | 0 | 520.99 | 4414 |
| Materials | 0.440 | −0.438 | 0.294 | 530.33 | 4412 |
| Both | 0.428 | −0.112 | 0.414 | 540.01 | 4360 |
| Lighting | 0.405 | +0.335 | 0.377 | 531.36 | 4779 |
| Reset | 0.006 | +0.006 | 0.005 | 522.46 | 4831 |

The baseline differed from the earlier Lab 02 bar capture by 0.009 stops. The combined treatment used six structural timber materials, five furniture materials, four wood batches, one stove material and seven existing opening lights. The post patch's horizontal contrast fell from 0.398 to 0.210 stops per pixel, about 47%. Lighting alone left it at 0.385. The chair patch was 0.39 stops darker, the stove patch 0.98 darker and the floor patch 0.14 brighter. These readings do not score realism.

I would retain the combined view for review. The post has less prominent striping, the chairs lose the pale outline and the stove reads as darker iron. The grain looks coarse on the chair and crosses the turned pedestal. The rear shelves and bottles still look flat. Check the hard-edged wall lighting and furniture in motion before deciding on any Western work. No matched independent path trace, Unreal view or gaming GPU result is available.

The combined viewport took 19.02 ms longer than baseline on this diagnostic machine. Frame draw totals varied even on reset, so a single run cannot establish an optimization or isolate the cost of reflections. Godot reported no capture-time errors. At shutdown it reported seven texture handles, 219 object instances and 13 resources still in use, the same counts as the [no-compositor control](README.md#motion-and-damage-results). The cause remains unresolved.
