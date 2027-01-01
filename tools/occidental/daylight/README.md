# Occidental daylight lab

The first question is whether changing the geometry changes the light received by the room. This is an opt-in Godot Forward+ experiment in the furnished Occidental from [Western 9079](https://github.com/Kokanee25/Western/releases/tag/build-9079). It runs inside the existing [capture harness](../capture.gd). It leaves Western's source, saves, native plugin and the [earlier spotlight study](../README.md) alone.

## Run locally

Use the matching Godot 4.7.2 editor, the exported game with its embedded pack and the native library next to the editor as in the [original setup](../README.md). Use Python 3.10+ with NumPy and Pillow. Pass an unused local directory. The runner isolates the profile. The default lighting workflow still runs the original spotlight trial.

```sh
python tools/occidental/run.py /path/to/godot /path/to/SaltCreek.x86_64 out/daylight --daylight
python tools/occidental/daylight/review.py out/daylight
```

On Windows pass the console editor executable and SaltCreek.exe. The second command repeats only validation and layout. Add `--quick` to the first command for a diagnostic 768 × 432 bar view without the wall or dense pass. Use the complete run for comparison. Keep images, recordings and raw reports out of Git.

Open **Occidental.html** for an offline comparison with a draggable divider and full-frame buttons. JPEGs are for viewing. All measurements use the lossless captures. The browser does no rendering of the scene.

Run `python -m unittest discover -s tools/occidental/daylight` to test the reporting logic. These tests use synthetic input. Only a successful Godot run exercises both GPU passes.

## Reference targets

Use the [Historic Occidental Hotel's saloon photographs](https://www.occidentalwyoming.com/saloon) to inspect how bright glass, dark wood and illuminated bottles read together. The hotel dates its replacement barroom to 1908. Its furnishings are unsuitable as evidence for the game's 1882 setting. The [Library of Congress photograph of the White Wolf Saloon](https://www.loc.gov/item/2015634058/) offers another crowded interior for checking whether deep shadow still holds detail. Neither photo shares the game's camera or exposure. Keep them out of the numerical comparisons.

## Lighting model

1. [field.gd](field.gd) stamps a 13 × 10 × 22 m building-local grid at 10 cm pitch from the live members. Broken members and glass are skipped. The grid stores one material code per occupied cell. Axis-aligned bounds overestimate rotated members. Fine slats and narrow holes can disappear.
2. [trace.glsl](trace.glsl) traces 64 sphere directions per probe against that grid. A miss sees an analytic ground and sky. A hit sends one cosine-weighted ray from the voxel face. Its sky return is multiplied by a diffuse material proxy. A probe stores direct sky, one-bounce colour, a luminance-weighted incoming direction and sky visibility. The dense control integrates eight batches, 512 paths in all per valid probe. No direct sun or lamp is added.
3. [resolve.glsl](resolve.glsl) reconstructs opaque positions and normals in building space and interpolates up to eight probes, rejecting solid cells and reducing contributions from behind the surface. It uses their direction and colour to modulate existing linear HDR lighting before tone mapping. The gain curve is heuristic. Western's original direct and indirect lighting are already present, so this can also alter directly lit surfaces. It cannot independently estimate material reflectance, replace RoomLight, or guarantee energy conservation.
4. The probe buffer is cached for the locked view. Each test scene gets a new snapshot. The breach uses the harness's existing collective wall removal and waits for settling. It exercises an actual structural opening. It does not measure per-shot latency, moving rubble occlusion or a live incremental rebuild. The sky model ignores exterior buildings and weather. This pass is for daylight only.

The [Godot CompositorEffect API](https://docs.godotengine.org/en/stable/classes/class_compositoreffect.html) supplies the opaque pass and normal buffer. The [compositor guide](https://docs.godotengine.org/en/stable/tutorials/rendering/compositor.html) describes the render thread and compute dispatch. The shaders use the local capture's perspective camera, vertical field of view, single view and reverse depth. A gameplay integration must update the camera constants when the camera moves and refresh the grid when members change.

## What the controls mean

- **A** captures Western at noon. **B** adds the 64-path pass. **Dense** increases the sampling budget. **Reset** removes the compositor, leaving the structure unchanged. The wall and breach use the same camera. The reset after the breach keeps the opening.
- The viewer reports mean absolute log luminance differences in stops across 144 equal tiles. Decode sRGB, average linear luminance in each tile, floor at 0.001 and take log base two. The JSON also reports signed bias and the spatial error left after subtracting bias. Change shows the size of the effect. Reset drift estimates variability. Sampling error compares the two versions of the same estimator. None of these scores measures realism.
- The patch measurement uses a fixed block of probes just inside the side wall. Validation rejects a missing pass, mismatched camera, an inactive field, a wall that retained its original occupancy or a breach that failed to increase sky visibility. The broken count is the number initially selected by the harness.
- Viewport GPU timer samples cover the whole view after settling. The warm-up includes shader compilation, the probe rebuild and several whole frames. Readback for validation runs after timing. Neither figure isolates shader execution cost. The buffer count covers the two storage buffers only.
- Independent photographic, matched path-traced and Unreal references are outstanding. The outside scene, missing furniture occluders, block size, surface bias, material assumptions, spatial filtering and display response all matter. Check the bar shadows and the bright window surrounds before judging the result.

## First full local run

Western 9079, Godot 4.7.2 Forward+ on Windows, Intel N100 with Intel UHD Graphics, Vulkan, no browser. Host window 640 × 360, captured viewport 1280 × 720. Day 1 at noon. Tonemap exposure 0.9 and camera multiplier 2.8. The mini PC is a diagnostic machine only. The timing columns are median whole-viewport GPU milliseconds across ten settled samples for each condition.

| View | Change (stops) | Signed bias | Reset drift | 64 vs 512 | Western ms | Lab 64 ms | Reset ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bar | 0.438 | +0.121 | 0.009 | 0.112 | 514.85 | 519.13 | 514.77 |
| Side wall | 0.298 | −0.037 | 0.005 | 0.106 | 391.25 | 394.62 | 391.27 |
| After opening | 0.384 | +0.196 | 0.007 | 0.083 | 341.24 | 345.02 | 340.98 |

The bar floor brightened while the gallery kept deeper shade. The bar's spatial difference after removing bias was 0.438 stops. The light changed more than the reset drift. The bright window surrounds, stylised wood grain and very dark stair stringer still need review. This does not establish a visual improvement over Western. Frame draw totals were identical between A and B at 4,414, 2,842 and 3,132 respectively. The dense bar capture reported 4,831 draws, so treat its difference as an end-to-end comparison.

The wall release selected 41 members. Occupancy fell from 544,755 to 538,896 cells after settling. Direct sky visibility averaged over the same 27 probes rose from 2.72% to 14.47% with 64 rays and from 2.28% to 13.87% with 512. These are fractions of directions reaching the sky proxy, not percentages of room brightness. The two storage buffers total 12,538,240 bytes. CPU grid construction and staging took 127.0 ms, 126.9 ms and 214.9 ms for the three B snapshots. Rebuilding the whole grid synchronously on a shot would be too slow on this machine.

An early run triggered Western hearing and audio queries outside a physics tick. The accepted run requested the break inside a physics tick and had no capture-time errors. Western warned about two bed slat definitions at startup. After capture completed, shutdown reported seven leaked texture handles, 219 object instances and 13 resources still in use. Their origin has not been isolated. Do a matching unmodified shutdown control before drawing any memory conclusion. The detailed reports and captures remain local.
