# Occidental runtime and benchmark

## Which code owns what today?

| Component | Job |
| --- | --- |
| Rust scene importer and [live exporter](../src/render/live.rs) | Build the saloon and export SCL1 geometry, materials and lamps. The native reference path uses the same importer with different options. |
| [Browser simulation](../web/sim.js) and [building model](../web/building.js) | Own the 60 Hz step, shot queries, board damage, support failures, debris and sleep. Whole-building mode derives 208 assemblies from the export. |
| [WebGL 2 renderer](../web/draw.js) | Draw the playable scene, including changed geometry, shadows and indirect light. |
| Native CPU and Vulkan renderers | Generate still references. They do not consume live damage or simulate gameplay. |

The Rust storage trial is separate. Its bytes per row do not predict browser RAM, a furnished building's total memory or a town's frame time.

## Proposed migration

1. Make the exporter assign durable IDs from building and authored member identities. Today's insertion indices only survive within one revision. Test source reordering before storing damage.
2. Capture a deterministic input replay in the browser. Record hit IDs, holes, support changes, positions and sleep ticks for intact wood, a second hit, support loss, collapse, reset and replay.
3. Move board queries, damage and the support graph into one fixed-step Rust crate. Port the falling-body step with tolerances for contact and timing. Compare both implementations against the replay before replacing JavaScript. Keep the coarse collapse model labelled as such.
4. Run that same crate natively and via WebAssembly. Send changed transforms, cut geometry and invalidated shadow and lighting regions to the renderer. Keep input and presentation in the host. Remove duplicate JavaScript decisions only after parity.
5. Build a real-time wgpu raster path over those same changes. Check lighting, collision, openings and frame times together on the same hardware. Keep the browser as a review client. Do not infer native performance from a browser score or an offline picture.

## Run the current browser benchmark

Build with `python tools/play.py`, then run `node tools/test_play.cjs`. With Chrome and Playwright available, run `node tools/bench_milestone.cjs`. Alternatively append `?bench=milestone#building` to the built HTML URL, leave the tab visible, and save the results locally. No results are uploaded. Use the same browser, adapter and presentation mode when comparing runs.

Three trials use the Performance preset at a fixed 1280 × 720 with adaptive scaling off. All scenarios run the whole-building model.

1. Advance the six-second entry walk, warm the renderer and measure the stationary interior for four seconds.
2. Fire six times through the game input path, about 0.6 simulation seconds apart. Verify three distinct boards are pierced and detached. Include the immediate impact and aftermath.
3. Reset, warm the exterior view and release the entrance supports with Cut corner. Require 17 wall sections among 50 fallen assemblies and wait for the support queue and motion to stop. This is a controlled stress test. The six shots do not trigger this collapse.

The output in `out/milestone.json` stores each frame as [interval in ms, WebGL draw submissions]. FPS is frame count divided by elapsed seconds. Use nearest-rank p95, maximum interval, mean and peak draws, and peak observed JS heap. Frame intervals include browser scheduling. They are not GPU timings. JS heap estimates exclude GPU memory and much of the browser.

On Windows run `node tools/bench_milestone.cjs --memory` separately for peak private committed bytes across the isolated Chrome process group. This includes browser overhead and the GPU process. It does not measure resident RAM or VRAM. Sampling can miss brief peaks. Keep raw output local in `out/milestone-memory.json`. Compare timing from the uninstrumented pass.

## Verify localized damage

Run `node tools/check_board_shadows.cjs` against the packed game with Playwright and Chrome. This separate correctness test reads back the sun and lamp depth maps at the same simulation tick as a full redraw. It compares every layer of the GPU occupancy texture with a CPU rebuild. Readback stalls make this test unsuitable for timing.

One board on a stable frame can update a bounded region. A through-hole changes the shadow geometry while leaving the coarse 15 cm lighting cells intact. Removing the board restores the fixed layer and overlapping members inside its bounds. Both events refresh indirect lighting. Multiple edits between frames, overload, support failure, collapse and reset use the full update path. The solver still recomputes load and checks for overload on every removal.
