# Occidental decision checklist

Salt Creek stays in Godot. Use one active branch, verify each change and merge or close it before starting another. Publish the machine, test conditions, outcomes and costs with each significant change. No decorating. Hold new rendering work until the full simulation test below is published.

## Phase 1 status

| Evidence | Status |
| --- | --- |
| JavaScript walk, board shots, damage lighting, collapse | Browser prototype only |
| CPU and Vulkan studies | Offline still images only |
| Native Rust simulation | Headless subset of the browser model |
| Performance evidence | [Local Intel UHD trials](BENCHMARKS.md) and [CPU measurements](SCALE.md) only |
| Shadow PC and gaming desktop | Unmeasured |
| Native playable Occidental | Outstanding |

## Before rendering

1. Keep browser timing reproducible at 720p and 1080p. Include the view through the door, east wall, six shots and a separate corner release. Reject wrong outcomes. Keep the game checks on pull requests and main.
2. When Shadow is available, repeat with default pacing and the frame-limit flags disabled. Verify the graphics adapter and publish the reviewed results separately. Keep software-renderer runs for correctness only. This action can wait while simulation work proceeds.
3. Get the [member and replay export](OCCIDENTAL-EXPORT.md). Check identity after reordering and edits, then import the real member graph. Keep the current demonstration replay as a regression test.
4. Finish the 60 Hz Rust simulation through task 8. Verify pass-through, fracture, attachment loss, poses, contact and sleep timing. Resolve the current 14-tick settling difference and compare equivalent shots against the source build.
5. **Immediately after task 8**, repeat the [headless scale test](SCALE.md) at 1, 5, 20 and 50 copies with the authoritative member graph. Publish record and graph storage, peak process RAM and mean, p95 and worst step time for intact, shot and collapse. Inspect both one active building and every building active. Investigate if the 50-copy simulation exceeds a few hundred MiB. Target at most 1 ms for intact and shot ticks and 4 ms for collapse. A wrong outcome invalidates a timing.

The preliminary 1,569-board graph has 208 groups. Its low memory cost cannot clear this test. Reconcile the full export against the 7,025 members reported for Western build 9079, allowing documented differences for a newer source revision. In addition to the six-shot replay, time the tick that ejects a board separately. Verify a wall actually loses its supports and falls. The controlled corner release and the six shots are distinct experiments.

## Native window and path tracing

**Task 9** opens a native window with a compute path tracer from the first visible scene. Begin with a configurable internal resolution, one camera path per pixel per frame, direct lighting and one indirect bounce. Use the [existing traversal](../src/render/trace.wgsl) as a starting point. Check compute, storage and texture limits at startup. Keep the software BVH path for supported compute adapters. Hardware ray queries are an optional future backend after capability and hit-parity tests.

**Task 10** walks through the entrance and shoots a board using the same 60 Hz Rust simulation. The tracer must consume the live member transforms and cut geometry. Update or refit the acceleration structure after damage. Test the same rays against the simulation and the traced scene before and after a hole, removal and collapse. A board vanishing while an old shadow or reflection persists is a failure.

Keep the raw one-sample baseline available. Add one stage at a time after the interactive test.

1. **Temporal reuse.** Reproject with camera and object motion. Check depth, normals, member identity and geometry revision. Reject disocclusions and reset history on cuts. Invalidate lighting on unchanged surfaces affected by removed occluders. Begin with a full history reset on damage as a correctness control.
2. **Direct lighting.** Resample candidate lights over time and nearby pixels. Test fresh visibility after damage. See [Bitterli et al. 2020](https://research.nvidia.com/labs/rtr/publication/bitterli2020spatiotemporal/).
3. **Indirect lighting.** Reconnect and revalidate reused indirect samples separately. Check for leaks through intact walls and stale light after collapse. See [Ouyang et al. 2021](https://research.nvidia.com/publication/2021-06_restir-gi-path-resampling-real-time-path-tracing).
4. **Denoising.** Estimate variance, then test edge-aware filtering and adaptive history lengths. Track ghosting at fresh holes, thin boards and moving edges. See [Schied et al. 2017](https://research.nvidia.com/labs/rtr/publication/schied2017spatiotemporal/) and [Schied et al. 2018](https://doi.org/10.1145/3233301).
5. **Reconstruction.** Compare lower-resolution tracing plus temporal upscaling against the same camera at native resolution. Include the reconstruction cost and record both pixel sizes.

Implement from published ideas and cite the source beside each implementation. Verify licence compatibility and provide attribution before integrating third-party code or an upscaler.

### Evidence at every stage

- Pair the live frame with the offline path tracer at the same simulation tick, geometry, camera, field of view, materials, lights, exposure and output resolution. The current offline plan and browser model differ. First make the reference consume the same frozen scene. Mark mismatched pairs incomparable. Record the reference sample count and residual noise.
- Include the doorway, intact wall, six shots and separate collapse. Compare motion as well as still frames. Report first frame after damage, time to settle and fixed-exposure error. Use identical input replays for three trials with and without each stage.
- Report machine, GPU, driver, backend, internal and output dimensions, sample count, frame time (mean, p95, worst), simulation, CPU submission, BVH update, GPU pass timings where supported, draws, dispatches, process RAM and VRAM. Flag missing measurements. A software adapter can check correctness. Reserve the performance verdict for representative gaming hardware.
- Compare the same members, cameras, settings and damage outcomes against Godot on the same machine. Proposed limits are 14 ms per frame, 4 ms of render CPU and half the matched Godot RAM per member. Stop for Sean's decision if these fail.

## Separate review items

- Keep the [Western system inventory](SYSTEMS.md) separate from the capabilities demonstrated here. Confirm the repository licence with the owner and verify shader attribution before adding licensing claims.
- For Western, prepare design notes on the damage-aware lighting grid, fixed-exposure comparisons, Rust wall records and replay validation. Include measured costs and limits before proposing adoption. Changes to Western require a separate decision.
