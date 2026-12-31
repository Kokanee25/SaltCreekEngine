# Occidental decision checklist

Salt Creek stays in Godot. The experiment has to earn the next test. Finish one change on the active branch, verify it and publish the numbers before starting another. No new art or still renders during this comparison.

## Phase 1 status

| Evidence | Status |
| --- | --- |
| JavaScript walk, board shots, damage lighting, collapse | Browser prototype only |
| CPU and Vulkan studies | Offline still images only |
| Native Rust simulation | Headless subset of the browser model |
| Performance evidence | Local Intel UHD and CPU measurements only |
| Shadow PC and gaming desktop | Unmeasured |
| Native playable Occidental | Outstanding |

## Before a native window

1. Keep browser timing reproducible at 720p and 1080p. Include the view through the door, east wall, six shots and a separate corner release. Reject wrong outcomes. Keep the game checks on pull requests and main.
2. Repeat on Shadow with default pacing and the frame-limit flags disabled. Verify the graphics adapter and publish the reviewed results separately. Keep software-renderer runs for correctness only.
3. Get the [member and replay export](OCCIDENTAL-EXPORT.md). Check identity after reordering and edits, then import the real member graph. Keep the current demonstration replay as a regression test.
4. Finish the 60 Hz Rust simulation through task 8. Verify pass-through, fracture, attachment loss, poses, contact and sleep timing. Resolve the current 14-tick settling difference and compare equivalent shots against the source build.
5. **Immediately after task 8**, repeat the [headless scale test](SCALE.md) at 1, 5, 20 and 50 copies with the authoritative member graph. Publish record and graph storage, peak process RAM and mean, p95 and worst step time for intact, shot and collapse. Inspect both one active building and every building active. Investigate if the 50-copy simulation exceeds a few hundred MiB. Target at most 1 ms for intact and shot ticks and 4 ms for collapse. A wrong outcome invalidates a timing.

## After the simulation comparison

6. Task 9 opens a plain native wgpu window with sunlight and ambient light. Task 10 walks through the entrance and shoots the wall using the same Rust simulation. Record CPU submission, simulation, frame intervals, draw calls, RAM and VRAM at 1920 × 1080.
7. Compare the same members, cameras, settings and damage outcomes against Godot on the same machine. Proposed limits are 14 ms per frame, 4 ms of render CPU and half the matched Godot RAM per member. Stop for a decision if these fail. A final visual judgment requires representative gaming hardware.

## Separate review items

- Review the dormant system map, branch retirement and workflow triggers separately. Confirm the repository licence with the owner and verify shader attribution before adding licensing claims.
- For Western, prepare design notes on the damage-aware lighting grid, fixed-exposure comparisons, Rust wall records and replay validation. Include measured costs and limits before proposing adoption. Changes to Western require a separate decision.
