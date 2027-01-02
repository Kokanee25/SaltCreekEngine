# SaltCreekEngine active development checklist

[20-phase engine roadmap](ROADMAP.md) · [Native runtime](#native-runtime-foundations) · [Session handoff](#session-handoff)

**Next action · [Lighting 11 decision](../tools/occidental/gate/README.md).** Review the [diagnostic findings](../tools/occidental/audit/README.md). The RunPod request stopped before rental. Wait for the Shadow report and blind votes. Use Western 9283 with RoomLight and the game light pass as the baseline. Hold compression, debris lighting, reference comparisons and all other development until Sean decides. Keep 09 as the candidate and 10 as replay only.

**Western hold · Verify uncapped collapse.** The native solver has merged. [#2326](https://github.com/Kokanee25/Western/issues/2326) remains to be verified. At [5dbe85a](https://github.com/Kokanee25/Western/commit/5dbe85af143d13b327aa33111399ef4730c94497), both the [queued](https://github.com/Kokanee25/Western/blob/5dbe85af143d13b327aa33111399ef4730c94497/src/structures/settle_queue.gd#L232) and [immediate](https://github.com/Kokanee25/Western/blob/5dbe85af143d13b327aa33111399ef4730c94497/src/structures/structure.gd#L2961) paths still stop at 64 rounds. Original Step 5 is on hold until Sean confirms both changes. Wait for that confirmation before exporting or replaying the three buildings.

**Parked native milestone · Match all 12 structural cases.** The [archived comparison](COLLAPSE.csv) matched 9 of 12 failure sets and 7 of 12 sequences including timing. The fixes in [#36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) still need the full comparison. Salt Creek stays in Godot.

[1 · Collapse](#collapse-comes-first) → [2 · Scale](#scale-test) → [3 · One balcony](#balcony-sag-and-progressive-failure) → [4 · Playable Occidental](#native-window-and-path-tracing) → [5 · Lighting](#lighting-checklist) → [6 · Decision](#engine-decision)

[Earlier tests](#timber-and-damage-work) · [Archived results](#current-evidence)

Work down the list in order on one active branch. Check a box only with a linked result and tested revision. A failed test stays open with its first disagreement and next action. The [game inventory](SYSTEMS.md) stays separate from this plan. Pause unrelated experiments, art and dressing.

## Godot lighting lab

Work in SaltCreekEngine against the existing Godot export. Keep Western unchanged. A successful lab result needs a reproducible comparison, a cost measurement, documented failure cases and a review before anyone considers game integration. Preserve [the previous lighting study](../tools/occidental/README.md) as its own control.

- [x] **01 · Baseline.** Capture the furnished Occidental at noon with fixed camera and exposure. [Local results](../tools/occidental/daylight/README.md#first-full-local-run) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) show 0.438 stops of bar change against 0.009 reset drift and a rise from 2.28% to 13.87% sky visibility near the opened wall in the dense control. Independent photographic and matched offline reference checks remain open.
- [x] **02a · Moving camera.** [Lab 02 measurements](../tools/occidental/daylight/README.md#moving-daylight) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) cover 48 poses from doorway to bar to wall with one building-space field. The moving lens and static bar control differed by 0.000024 stops with detail off.
- [ ] **02b · Daylight calibration.** Compare the window edges, floor, stove base and gallery at matched exposure. Quantify the separate contributions from the sun and bounced sky. Check moving silhouettes for shimmer.
- [x] **Lab 03 · Fixed bar study.** [Five matched views](../tools/occidental/daylight/SURFACES.md) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) isolate materials and lighting changes. Post grain contrast fell from 0.398 to 0.210 stops per pixel. The stove and chair finishes need visual review before wider use. This study leaves the separate indirect light task open.
- [x] **03a · Separate the receivers.** [Lighting 04](../tools/occidental/irradiance/README.md) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) isolates sky, one diffuse bounce and contact shading over the rebuilt bar. At fixed exposure, the label averaged 30.745 then 55.204 on a 0–255 display scale. Removing bounce reduced the latter by 3.087 against 0.202 control drift.
- [x] **03b · Calibrate incoming diffuse light on oak and paper.** [Lighting 05](../tools/occidental/calibration/README.md#held-out-measurements) tests 312 held-out points against independent paths over the 9079 solids. Bounce MAE fell from 1.582 to 0.443 stops. Sky and bounce combined fell from 1.905 to 0.304. Both methods still use proxy albedos and the same sky.
- [x] **Lighting 06 · Compare one solar bounce.** [Five matched cases and a lining control](../tools/occidental/sun/README.md#results) use the independent Rust paths from [#37](https://github.com/Kokanee25/SaltCreekEngine/pull/37) extended to the sun. At 16:45 intact frame error fell from 0.02845 to 0.02189 stops. The near-wall energy is still over twice the reference. This covers the comparison only.
- [x] **Lighting 07 · Locate the solar bounce.** [Matched surface tests](../tools/occidental/sun/GATHER.md#results) compare the [#38](https://github.com/Kokanee25/SaltCreekEngine/pull/38) probes with a voxel control and oriented board rays. At 16:45 the static frame error fell from 0.02189 to 0.00159 stops. Raw point error fell from 0.006211 to 0.001840. At noon raw error increased. One point per 8 × 8 block leaves the per-pixel and motion work open.
- [x] **Lighting 08 · Temporal reuse and filtering.** [96 frames and 19 reference checks](../tools/occidental/sun/WALK.md) measured 0.001673 moving point error with 16 paths against 0.001718 with 128. Unmatched points regressed by 62%. Isolated static compute was 72.98 versus 387.18 ms on Intel N100 UHD. Each damage cut rebuilds the field and discards history. Live shot latency remains open.
- [x] **Lighting 09 · Adaptive solar sampling.** [96 paired poses and 19 checks](../tools/occidental/sun/ADAPTIVE.md) cut unmatched error 45.5% and error on the 3,916 points changed by the lining break 47.6%. Isolated GPU time rose 47.7% on N100 UHD. Siding alone discarded 7,897 matches. The fixture still pauses to rebuild and omits loose boards from bounce visibility.
- [x] **Lighting 10 · Per-member dependencies.** [Three-way GPU replay](../tools/occidental/sun/DAMAGE.md) reproduced all five 09 dependency maps. Exact slots reduced siding resets from 7,897 to 4,099 and first-view GPU cost by 27%. Error on 3,916 changed lining points fell from 0.001494 to 0.001480. Tracking memory grew sevenfold and total GPU time rose 1.8% on N100 UHD. Replay only.
- [ ] **Lighting 11 · Shadow and blind review.** [Windows test and diagnostic results](../tools/occidental/gate/README.md) on [PR #41](https://github.com/Kokanee25/SaltCreekEngine/pull/41). Compare day and lamps against Western alone, including rebuild, upload, probe refill and matched whole frames. Check 4 ms intact and 8 ms worst during damage. Recommend pausing on a clear miss. Record the independent ballot before Sean's judgment. The N100 cannot decide this.
- [x] **Lighting 11 · Diagnose the frozen implementation.** [Audit and reproducers](../tools/occidental/audit/README.md) against [4f67faf](https://github.com/Kokanee25/SaltCreekEngine/commit/4f67faf133f92cdd78ebe7f556e865961c0ca6a9). Two breaks changed 46 material cells each. Indexing, packing and stamping used 84.8% of the instrumented CPU time. Standalone tests separated reflection atlas leaks from worker audio loads. Seven refill frames had no accepted sky probes. Closed-wall and surface replacement tests reproduced leakage and stale history. No production fixes applied.
- [ ] **03c · Final material response.** Isolate duplicate ambient light in the rendered frame, check the dark side of the label and validate a moving blocker. Test a new room before treating the gains as transferable.
- [ ] **04a · Leak prevention.** Verify a closed partition, a narrow opening and a deep interior corner. Compare intact and removed boards. Measure cross-wall leakage from 50 cm probe interpolation separately from 10 cm occupancy errors. Test visibility-weighted interpolation.
- [ ] **04b · Per-pixel final gather.** Compare local rays and a world-probe fallback against the fitted baseline near thin occluders and grazing edges. Measure error and GPU cost. Evaluate temporal reuse with history rejection before adding multi-bounce feedback or emissives.
- [x] **05 · Isolated GPU timing.** [One-board replay](../tools/occidental/calibration/README.md#one-siding-board) on Intel N100 UHD measured 159.12 ms median GPU trace for 3,405 probes and 674.90 ms for all 22,880 at 64 paths. Gaming hardware and full shot-to-light latency remain open.
- [x] **05a · Forced release.** [Local updates](../tools/occidental/daylight/README.md#motion-and-damage-results) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) matched full rebuilds byte for byte after one siding board and a wider opening. Sky visibility beside the wall went from 2.72% to 2.72% to 14.47%.
- [ ] **05b · Live damage.** Measure a real shot with continuous rendering, row upload cost, first visible change, settling and stale light after reset. Include moving debris.
- [ ] **06 · Shadows.** The [screen-space visibility test](../tools/occidental/daylight/resolve.glsl) attenuates added light at contacts. Measure contact and penumbra width at the stove, chairs, stairs and window frames against a reference.
- [x] **07a · Barware prototype.** [Glass lab](../tools/occidental/glass/README.md) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) exports a closed bottle, pressed tumbler and two whiskey volumes. A scratch Godot project loaded the three levels at 24,816, 8,000 and 2,572 triangles per pair.
- [x] **07b · One pair in room light.** [Glass 02](../tools/occidental/glass/README.md) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) samples six directions and tests reflection, absorption, contact shadow and projected light separately. A fixed lighting state and a clear level counter are required.
- [x] **07c · Counter finish.** [Counter 01](../tools/occidental/counter/README.md) on [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) replaces the visible 84 cm wide top in the lab. The coat samples the room and a 640 × 360 reflected view of the pair. Wear, varnish and nearby reflections have independent controls.
- [ ] **07d · Reflections in play.** Test hands, overlapping vessels and depth occlusion. Check reprojection near the bottle, off-screen updates after damage, shared map refresh and the wall mirror. Profile on a gaming GPU before populating the bar.
- [ ] **08 · Atmosphere.** Test shafts, haze and dust across damage while holding exposure and scattering parameters constant.
- [ ] **09 · Stability.** Compare low and high sample counts in motion. Reject lighting history on damage and verify noise, trails and flicker on repeatable paths.
- [ ] **10 · Decision.** Measure per-pass GPU time, total frame cost and memory on a gaming GPU. Compare daylight and oil lamps to Western, a matched path trace and Unreal when available. Submit findings for review before proposing any Western changes.

## Native runtime foundations

Parked work covers the host, input, simulation clock, replay and basic walking collision. [Build and run](../README.md#native-runtime-check) · [Runtime revision c76bb1d](https://github.com/Kokanee25/SaltCreekEngine/commit/c76bb1da75b288cda8c810c278ca9af2f127ebcc) · [Current PR checks](https://github.com/Kokanee25/SaltCreekEngine/pull/36/checks). The [first Ubuntu run](https://github.com/Kokanee25/SaltCreekEngine/actions/runs/53060930897/job/164305484699) passed headless and exposed a missing X11 keyboard library. The [package job](../.github/workflows/build.yml) installs it before running the hidden window.

- [x] Connect a native window to the Rust member simulation. The [clock tests](../src/runtime/mod.rs) compare the same two shots at seven simulated wake rates from 24 to 240 Hz. They also cover a long stall, pause, reset, aiming and a second trigger while a round is in flight.
- [x] Compare the [scripted desktop keys](../src/runtime/desktop.rs) with the [headless commands](../src/runtime/range.rs). Windows diagnostic run on the N100, no graphics. Both moved 1 m in the first 30 ticks. The board split into two pieces at tick 31. The backstop registered on ticks 32 and 62. No other member failed in 120 ticks. [Package check](../tools/package.py) repeats this from the extracted binary in CI.
- [x] [Record native commands and compare every tick](../src/runtime/recording.rs). The extracted builds on [Windows](https://github.com/Kokanee25/SaltCreekEngine/actions/runs/53064561091/job/164317341684) and [Linux](https://github.com/Kokanee25/SaltCreekEngine/actions/runs/53064561091/job/164317342249) replayed 120 ticks from the hidden window. A changed member failed at tick 31 with the expected and actual IDs. The local Windows test also rejected a missing end record and an attempted overwrite. [Package verification](../tools/package.py).
- [x] [Host test](../src/runtime/desktop.rs) covers focus loss, nonzero and zero-size resize, pause and reset. It replayed 21 ticks across three pauses and one reset. The pre-reset damage cleared, and the restored board registered another hit. Recordings stay local.
- [x] Verify the window input path beyond the scripted bindings. On [c7b6d13](https://github.com/Kokanee25/SaltCreekEngine/commit/c7b6d133b40f664ddf180efeb8f7f3913022543f), a local Windows N100 test sent synthetic messages only to the native range window with normal recording enabled. Headless replay matched 112 ticks, three pauses including startup, one reset and three shots. The keyboard hit board 31 and stop 32, the mouse hit stop 40, then after reset the keyboard hit board 9 and stop 10. Holding D for eight ticks, losing focus, releasing D and resizing left the camera still for all 15 ticks before reset. The temporary file was discarded. These are simulation ticks. Physical devices remain untested.
- [x] [Level walking collision](../simulation/src/western/walk.rs) uses attached member boxes. The [packaged test](../src/runtime/range.rs) replays 300 ticks. Contact with the board starts at tick 81, a shot splits it at 91, movement resumes at 92 and the centre crosses at 101. The iron stop blocks at 196. After reset the restored board blocks at 81. A bore alone leaves collision intact. The free camera remains available via `runtime --free`.
- [x] Windows N100 diagnostic using synthetic W, Space and R messages to the native window. The local recording replayed all 328 ticks. One shot changed the limiting member from board at z = 0.31 m to stop at −3.19 m. Reset restored the original contact. The temporary file was discarded. [Reproduce with Walk.cmd](../README.md#native-runtime-check) · [PR #36 package checks](https://github.com/Kokanee25/SaltCreekEngine/pull/36/checks).
- [ ] Test vertical support and landing without leaving a floating player when a floor member breaks. Keep the current level approach and replay as regression checks. Detached fragments currently have no walking collision.

## Collapse comes first

**1A · Establish the reference**

- [x] Reproduce the queue and impact bugs on small test cases. [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) passed [Windows and Linux packaging](https://github.com/Kokanee25/SaltCreekEngine/actions/runs/53047806783) and [Jolt and replay checks](https://github.com/Kokanee25/SaltCreekEngine/actions/runs/53047806786) at [3d6c55e](https://github.com/Kokanee25/SaltCreekEngine/commit/3d6c55e76a461f6234cf8e319ada0c5fe42c0f9e). [What these controls prove](COLLAPSE.md#collapse-investigation).
- [x] Verified the native load solver from [#2324](https://github.com/Kokanee25/Western/issues/2324) reached Western main through [PR #2327](https://github.com/Kokanee25/Western/pull/2327) at [5dbe85a](https://github.com/Kokanee25/Western/commit/5dbe85af143d13b327aa33111399ef4730c94497). The [native selection](https://github.com/Kokanee25/Western/blob/5dbe85af143d13b327aa33111399ef4730c94497/src/structures/structural_analysis.gd#L113) depends on the plugin and runtime settings. Record the actual solver used in each comparison.
- [x] Check that the [strict reader](COLLAPSE.md#reference-validation) rejects conflicting clocks, truncated recordings and incorrect final member IDs. The [synthetic tests in #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36/files) cover the reader only.
- [ ] Verify [#2326](https://github.com/Kokanee25/Western/issues/2326) implements [Sean’s decision](https://github.com/Kokanee25/Western/issues/2323). Find a passing Western test that goes beyond 64 rounds and settles without a workaround.
- [ ] After Sean confirms both, pin one Western revision containing both changes. Record the actual build and SaltCreekEngine commit. Export the Occidental, hotel and barber’s from that build. Keep captures, IDs and traces private.

**1B · Close the three differences (original Step 5)**

Run the [strict comparison](COLLAPSE.md#reproduce) from intact building data. Use the same release commands, random seeds and 60 Hz clock on both sides. For each difference, record the earliest disagreement, cause, fix and result after rerunning. The counts below are historical clues.

- [ ] **Occidental impacts.** Explain the five extra failures near the first corner and the missing stone at the far corner. Compare the falling piece, contact tick, target and energy against the break threshold.
- [ ] **Hotel and barber timing.** Verify every release tick. The queue changes predict corrections of 42 and 9 ticks respectively. Matching the last tick alone is insufficient.
- [x] **Adjacent slab control.** [Two-slab evidence](COLLAPSE.md#two-slabs-under-one-falling-block) in [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) improved from 18/57 to 57/57 against one Godot worker. The default pool matched 53/57. Only the synthetic one-worker control is complete.
- [ ] **Hotel far corner.** Identify the swapped member and explain the first different contact. Both runs reported 430 failures but only 429 IDs matched. After the hold lifts, repeat the unmodified Western reference three times before comparing. Record worker settings, the first target and impact energy per slab. Keep any disagreement between Western runs visible and compare a single-worker control separately.

**1C · Prove the result**

- [ ] Publish a 12-row comparison. Each building needs a forced break, sole-support loss, near corner and far corner. Require identical failure IDs, order, ticks and lost bearings, with both queues idle, no overloaded or hanging members and all debris accounted for at rest.
- [ ] Report intact load errors and seeded shots separately. Compare hit IDs, ticks and energy. The earlier shot score was 14 of 17. Resolve any wrong outcomes before using those scenarios for timing.
- [ ] Save the evidence and merge the verified fixes after review. Keep [balcony PR #35](https://github.com/Kokanee25/SaltCreekEngine/pull/35) parked until the rigid comparison is complete.

## Scale test

**2 · Measure the verified rigid build before adding flex.** Keep the old 4 ms collapse target parked. The mini PC is useful for debugging only.

- [ ] Run 1, 5, 20 and 50 Occidentals, first with one building active, then all active. Check intact, six shots, a forced break and a full wall collapse. Inactive buildings must stay unchanged.
- [ ] Verify each outcome before accepting a time. Run three trials per case. Report mean, p95 and worst step, shot and collapse ticks, active bodies, bytes per member including links, shared model bytes and peak process RAM.
- [ ] Publish the results with revisions and machine details. Compare against Godot on the same machine before attributing a bottleneck. Keep the old [capped trials](FOUNDATIONS.md) separate.

## Balcony sag and progressive failure

**3 · Finish one real porch or balcony for Western review.**

The single-joist solver and three-fastener control run independently of Western. The rigid comparison stays unchanged by these options. A full balcony in the playable saloon remains open.

Western checks bending stress and joint capacity. Released rigid beams can swing down. Ageing can give timber a pre-existing curve. None of those behaviours demonstrates a supported beam flexing under a changing load. See the Western [load check](https://github.com/Kokanee25/Western/blob/bb4d5888cbe5056ba3b00d2fc754841b8cd9d34a/src/structures/structural_analysis.gd#L979-L994), [balcony joints](https://github.com/Kokanee25/Western/blob/bb4d5888cbe5056ba3b00d2fc754841b8cd9d34a/src/structures/building_stairs.gd#L202-L211) and [ageing](https://github.com/Kokanee25/Western/blob/bb4d5888cbe5056ba3b00d2fc754841b8cd9d34a/src/structures/building_age.gd#L14-L20).

**Test scene** — remove one balcony post. Measure the free edge as weight shifts. Move a known load across the deck, remove it, then overload the damaged bay. Let the remaining connections determine whether it recovers, hangs, twists or tears away.

- [x] Single joist with a removable post. Checked tip and centre loads, unloading to self-weight, span, section depth and material stiffness against elastic solutions.
- [x] Measured permanent slip, force balance and sequential nail pull-out. Transferred a detached test joist to Jolt once using its fitted centre, rotation and velocities.
- [ ] Choose one actual exported bay. Map posts, joists, boards and connections by stable ID. Flag missing fastener data and label assumed strength values. Do not infer attachments from proximity.
- [ ] Run the same post removal and moving load in Western and in Rust with flex disabled. Keep this rigid result as the control.
- [ ] Review the parked [isolated balcony control](https://github.com/Kokanee25/SaltCreekEngine/pull/35) before connecting a real bay. Check partial attachment, twisting and grain separation on the exported members.
- [ ] With flex enabled, record deflection and recovery, nail slip, release order and load transferred to neighbours. Verify each detached piece enters Jolt once.
- [ ] Keep the visible deck, foot placement, collision and shot rays aligned as it moves. Check an undamaged neighbouring bay and compare the same replay with deformation disabled.
- [ ] Try waking only affected spans. Measure memory, awake members and step cost against the rigid baseline before considering wider use.
- [ ] Deliver a repeatable test, measurements, limitations and a short integration note. Sean decides whether to bring it into Western. Changes to Western require separate approval.

## Native window and path tracing

**4 · Walk into the Occidental and shoot a real board.** Start after publishing the scale results and completing the balcony handoff.

- [ ] **Task 9** – Open a native window with a compute path tracer from the first visible scene. Begin with a configurable internal resolution, one camera path per pixel per frame, direct lighting and one indirect bounce. Use the [existing traversal](../src/render/trace.wgsl) as a starting point. Check compute, storage and texture limits at startup. Keep the software BVH path for supported compute adapters. Hardware ray queries are an optional future backend after capability and hit-parity tests.

- [ ] **Task 10** – Walk through the entrance and shoot a board using the same 60 Hz Rust simulation. The tracer must consume the live member transforms and cut geometry. Update or refit the acceleration structure after damage.
- [ ] Test the same rays against the simulation and the traced scene before and after a hole, removal and collapse. A board vanishing while an old shadow or reflection persists is a failure.

## Lighting checklist

**5 · Compare every change to the same offline scene.** Keep the raw one-sample baseline. Add one stage at a time after the interactive test. Publish a matched frame pair and the measured cost before checking each box.

- [ ] **Temporal reuse.** Reproject with camera and object motion. Check depth, normals, member identity and geometry revision. Reject disocclusions and reset history on cuts. Invalidate lighting on unchanged surfaces affected by removed occluders. Begin with a full history reset on damage as a correctness control.
- [ ] **Direct lighting.** Resample candidate lights over time and nearby pixels. Test fresh visibility after damage. See [Bitterli et al. 2020](https://research.nvidia.com/labs/rtr/publication/bitterli2020spatiotemporal/).
- [ ] **Indirect lighting.** Reconnect and revalidate reused indirect samples separately. Check for leaks through intact walls and stale light after collapse. See [Ouyang et al. 2021](https://research.nvidia.com/publication/2021-06_restir-gi-path-resampling-real-time-path-tracing).
- [ ] **Denoising.** Estimate variance, then test edge-aware filtering and adaptive history lengths. Track ghosting at fresh holes, thin boards and moving edges. See [Schied et al. 2017](https://research.nvidia.com/labs/rtr/publication/schied2017spatiotemporal/) and [Schied et al. 2018](https://doi.org/10.1145/3233301).
- [ ] **Reconstruction.** Compare lower-resolution tracing plus temporal upscaling against the same camera at native resolution. Include the reconstruction cost and record both pixel sizes.

Implement from published ideas and cite the source beside each implementation. Verify licence compatibility and provide attribution before integrating third-party code or an upscaler.

### Evidence at every stage

- Pair the live frame with the offline path tracer at the same simulation tick, geometry, camera, field of view, materials, lights, exposure and output resolution. The current offline plan and browser model differ. First make the reference consume the same frozen scene. Mark mismatched pairs incomparable. Record the reference sample count and residual noise.
- Include the doorway, intact wall, six shots and separate collapse. Compare motion as well as still frames. Report first frame after damage, time to settle and fixed-exposure error. Use identical input replays for three trials with and without each stage.
- Report machine, GPU, driver, backend, internal and output dimensions, sample count, frame time (mean, p95, worst), simulation, CPU submission, BVH update, GPU pass timings where supported, draws, dispatches, process RAM and VRAM. Flag missing measurements. A software adapter can check correctness. Reserve the performance verdict for representative gaming hardware.

## Engine decision

**6 · Decide whether to keep building a standalone engine.** Reserve the verdict for representative gaming hardware.

- [ ] Compare the same members, cameras, settings and damage outcomes against Godot on the same machine. Use a 1920 × 1080 output and disclose internal resolution. Proposed limits are 14 ms per frame, 4 ms of render CPU and half the matched Godot RAM per member. Keep the render CPU budget separate from the parked collapse target.
- [ ] Publish the side-by-side results, including any missed targets. Stop for Sean’s decision before expanding scope. If the build misses the targets, preserve useful findings for Western review.

## Timber and damage work

[Member identity](https://github.com/Kokanee25/SaltCreekEngine/pull/33) merged. While the comparison is paused, keep the rigid replay as the control. A check below means the stated headless test passed. Game integration and Western parity need their own evidence. T5 and T6 are isolated experiments. The hold on using them in the comparison still applies.

- [x] T1 Material tests cover 12 named resistance entries (including glass and iron) plus six fallback materials. All 36 combinations of legacy and explicit tables passed. Partial tables fail explicitly.
- [x] T2 Finite cylindrical bores pass reverse, offset and blind-hole tests. Three successive shots cut through one test piece. All 14 archived impacts still matched. Ray queries only, no voxel spall or visible mesh cuts yet.
- [x] T3 Opt-in split at a shot divides a rotated beam into 70 and 30 mm strips along the original grain. Length, mass, centre and net momentum passed. The threshold needs calibration and cracks currently run the full length.
- [x] T4 Jolt passed five landing cases in both solver modes. The 100 kg pair separates on hard landings with an explicit group_break_j_kg threshold in the contact input. The original compound retires once. Omit the setting for the rigid baseline.
- [x] T5 Isolated 60 Hz joist test with a removable post, 2 m span and 800 N moving load. Free-edge deflection measured 6.6943 mm under the tip load, 2.2943 mm under the centre load and 0.2943 mm unloaded. Static formulas and scaling passed. No visible deck or collision deformation yet.
- [x] T6 An isolated three-nail test retained 0.0425 mm slip after brief overload. Under sustained 950 N tip loading, nails released at ticks 50, 83 and 91. One release event ended the elastic solve. Thresholds are synthetic. A separate test with fresh nails released at tick 92. The joist then fell and settled as one Jolt body in each solver mode.
- [x] T7 The optional Sleeper defers 632,152 bytes of mutable arrays and instance data on the archived Occidental. Its idle handle is 24 bytes and the separate 5,157,923-byte model stays resident. Damage remains allocated when sleeping. All 7,025 loads matched on wake.

**Test conditions.** Windows x64, Intel N100, Rust release build, Jolt 5.5. Headless diagnostics. No GPU, browser, viewport, drawing buffer, FPS or gaming target. The six-shot control uses the archived valley fixture. No new Western comparison ran.

**Reproduce.** Run the [simulation tests](../simulation/src/western/tests.rs) and [joist controls](../simulation/src/western/flex.rs) with the first command. For the [private controls](OCCIDENTAL-EXPORT.md#member-identity-across-edits), set `OCCIDENTAL_9079` before the second command. The [native build](CONTACTS.md#reproduce) runs the [landing controls](../simulation/examples/common/landing.rs) via `--landing` in full and fast modes.

```text
cargo test --release --locked -p saltcreek-sim --lib -- --nocapture
cargo test --release --locked -p saltcreek-sim --example western_scale -- --ignored --nocapture
```

**Limits.** [Shot geometry](../simulation/src/western/shots.rs) uses finite cylinders. It still handles one member traversal in a tick and approximates strength loss. [Splitting](../simulation/src/western/debris.rs) needs an explicit hit and fracture work. Compound breakup responds to reported landing contacts and releases all group members together. [Sleeping](../simulation/src/western/sleep.rs) is an optional host path. Its retained bytes exclude allocator overhead, process memory, Jolt and graphics. Measure first-wake time before using it in gameplay. Further work is paused until the three collapse discrepancies are closed.

## Current evidence

- [x] [Foundation collisions and historical 50-building trials](FOUNDATIONS.md) merged in [#31](https://github.com/Kokanee25/SaltCreekEngine/pull/31). Those trials stop structural damage at the old cutoff.
- [x] [#32](https://github.com/Kokanee25/SaltCreekEngine/pull/32) merged falling assemblies, damage from landing impacts and a Rust queue without the 64-round limit. [Tested revision](https://github.com/Kokanee25/SaltCreekEngine/commit/f657c45fee74bd318bba4ebc431dfe20475d33ac) · [Report](COLLAPSE.md) · [All 12 cases](COLLAPSE.csv).
- [x] Western 9079 baseline across 25,276 members. All 136 sole-support failures matched by ID, order and tick. Nine of twelve structural tests matched the failed IDs, seven also matched order and tick. Four references required a local workaround to keep Godot running. Preserve these numbers as historical evidence.

## Prototype status

| Evidence | Status |
| --- | --- |
| JavaScript walk, board shots, damage lighting, collapse | Browser prototype only |
| CPU and Vulkan studies | Offline still images only |
| Native Rust simulation | [Headless structural replay and Jolt contacts](COLLAPSE.md) |
| Native desktop host | [Synthetic range](../README.md#native-runtime-check) with title and console feedback |
| Performance evidence | [Browser trials](BENCHMARKS.md) and [historical headless trials](FOUNDATIONS.md) |
| Shadow PC and gaming desktop | Unmeasured |
| Native playable Occidental | Outstanding |

## Supporting checks

1. Keep the [browser regression](RUNTIME.md) on PRs and main. Test the doorway, east wall, six shots and separate corner release at 720p and 1080p. Keep its 14-tick settling difference visible.
2. When Shadow is available, repeat with default pacing and frame-limit flags disabled. Verify the adapter and publish reviewed results. This can wait. Reserve the mini PC and software adapters for diagnostics. Never use their timings as a gaming standard or equate 60 simulation ticks with 60 fps.
3. [Member identity across edits](OCCIDENTAL-EXPORT.md#member-identity-across-edits) passed controlled moves, resizing, insertion and replacement. All 7,025 original slots shifted in the archived valley test. All 14 impacts still matched. Separately verify that Western preserves IDs across a real source revision when suitable exports are available. Never infer a replacement by proximity.
4. Keep unscheduled physics ideas in the backlog. Check material resistance and shot timing, cut and hole geometry, collision shapes, debris sleep, contact order and breakup of falling groups on impact. Retain the [archived contact control](CONTACTS.md) for regression checks.

## Separate review items

- Keep the [Western system inventory](SYSTEMS.md) separate from the capabilities demonstrated here. Confirm the repository licence with the owner and verify shader attribution before adding licensing claims.
- For Western, prepare design notes on the damage-aware lighting grid, fixed-exposure comparisons, Rust wall records and replay validation. Include measured costs and limits before proposing adoption. Changes to Western require a separate decision.

## Session handoff

1. Read this page, [AGENTS.md](../AGENTS.md) and [README.md](../README.md). Check the open PR, current branch, latest owner feedback and CI. If the PR has a newer version of this page, read it before resuming. Verify claims against the relevant commit.
2. Update this checklist with decisions, discrepancies, blockers, evidence and the next action. Review the corresponding phase in [ROADMAP.md](ROADMAP.md) in the same change. Keep phase status, dependencies and exit tests current there. Keep proposed work separate from tested features. Use [SYSTEMS.md](SYSTEMS.md) for the wider game inventory.
3. Before handoff, update the top of this page if the next action or hold changed. Save changes on the active branch and verify the GitHub revision and checks. State which evidence is local only and what remains unverified. Never put private game assets, captures, local paths, credentials or private reports here.
