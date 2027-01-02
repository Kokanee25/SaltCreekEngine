# SaltCreekEngine roadmap

[Active development checklist](NEXT.md) · [Salt Creek system inventory](SYSTEMS.md) · [Collapse evidence](COLLAPSE.md)

**Current work · Godot lighting lab.** Salt Creek stays in Godot. The [daylight lab](../tools/occidental/daylight/README.md) tests phase 06 ideas against the existing Western export. The standalone engine plan below is preserved. Its rendering and structural comparison gates remain in place. The [last collapse comparison](COLLAPSE.md#collapse-investigation) left three differences to resolve.

The first playable milestone is a single continuous action. Walk into the Occidental, shoot a real board and watch the opening change collision, shadows, reflected light and the load on its neighbours. A replay must explain which members fell and why.

## How to use this plan

The 20 phases describe the engine we might need. The [six-stage checklist](NEXT.md) sets the work order and owns individual tasks, holds and results. For example, the first walk-through needs a basic controller from phase 12. Horses and wagons can wait. Dependencies below describe what each demonstration needs.

| Active stage | Roadmap phases involved |
| --- | --- |
| [Godot lighting lab](NEXT.md#godot-lighting-lab) | Separate Godot study of 06 and 18 |
| [Host work during the hold](NEXT.md#native-runtime-foundations) | 01, the non-graphics portion of 04 and level walking from 12 |
| [1 · Match Western](NEXT.md#collapse-comes-first) | 01, 02 and the shot tests in 13 |
| [2 · Test 50 buildings](NEXT.md#scale-test) | 03 and 18 |
| [3 · Finish one real balcony](NEXT.md#balcony-sag-and-progressive-failure) | 02 with movement probes from 12 |
| [4 · Walk and shoot](NEXT.md#native-window-and-path-tracing) | 04, 05 and the minimum of 07, 12 and 13 |
| [5 · Compare lighting](NEXT.md#lighting-checklist) | 05–07 and 18 |
| [6 · Decide whether to continue](NEXT.md#engine-decision) | 18 and Sean’s review before expanding scope |

**Decision point.** Match the same damage outcomes on the same gaming PC at 1920 × 1080. The proposed targets are a 14 ms frame, 4 ms of render CPU time and at most half Godot’s RAM per member with equivalent assets, collision and rendering included. Report missing measurements. If the comparison fails or remains inconclusive, stop for Sean’s decision. Preserve useful findings for Western even if standalone work ends here.

**Status key.** Active identifies the current work. Partial means a tested subset exists. Prototype identifies an isolated, browser or offline result. Planned means the native demonstration is outstanding. Completion requires a linked revision and a passing demonstration. The first full exit test is still ahead.

[Foundations](#foundations) · [Presentation and world](#presentation-and-world) · [Characters and gameplay](#characters-and-gameplay) · [Tools and release](#tools-and-release)

## Foundations

### 01 Core architecture and simulation

**Partial** · [Rust simulation](../simulation/src/lib.rs) · [Clock](../src/runtime/mod.rs) · [Tick recording and first disagreement](../src/runtime/recording.rs) · [Replay tests](../simulation/tests/replay.rs)

The synthetic range now checks each recorded command against a fresh simulation. Camera position and angles allow 0.00001 metres and radians respectively. Hit and failure IDs, order and ticks must agree exactly. Worker-count comparisons and validation on the real building remain open.

Build on the 60 Hz simulation with stable entity and member IDs, seeded random streams, ordered events and deterministic job completion. Separate rendering from simulation. Define resource ownership, scripting boundaries, headless operation, profiling and safe reload points.

**Exit test.** Replay the same commands headless and with different display rates and worker counts. Compare hit IDs, event order and simulation ticks. Document tolerances for continuous motion and identify the first divergence automatically.

### 02 Structural physics and destruction

**Partial** · Western comparison on hold · Uses 01 · [Rust members](../simulation/src/western/mod.rs) · [Jolt contacts](CONTACTS.md)

Western merged the [native load solver](https://github.com/Kokanee25/Western/pull/2327). Verification of the complete collapse still depends on [removing the round limit](https://github.com/Kokanee25/Western/issues/2326). Follow the [reference checks](NEXT.md#collapse-comes-first) before scoring a building. The [two-slab control](COLLAPSE.md#two-slabs-under-one-falling-block) exposed contact ordering differences across repeated Godot runs. Check reference repeatability before attributing a changed target to the structural solver.

Import authored members and bearings. Resolve load transfer, support loss, fracture, falling groups, impacts and rest. First close the three [known discrepancies](NEXT.md#collapse-comes-first). Then finish one exported balcony with bending and progressive nail release against a rigid control. Later extend the same rules to glass, doors, furniture, masonry and blasts.

**Exit test.** Match all 12 rigid cases by member, order, tick and lost bearings through rest. On a real bay, measure deflection, recovery, nail releases, load transfer and collision alignment under a moving load. Verify each detached piece enters physics once. Publish distinct tests for each additional material and assembly.

### 03 Memory management and world streaming

**Partial** · Uses 01–02 · [Sleep and wake](../simulation/src/western/sleep.rs) · [Historical trials](FOUNDATIONS.md)

Separate immutable building definitions from per-instance damage. Stream spatial cells, pool transient objects and wake only affected spans. Track physics bodies, meshes, retained batch data, textures and furniture separately from compact records.

**Exit test.** Run the [scale matrix](NEXT.md#scale-test), then leave and revisit a damaged street. Verify unchanged neighbours, stable IDs, retained damage and bounded memory across repeated visits. Report peak RAM, steady RAM, VRAM and first-wake time.

### 04 Native engine runtime and game window

**Partial** · [Window and keyboard input](../src/runtime/desktop.rs) and [local session playback](../README.md#record-a-local-session) use 01. The [native range](NEXT.md#native-runtime-foundations) now replays walking collision, a shot through timber, passage and reset. Physical device checks remain open. The [playable test](NEXT.md#native-window-and-path-tracing) still needs 02–03 and the first compute pass from 05.

Open a native window with input, camera, pause, resize, device capability checks and frame pacing. Drive the same Rust state used in headless tests. Support keyboard, mouse, controller, rebinding and accessible settings. Start with a minimal walk and shot.

**Exit test.** Launch a packaged build without Godot or a browser. Enter the saloon, shoot, reset and replay. Compare the failure log with the headless run, including after a resize and focus change.

## Presentation and world

### 05 Real-time path tracing

**Prototype** · Uses 01–02 and a shared scene snapshot with 04 · [Offline compute shader](../src/render/trace.wgsl)

Use a compute path tracer for the first native view. Start with one camera path per pixel per frame, direct light and one indirect bounce. Refit or rebuild the bounding volume hierarchy after damage. Keep a compute fallback when evaluating optional hardware ray queries.

**Exit test.** Trace the same rays through intact, holed, detached and collapsed geometry. Check visibility against simulation queries. Compare a frozen frame with the offline tracer using identical geometry, exposure and camera. Record ray cost and acceleration structure update time.

### 06 Lighting, shadows, reflections and denoising

**Prototype** · Uses 05 and basic materials from 07 · [Lighting sequence and papers](NEXT.md#lighting-checklist)

The separate [Godot experiment](../tools/occidental/daylight/README.md#moving-daylight) follows the render camera through the furnished saloon. It tests whether a local change to a wall produces the same probe values as a complete rebuild. The original frozen snapshots remain available for sampling and reset controls. Godot still needs independent lighting references, temporal stability checks and a gaming GPU measurement. The native phase still requires its own live renderer, motion tests and reference comparison.

The [directional light test](../tools/occidental/irradiance/README.md) separates incoming skylight and one diffuse bounce on seven bar surfaces and their reflected appearance. The [calibration](../tools/occidental/calibration/README.md) compares incident light on oak and paper against paths traced over the intact member solids. Its local gains still require tests for ambient overlap, thin-wall leaks, per-pixel detail and moving occluders. Establish the matched Unreal scene and gaming GPU baseline early. Evaluate temporal stability before adding further bounces. The independent damage replay only times a single compute update.

[Lighting 06](../tools/occidental/sun/README.md) isolates reflected sunlight in the furnished Godot room. Preserve the paired raw samples and the closed, lined and open wall controls when changing the gather. Check both near-wall and deeper-room error against the same oriented geometry. The reference shares direct light and sky with the live frame. Full scene parity, motion stability and the gaming GPU budget remain open.

[Lighting 07](../tools/occidental/sun/GATHER.md) tests a sparse gather using actual oriented members. Keep the voxel trial as an intermediate control. Compare spatial errors before shading as well as final frame error. The frozen-view result cannot meet the moving-camera exit test on its own. Recheck response to single boards, thin edges and moving debris when reducing path counts or reusing prior frames.

[Lighting 08](../tools/occidental/sun/WALK.md) measures temporal reuse along the doorway, bar and stairs route. [Lighting 09](../tools/occidental/sun/ADAPTIVE.md) adds adaptive sampling and selective history reuse after small releases. It improved accuracy at a higher GPU cost. [Lighting 10](../tools/occidental/sun/DAMAGE.md) compares per-member dependencies with the original and a fresh 64-path control. The first small releases cost less but the route used more GPU time and tracking memory. Retain the full-route, changed-surface and memory checks before adopting a different policy. Continuous destruction, moving occluders, whole-frame performance and ghosting tests remain open.

[Lighting 11](../tools/occidental/gate/README.md) freezes further work until the existing lab demonstrates a visible improvement over Western 9283 with RoomLight and the game finish. Require an independent blind ballot, Sean's review and a Shadow PC report with matched whole frames and damage costs. Check about 4 ms intact and an 8 ms maximum after either break including the CPU rebuild and upload submission. A clear miss calls for a pause. Diagnostic measurements on the N100 cannot clear this gate. The [diagnostic audit](../tools/occidental/audit/README.md) adds three unresolved checks for continuous sky through damage, cross-wall isolation and rejection of replaced surfaces. The standalone 4.8 leak test leaves Western on its original runtime.

Add motion reprojection and history rejection, then direct and indirect sample reuse, variance-guided filtering and temporal upscaling. Preserve the raw one-sample path. Include sun, moon, lamps, interior bounce, glass, mirrors, haze and light shafts.

**Exit test.** Shoot a wall while moving from the doorway to the bar. Measure the first changed frame, ghosting, light leaks and time to settle. Publish matched offline comparisons, fixed-exposure error and the incremental GPU cost of each stage.

### 07 Materials, textures and asset pipeline

**Prototype** · Uses 01 and the scene format shared by 04–05 · [Existing model limitations](PLAY.md)

The separate [Godot bar study](../tools/occidental/daylight/SURFACES.md) tests the response of scanned timber, batched furniture and stove iron at fixed exposure. Its scan references come from the running game. The native import pipeline and the close-up tests below remain open.

The [glass lab](../tools/occidental/glass/README.md) exercises the Blender-to-Godot asset path with a whiskey bottle and tumbler. The room optics prototype adds a cached six-face reflection map, liquid absorption and two tabletop receivers. Its matched camera arcs cover one pair and one lighting state. Interactive liquids, transparent overlaps, refresh after damage, reliable occlusion and cost at bar scale remain open. The native renderer is separate.

The [Godot counter study](../tools/occidental/counter/README.md) pairs a rounded slab with a scanned finish, wear at physical scale and an isolated planar reflection. The inspection area spans the bar width. The test leaves structural data and collisions untouched. Sharing maps across furnishings, streaming the finish and handling moving occluders remain open.

Import glTF, scanned assets and Blender outputs with stable IDs, scale, tangent spaces and material assignments. Connect visual surfaces to physical species and thickness. Add texture compression, streaming, instancing, distance detail, decals and shader warm-up. Record provenance and licences.

**Exit test.** Reimport a modified wall and verify that materials, damage and collisions follow surviving IDs. Inspect one square metre of the bar up close and at distance. Measure texture residency, upload spikes and first-use stalls.

### 08 Terrain, vegetation, sky and weather

**Planned** · Uses 03–07

Stream the valley, street, distant mountains, creek, roads and vegetation. Drive daylight, moon phases, stars, wind, clouds, fog, storms and dust from a shared clock. Connect mud, ruts, digging and water levels to surface queries.

**Exit test.** Travel from the saloon to the ford through a storm and return. Check terrain seams, ground height against collision, persistent tracks, weather continuity and peak memory at cell crossings.

### 09 Fire, smoke, water and environmental simulation

**Planned** · Uses 02, 06–08

Run material combustion, heat transfer, wind, smoke, char, wetting and suppression on fixed steps. Couple strength loss to structural loads and flame light to the renderer. Connect creek flow, flooding and buoyancy to the same water state.

**Exit test.** Replay an ignition twice with the same wind, adding a bucket intervention to one run. Compare ignition order, fuel, support failures, smoke and visibility. Verify wet timber and floating debris against water level changes.

## Characters and gameplay

### 10 Character rendering and skeletal animation

**Planned** · Uses 04–07

Import skeletons, wardrobe and authorised motion captures. Retarget and blend locomotion, breathing, aim, flinches and facial animation. Bind gaze, hands and feet to moving world targets. Support skin, hair, eyes, clothing variation, ragdolls and recovery.

**Exit test.** Follow one character from a boardwalk up the stairs, through a door and into a fall. Check contact drift, hand placement, pose continuity and recovery. Profile a room of 60 people with visible and distant animation costs separated.

### 11 Cloth, hair, ropes and soft bodies

**Planned** · Uses 02 and 10

Attach garments, hair, canvas, curtains, flags, reins and ropes to skeletal or world anchors. Solve contact, wind, slack, tension, tearing and sleeping. Keep surface damage distinct from injuries underneath.

**Exit test.** Walk a coat through a doorway, tear a curtain and load a tied rein. Check attachment drift, clipping, tear persistence, wake cost and stable behaviour when an anchor breaks.

### 12 Character movement, horses and vehicles

**Partial** · Uses 02, 04, 08 and 10 for full traversal

The [upright capsule](../simulation/src/western/walk.rs) sweeps against attached structural boxes and slides along obstructions on a level plane. [Range tests](../src/runtime/range.rs) cover a split, an intact bullet hole, rotated geometry and independent building instances. Vertical support, moving debris, real building traversal, horses and vehicles remain open.

Start with a capsule and foot probes for the moving balcony. Extend to stairs, slopes, mud, interaction, vaulting, carrying, riding, hitching, wagons and teams. Couple animals, wheels, tack and ford crossings to physical terrain.

**Exit test.** Walk across a yielding deck, step off a failing edge, mount a horse and take a wagon through the ford. Verify support transitions, collision alignment, wheel contact and recovery after dismount or obstruction.

### 13 Combat, ballistics and anatomical damage

**Partial** · Uses 01–02 for shots, 10 and 12 for character interactions · [Shot model](../simulation/src/western/shots.rs)

Track individual rounds, loading, recoil, travel, penetration, ricochet and cover. Bind first-person hands, improvised weapons, melee, grabs, counters and forced entry to the movement system. Connect wounds, bleeding, pain, incapacitation, treatment and recovery to gameplay state.

**Exit test.** Compare seeded shots with Western by member ID, tick and energy at each surface. Interrupt a reload, lose a grip and take cover behind a damaged wall. Verify ammunition, hit results and character state after replay.

### 14 AI, navigation and social simulation

**Planned** · Uses 01, 03, 08 and 12–13

Connect sight and hearing to light, walls and openings. Update routes for doors, debris, crowds and horses. Model needs, routines, the calendar, fear, intoxication, group tactics, relationships, knowledge sources, witnesses, news and law enforcement.

**Exit test.** Stage a disturbance with a witness, a listener behind a wall and an absent deputy. Check who saw, heard or learned each fact, how a blocked exit changes routes and whether a report can reach the deputy without an impossible observation.

### 15 Dialogue, speech and audio

**Planned** · Uses 04, 10 and 14

Select eligible lines from character knowledge and scene conditions. Support suggested replies, gestures, interruption, barks, voice playback, subtitles and lip sync. Route spatial audio through rooms and openings, with reverb, distance, mix limits and musician timing.

**Exit test.** Interrupt a saloon conversation with a shot. Verify line eligibility, who heard it, subtitle timing, changed acoustics through the damaged wall and a valid resumption after the player returns.

## Tools and release

### 16 World-building and development tools

**Partial** · Uses 01–04 and 07 · [Import contract](OCCIDENTAL-EXPORT.md) · [Browser replay](RUNTIME.md)

Keep headless tests and phone-readable reports available throughout development. Add lot and street editing, building specification validation, asset baking, live inspection, replay controls, agent interaction, golden images, profiling and crash reproduction.

**Exit test.** Edit a building, validate the support graph, rebuild from a clean checkout and reproduce the same failure from a seed and inputs. A reviewer can find the tested revision, outcome and limitations from a phone without receiving private assets.

### 17 Saving, persistence and game systems

**Planned** · Uses 01–03, 12–16

Save changes against authored IDs at bed sleep. Version the format, migrate compatible changes and keep a recoverable backup. Restore damage, people, time, inventory, ownership, money, trade, cards, crime, custody and reputation. Drive missions, free roam, requests and the newspaper from those facts.

**Exit test.** Damage a shop, trade an item and trigger a witnessed event. Sleep, restart and compare with a continuous run. Repeat after an authored edit and a damaged save. Check that no item duplicates, missing IDs are reported and witnesses retain only their own knowledge.

### 18 Performance, optimisation and scalability

**Partial** · Measures every phase · [Historical measurements](BENCHMARKS.md) · [Decision criteria](NEXT.md#engine-decision)

Measure from the first replay. Track CPU time by system, jobs, contact counts, GPU passes, draw and dispatch counts, frame pacing, memory residency and streaming peaks. Compare single active buildings, simultaneous collapses, crowds and travel. Keep the mini PC and software graphics for diagnostics.

**Exit test.** Validate outcomes before timing. Publish three matched trials per scenario with machine, build, settings, resolutions, mean, p95 and worst times. Show the cost of the shot and collapse ticks. Repeat against Godot on the same gaming hardware and record Sean’s decision.

### 19 Windows, Linux and potential console support

**Prototype** · Uses 04, 16–18 · [Current desktop package scope](../README.md#desktop-downloads-for-the-synthetic-storage-trial)

Separate platform services for windows, input, rendering, files, audio and lifecycle. Package the playable application, data, settings and diagnostics on Windows and Linux. Treat a console port as a separate decision requiring platform access, compatible dependencies and measurements on target hardware.

**Exit test.** Install each supported desktop build on a clean machine. Walk, shoot, save, restart and recover from focus or controller loss. Track each console independently and leave its status unverified until a target build passes hardware and platform checks.

### 20 Salt Creek integration and production readiness

**Planned** · Requires Sean’s continuation decision and the selected systems from 01–19 · [Game coverage](SYSTEMS.md#system-inventory)

Bring across one complete scenario at a time while keeping Western playable. Map each required Godot service to its replacement, retained tool or approved omission. Cover controls, interface, accessibility, content rights, regression suites, playtest reporting, release recovery and support.

**Exit test.** Run an ordinary day through a saloon incident, witness response, arrest or escape, sleep and the next morning on each supported platform. Compare gameplay outcomes and budgets against Western, review remaining gaps and obtain Sean’s release decision before any migration.

## Keeping the plan current

At each significant change, update [NEXT.md](NEXT.md) with the next action, blockers and evidence. Review the affected phase here in the same change. Update its status, dependencies or acceptance test when the evidence changes what the engine can do. Keep raw game data private. A test of a component earns credit only for that component.
