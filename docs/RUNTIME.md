# Occidental runtime and benchmark

## Which code owns what today?

| Component | Job |
| --- | --- |
| Rust scene importer and [live exporter](../src/render/live.rs) | Build the saloon and export SCL1 geometry, materials and lamps. The native reference path uses the same importer with different options. |
| [Browser simulation](../web/sim.js) and [building model](../web/building.js) | Own the 60 Hz step, shot queries, board damage, support failures, debris and sleep. Whole-building mode derives 208 assemblies from the export. |
| [WebGL 2 renderer](../web/draw.js) | Draw the playable scene, including changed geometry, shadows and indirect light. |
| Native CPU and Vulkan renderers | Generate still references. They do not consume live damage or simulate gameplay. |
| [Rust simulation](../simulation/src/lib.rs) | Reads boards, supports and commands exported from the browser. Independently checks the shot sequence and assembly failure ticks without a window. The browser continues to run JavaScript. |
| [Western import](../simulation/src/western/mod.rs) | Reads the private member graph and computes hits, loads, failures and fragment launch states at 60 Hz. See the [full-member benchmark](WESTERN-SCALE.md). |

The Rust storage trial is separate. Its bytes per row do not predict browser RAM, a furnished building's total memory or a town's frame time.

## Portable simulation

Build `cargo test --release --locked -p saltcreek-sim --lib` on a clean checkout to exercise board apertures without downloading the building plan or compiling a graphics backend. The desktop package re-exports the library as `saltcreek_engine::replay`. New hosts should depend directly on `saltcreek-sim`.

The host reads the fixture and passes bytes to `Replay::load`. It converts a trigger press into a world-space ray and advances `House::tick` at `TICKS_PER_SECOND` (60), independent of display refresh. The simulation owns hole, removal and support decisions. The host owns frame pacing, input mapping, graphics, file access, suspend and resume, and memory counters. The [scale harness](../simulation/examples/occidental_scale.rs) is one such host.

Run `python tools/check_sim_dependencies.py` to audit the simulation's dependency names across Cargo target conditions. The check includes test and build dependencies. A new dependency needs review even if only one platform uses it. This check does not compile console targets. Console toolchain, graphics and SDK integration remain untested. Keep restricted SDK integrations outside the public repository.

## Remaining migration work

1. Verify Western source IDs survive authored edits. Reordering the 7,025 records already passes. Browser insertion indices remain revision-specific.
2. Extend the [Western replay](WESTERN-SCALE.md) with voxel damage and post-release contact history. Test holes and support loss after leaving and reloading.
3. The [optional native Jolt host](CONTACTS.md) measures fragment motion and contact across all four sizes. Reconcile poses and sleep with Western and repeat before native window work.
4. Run that same crate natively and via WebAssembly. Send changed transforms, cut geometry and invalidated shadow and lighting regions to the renderer. Keep input and presentation in the host. Remove duplicate JavaScript decisions only after parity.
5. After the full scale test, use a compute path tracer for the first native scene. Apply the same changes to ray visibility, collision and light. Follow the [comparison sequence](NEXT.md#native-window-and-path-tracing). Keep the browser as a review client. Do not infer native performance from a browser score or an offline picture.

## Run the current browser benchmark

Build with `python tools/play.py`, then run `node tools/test_play.cjs`. With Chrome and Playwright available, run `node tools/bench_milestone.cjs`. Alternatively append `?bench=milestone#building` to the built HTML URL, leave the tab visible, and save the results locally. No results are uploaded. Use the same browser, adapter and presentation mode when comparing runs.

Three trials use the Performance preset with adaptive scaling off. Default drawing buffer is 1280 × 720. Use `?bench=milestone&size=1080#building` or `--1080` for 1920 × 1080. Use `--uncapped` with the Node driver to request disabled GPU vsync and frame-rate limiting. The browser and compositor can still impose their own pacing. The benchmark observes the median idle callback interval before shader compilation. This cannot establish the physical refresh rate.

1. **Doorway to bar.** Advance 250 steps. From (11.27, 2.57, 0.49) look toward the bar at (2.50, 2.22, 5.25). The scene includes the rear mirror and bar. Measure four seconds after warmup.
2. **East wall.** Reset and advance 360 steps. Look from (10.60, 2.57, 4.93) toward (12.80, 2.20, 7.00). This is the original close wall test, with the bar behind the camera. Measure four seconds after warmup.
3. **Boards.** Stay at the east wall. Fire six times about 0.6 simulation seconds apart. Require the correct pair of hits on each of 3400, 3399 and 3398, three holes and three removals, with no assembly failure.
4. **Corner collapse.** Reset to the exterior overview at (22, 8, −18) looking toward (7.5, 4.65, 3.8). Release the entrance supports with Cut corner. Require 17 wall sections among 50 fallen assemblies and wait for the support queue and motion to stop. The six shots do not trigger this collapse.

The output in `out/milestone.json` stores each frame as [interval ms, WebGL submissions, simulation ms, submission CPU ms, command ms]. The simulation column includes the fixed-step loop and synchronous fire or release work. Command time is already included. Draw time surrounds the renderer call, including driver stalls. Neither is GPU time. FPS uses total frames divided by elapsed seconds. Use nearest-rank p95 and maximum interval. Software adapters get timing diagnostics with FPS withheld. The JavaScript heap estimate excludes GPU memory and much of the browser.

The driver adds `-1080` or `-uncapped` suffixes when appropriate. Keep raw reports and browser details local. Publish only reviewed aggregate measurements. See [results](BENCHMARKS.md).

On Windows run `node tools/bench_milestone.cjs --memory` separately for peak private committed bytes across the isolated Chrome process group. This includes browser overhead and the GPU process. It does not measure resident RAM or VRAM. Sampling can miss brief peaks. Keep raw output local in `out/milestone-memory.json`. Compare timing from the uninstrumented pass.

## Verify localized damage

Run `node tools/check_board_shadows.cjs` against the packed game with Playwright and Chrome. This separate correctness test reads back the sun and lamp depth maps at the same simulation tick as a full redraw. It compares every layer of the GPU occupancy texture with a CPU rebuild. Readback stalls make this test unsuitable for timing.

One board on a stable frame can update a bounded region. A through-hole changes the shadow geometry while leaving the coarse 15 cm lighting cells intact. Removing the board restores the fixed layer and overlapping members inside its bounds. Both events refresh indirect lighting. Multiple edits between frames, overload, support failure, collapse and reset use the full update path. The solver still recomputes load and checks for overload on every removal.
