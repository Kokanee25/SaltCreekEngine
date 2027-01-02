# Lighting 10 · Which board blocked the bounce?

[Lighting 09](ADAPTIVE.md) put the outer siding, a stair tread, a door and seven other solids in the same tracking bit. This experiment gives every solid a separate bit and compares both methods to starting over with 64 paths. The room pictures in the private review are 09 camera references. The new results are GPU replays of the light pass.

## Measurements

Windows Intel N100 with Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan, no browser. Western 9079 was captured in a 640 × 360 window with a 1280 × 720 internal view. The isolated replay window was 720 × 450. All methods used the same 160 × 90 sample grid. The mini PC provides diagnostics only.

| First solved view | 09 resets | 10 resets | 09 paths | 10 paths | Fresh paths |
| --- | ---: | ---: | ---: | ---: | ---: |
| Siding | 7,897 | 4,099 | 594,304 | 412,000 | 825,472 |
| Lining | 8,235 | 5,277 | 616,512 | 474,528 | 823,680 |
| Wider breach | Full reset | Full reset | 828,928 | 828,928 | 828,928 |

After the first break the lining still blocked the direct sun. 10 reused 8,614 of 12,898 points versus 4,816 previously. All 3,798 additional matches were unchanged within the reference tolerance. The remaining 4,099 resets include paths that hit the actual siding but contributed no light. A future test should avoid discarding those histories when the opening remains blocked.

After the second break the direct patch was 62.5% open. The dependency check includes seven other missing members. The reference restores only the newly broken lining. 10 kept 7,274 of 12,870 points versus 4,316 previously. Some paths differed after the earlier release, so the new set is not a strict superset. At 1,564 of 3,916 changed points, 10 still reused history. Exact member identity cannot guarantee that a finite set of paths saw every change.

### Mean absolute error against 512 independent paths

Only the solar bounce is scored, in linear luminance. The reference traces the same receivers a second time with the newly broken pieces restored. Changed points differ by more than 0.000001. Only one point changed in the siding test, too few for a useful subgroup comparison.

| First view | 09 | 10 | Fresh 64 |
| --- | ---: | ---: | ---: |
| Siding | 0.001311 | 0.001258 | 0.001345 |
| Lining | 0.001324 | 0.001280 | 0.001345 |
| Lining, 3,916 changed | 0.001494 | 0.001480 | 0.001559 |
| Breach | 0.001562 | 0.001562 | 0.001562 |
| Breach, 10,861 changed | 0.001622 | 0.001622 | 0.001622 |

All 255,285 sites at 19 checkpoints averaged 0.001155 for 09, 0.001148 for 10 and 0.001161 for fresh 64. During camera motion fresh 64 was slightly more accurate, 0.001300 versus 0.001348 for both history methods.

### GPU costs and decision

A single 96-pose replay with one discarded warm-up per method per segment and rotating dispatch order. Each bracket covers classification where applicable, gather, accumulation and filtering. The timings exclude readback, scene rebuild, image capture, host work and the rest of the frame. First-pose measurements are single observations.

| GPU interval in ms | 09 | 10 | Fresh 64 |
| --- | ---: | ---: | ---: |
| First siding view | 205.94 | 150.31 | 274.00 |
| First lining view | 212.69 | 165.89 | 274.58 |
| First wide breach | 283.58 | 284.58 | 278.22 |
| Median | 110.18 | 113.87 | 284.80 |
| p95 | 205.94 | 155.03 | 300.96 |
| Worst | 295.78 | 296.90 | 302.60 |
| All 96 summed | 10,976.64 | 11,174.40 | 27,321.28 |

**Keep 09 as the default.** The first two releases used 27% and 22% less GPU time in 10. Across the route, 10 used 1.8% more time. Its two tracking buffers plus removal flags grew from 3,686,528 to 25,805,696 bytes. These counts exclude other GPU buffers and process memory. Next compare a compact representation with this exact control. Require an improvement across the route and check the changed points separately.

## Reproduction

Use a verified private [Lighting 09 capture](ADAPTIVE.md#checks-and-reproduction), including its original scene files, dependency masks, CPU traces and comparison. Provide absolute paths to Godot. Create an empty output directory. Keep the data and generated review private.

```sh
godot --windowed --resolution 640x360 --disable-vsync --rendering-driver vulkan --audio-driver Dummy --script DAMAGE_GD -- CAPTURE OUTPUT
python tools/occidental/sun/damage.py CAPTURE OUTPUT ENGINE_EXECUTABLE
python -m unittest discover -s tools/occidental/sun
```

* Set DAMAGE_GD to [damage.gd](damage.gd). It retains only position, validity and normal from each captured point and uses independent histories for the three methods. It restores the original normalized quaternions directly. A round trip through a rotation matrix changed two siding matches in the first trial and failed validation.
* [Member slots](../daylight/field.gd) follow sorted IDs and survive deletions without renumbering. A full reset rebuilds the mapping. Reject duplicates and inventories over 7,168 solids. The GPU stores each word across adjacent sites. As before, new or changed solids, large releases and sun changes start cold.
* [Validation](damage.py) checks matched inputs, history projection, ages, ray budgets and removed bits. It checks the 09 replay against all archived links, filtered RGB within 0.000001 and the five end-of-segment dependency buffers byte for byte. All methods must agree at cold cuts. 09 and 10 must agree throughout the unchanged and fully reset segments.
* Open Damage.html for the three side-by-side comparisons. Blue points reuse history, cream points have no match and orange points lost their match through damage. The experiment leaves the live capture default unchanged. Debris occlusion, immediate shot-to-light latency and real gaming hardware remain open.
