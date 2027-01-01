# Occidental daylight lab

[Lab 03 · Materials and light at the bar](SURFACES.md) · [Lab 02 · Camera motion and wall changes](#moving-daylight)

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

## Moving daylight

Run `python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --motion` using the same prerequisites as Lab 01. Add `--quick` for a shorter 768 × 432 diagnostic. The full check follows the diagonal entrance to the bar and turns toward the side wall. Open the resulting self-contained `Occidental.html` locally. Use **Lab 01 vs 02** at the bar and **One board** then **Opening** at the wall. The viewer shows fixed comparisons along the route. It contains game images and stays out of Git.

- The callback reads the render camera and projection every frame. The grid and probes stay in building space. Compare each submitted pose with the transform seen by the render callback. At the bar, compare the moving resolve with detail disabled against an independent Lab 01 rebuild using a fixed lens.
- A 12-tap depth test over 32 cm attenuates the added diffuse term at contacts. The field fades out at the outer grid boundary. This screen-space test can miss occluders behind the camera and can shimmer at silhouettes. It does not calculate cast shadows or separate direct light from the source buffer.
- Force one exterior siding board free, then release the rest of the original wall patch. Recheck after settling to catch additional failures. On each change, intersect surviving stamps with the changed box and repaint them in order. Upload only those rows. This fixture handles removals from a fixed building. Loose debris, newly placed bodies, repairs and moving furniture do not enter the grid.
- For each probe, record a conservative box spanning the origin, first hit or exit, bounce origin and second hit or exit of all 64 paths. A grid walk is monotone on each axis between those endpoints. A changed cell outside this box cannot change the first hit or its bounce. Skip disjoint workgroups, including solid probes whose origin is unchanged. This assumes fixed sampling directions and materials. Changing the sky or sampler needs a full rebuild.
- Read back each resulting field outside the settled timings. Compare every byte with a new full build from the same state using the original 64-ray kernel without path tracking. This can catch stale data, but both paths share the same light model. It cannot validate physical accuracy. The delay counts compositor callbacks to dispatch, excluding GPU completion, Western settling and readback.
- Run `python -m unittest discover -s tools/occidental/daylight` for negative controls and `python tools/occidental/daylight/motion.py OUTPUT_DIRECTORY` to recheck a completed capture.

The member lookup uses Western's persistent IDs. A first attempt kept the object handles. Some became invalid while the room settled, so that run was rejected. Reproduce the lifetime check with `godot --headless --script tools/occidental/daylight/test_patch.gd`. It replaces and reorders two nodes over the same cell, releases the outer piece, checks that the inner material reappears and verifies a second notification does nothing. Only the GPU transfer is substituted.

The viewer uses fixed groups of tiles in the 16 × 9 log-luminance comparison. Positive values indicate a brighter patch with the lab enabled. Negative values indicate a darker patch. The [masks](motion.py) include the surroundings of each named feature. These are changes from Western, with no independent measure of error against real light.

### Motion and damage results

One full local run using Western 9079 in Godot 4.7.2 Forward+ on Windows, Intel N100 and Intel UHD Graphics with Vulkan. No browser. Host window 640 × 360, viewport 1280 × 720, day 1 at noon, exposure 0.9 and multiplier 2.8. These are mini PC diagnostics only. The table uses 10 settled samples per view. The GPU columns cover the whole viewport, excluding the update and readbacks. Draw counts are frame totals. Different draw counts at the bar prevent attributing the timing difference to a single pass.

| View | Mean absolute change in stops | Western GPU ms, median | Lab GPU ms, median | Western / Lab draws |
| --- | ---: | ---: | ---: | ---: |
| Entrance | 0.420 | 534.69 | 544.54 | 4827 / 4827 |
| Bar | 0.423 | 514.88 | 522.60 | 4829 / 4412 |
| Side wall | 0.292 | 390.40 | 398.23 | 2840 / 2840 |
| One board | 0.293 | 390.49 | 397.66 | 2888 / 2888 |
| Open wall | 0.365 | 339.53 | 346.20 | 3245 / 3245 |

All 48 requested camera positions matched. Maximum forward-axis vector error was below 0.000001. With local visibility and boundary fading disabled, the moving lens at the bar differed from the Lab 01 fixed control by 0.000024 stops. With both enabled the mean absolute change from the moving control was 0.033 stops. Median whole-viewport GPU time at that pose changed from 518.70 to 522.60 ms with 4,412 draws in each case. This is a single run.

Against Western, the gallery patch darkened by 0.62 stops while the bar floor and stove base brightened by 0.59 and 0.74. The stair shadow darkened by 0.55. The doorway floor brightened by 0.79 while the left window changed by just +0.003. The strong floor response and dark stair need a reference check before adjusting the gain.

The initial grid took 112.59 ms to stamp. The three storage buffers used 12,904,320 bytes, including 366,080 bytes of probe bounds. This excludes CPU arrays, driver overhead and temporary validation buffers. Each forced release dispatched the first update on the next compositor callback. Values below are main-thread staging and queueing time, excluding the render thread and GPU. Member counts track newly absent stamps, including secondary failures.

| Update | Removed stamps | Uploaded bytes | Row uploads | CPU ms |
| --- | ---: | ---: | ---: | ---: |
| One siding board | 1 | 564 | 141 | 10.46 |
| Wider release | 41 | 75,768 | 6,314 | 20.15 |
| After settling | 68 | 1,408,356 | 6,177 | 25.32 |

The harness selected 41 members in total across the two releases. After the first release, occupied cells fell from 544,755 to 544,709. Only 3,405 of 22,880 probes retraced. The 27-probe sky fraction stayed at 2.72%. After the wider release and settling, 538,896 occupied cells remained and sky visibility reached 14.47%. The final settling update retraced 11,648 probes. The earlier wider release's retrace count was not sampled separately.

All 1,098,240 bytes of probe data matched independent full rebuilds at the bar, after one board and after the wider opening. This tests equivalence in the same model. Forced removals bypass projectiles and the viewport pauses during settling. Continuous debris occlusion, individual GPU costs, flicker and restorative updates still need tests. Thousands of row uploads for the wider patch warrant profiling.

This run and a separate 768 × 432 bar control with no compositor both reported seven leaked texture handles, 219 object instances and 13 resources still in use after shutdown. Neither reported a capture-time error. The counts also occur without the lab, but the underlying cause remains unknown. Both runs warned about two bed slat definitions at startup.
