# Salt Creek system map

**What must survive an engine change?** A customer sees a shot fired in the saloon. A second customer arrives later and finds a hole. Tomorrow, both can talk about the incident. Only the witness has first-hand knowledge of who fired. The keeper's response depends on what he knows. The hole, those memories and their sources must survive a reload.

Western already tests [the hole and its witnesses](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_shot_hole.gd) and [how the story changes](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_shot_hole_news.gd). Use that behaviour as a reference when changing the building representation.

[Status checks](#status-checks) · [System inventory](#system-inventory) · [Connections to protect](#connections-to-protect) · [Current Occidental plan](NEXT.md) · [Possible Western comparison](#possible-western-comparison)

## Scope and evidence

This inventory covers the game described in [Western's design](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/DESIGN.md) and implementation at [48771c8](https://github.com/Kokanee25/Western/tree/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab). It is a code and test review. The linked tests show what Western checks. They were not rerun for this review. [Western's demo list](https://github.com/Kokanee25/Western/issues/953) still controls the playable slice.

**This repository** has a browser prototype, an [independent Rust replay](SCALE.md) and offline still studies. The original [Trial 01](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/build-1-1) stores synthetic pieces. Its 24 bytes per piece exclude the support graph, mesh, material, collision, rendering and engine overhead. No game feature below should be counted as ported on that evidence.

**Ownership** follows the original inventory. **G** means a Godot facility, **S** means Salt Creek code or data, and **G+S** means integration. Ownership and readiness are separate. A tested lab, an optional feature, a design goal and a default gameplay path need separate evidence.

## Status checks

| Area | What the evidence supports |
| --- | --- |
| Crowds | **Budgeted.** The [configured cap](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/src/debug/frame_budget.gd) for the Railroad Saloon is 30. Keep 60 as a separate [stress case](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_crowd_frame.gd). Record the room, NPC detail, hardware and frame time. |
| Boards | **Implemented path.** [A hit board can leave its instance batch](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_board_instances.gd). [Resting structures](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_town_memory.gd) already support selective wake-up. Preserve both when comparing alternatives. |
| Cloth | **Core tested.** [ClothCore and SolverCloth](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_cloth_core.gd) exist. Verify each garment, collision, tearing and reloading separately. |
| Fire | **Simulation present, ignition gated.** [FireSystem](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/src/fire/fire_system.gd) checks `--fire` for normal lamp ignition. The [bucket line](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_bucket_line.gd) has its own tests. Record the flag when testing. |
| Combat variants | **Optional.** Western's [Try switches](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-try.md) cover selected brawl, hand, gait, wound and door variants. [The tests](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_try.gd) distinguish off and on. A lab recording alone proves neither default activation nor full integration. |
| Band | **Partly implemented.** [Band tests](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_band.gd) cover shared timing and interruptions. Score the complete performance, animation and crowd response separately. |
| Speech | **Rules implemented.** The [speech gate](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-people-speech.md) checks line requirements. A character can still be mistaken. Test what the person could know and whether a statement is observation, hearsay or guesswork. |
| Saves and crashes | **Existing safeguards.** [SaveGame](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/src/save/save_game.gd) has version checks, a backup and a migration hook. [Crash reports](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_crash_reports.gd) and [input replay](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/bug-reports.md) exist. Remote telemetry is a separate decision. |
| Renderer | **Verify on the pinned build.** [CI](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/.github/workflows/build.yml) pins Godot 4.7.2. Treat 4.8-dependent streaming, render threading, visibility through damage and hitch targets as checks until measured on the chosen build. |
| Repeatability | **Scoped.** [Deterministic mode](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/src/world/world.gd) and seeded tests support reproducible scenarios. Define exact event comparisons and tolerances for motion. Cross-platform bit equality of every physics tick remains unproven. |

## System inventory

The following is a coverage checklist. Items without evidence above still need verification before anyone relies on them in a release.

### Runtime and presentation

- **Runtime · G+S.** Fixed simulation ticks, rendering between ticks, job scheduling, ordered results, stable identity, pooled and packed memory, resource lifetimes, events, per-system randomness, scripting and native calls. Preserve headless operation, reload, profiling, debug tools and budgets. [Native plugin](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/addons-saltcreek-native.md)
- **Rendering · G+S.** Materials, lighting and exposure, sun, moon, stars, clouds, fog, shafts, interior bounce, lamps and shadows. Track land, foliage, wind, instancing, distance detail, occlusion, decals, smoke, fire, glass, mirrors, skin, hair, eyes, cloth, post-processing, texture residency and shader warm-up. [Render systems](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-render.md)
- **Audio · G+S.** Separate the sound the player hears from the stimulus an NPC receives. Cover indoor and outdoor acoustics, distance, obstruction, footsteps, impacts, voices, music, interruptions, mixing, subtitles and playback limits. [Audio](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-audio.md)
- **Player and interface · G+S.** First-person camera and hands, posture, vaulting or climbing where supported, stairs, carrying and putting down, seats, doors, interaction priority and cancellation. Include prompts, controller and keyboard parity, rebinding, sensitivity, display and accessibility options. [Player code guide](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-player.md)

### Physical town

- **Physics · G+S.** Jolt bodies, casts, joints, collision filtering, character movement, impacts, falls, ragdoll recovery, water, riding and mounted contacts. Verify wagons, teams, buoyancy and rope uses individually.
- **Structures and props · S.** Authored lots, building specifications, timber and masonry, fastenings, doors and locks, furniture, glass, structural loads, holes, grain fracture, blast, debris, resting rubble and persistent damage. A chair must still fall when its support goes. [Structures](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-structures.md)
- **Fire · S.** Fuel, heat transfer, smoke, wind, burning oil, char, water supply, wetting, suppression, loss of support, retreat and rescue. [Fire](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-fire.md)
- **Cloth and flexible objects · G+S.** Garment fit, animation, cloth constraints, contact, tears, ropes, reins, canvas, curtains and flags. Track damage to cloth independently of damage underneath. [Bodies](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-bodies.md)
- **Terrain and weather · G+S.** Roads, valley, creek, mud, flood, wind, calendar, daylight, footprints and blood trails. Include digging, displaced earth and refill so visible ground matches collision and saved heights. [World](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-world.md)
- **Travel and infrastructure · G+S.** Horses and tack, animal behaviour, vehicles and crossings. The [train lab](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-train.md) adds track, braking, trestle loads, derailment and wreckage. Verify the lab separately from normal travel in the valley.

### People, consequences and story

- **Bodies · G+S.** Character assembly, variation, wardrobe, retargeting, motion capture, procedural animation, grips, hand and foot placement, faces and gaze. Cover wounds, bleeding, pain, unconsciousness, first aid, recovery, death, transport, burial and permanent marks. [Body systems](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-bodies.md) · [Funeral reload](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_funeral_from_save.gd)
- **People · G+S.** Sight, hearing, needs, routines, fear, drink, routes, crowds, group decisions, tactics, relationships, debts, recognition, memory, knowledge sources and news. Include schedules and named characters moving between missions and free roam. [People](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-people.md)
- **Speech · S.** Written lines, eligibility, replies and gestures, voice playback, barks, overhearing, direction, interruption and resumption. Preserve who heard what, even when the player leaves mid-conversation.
- **Combat · G+S.** Weapon state, individual rounds, aim, recoil, cover, projectiles, penetration, ricochet, melee, holds and counters, thrown objects and forced entry. Test interruption by injury, surrender, a lost grip or a change of weapon. [Weapons](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-weapons.md)
- **Law, economy and progression · S.** Ownership, containers, transfer, theft, evidence, identification, arrest, custody and trial. Track money, stock, trade, drink, games, reputation, learning through actions and paths that open or close. Separate design goals such as the full trial from specific [arrest tests](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_no_justice_arrest.gd).
- **Story and continuity · S.** Water claim and railroad clock, sheriff opening, No Law, No Justice, free roam, requests, newspaper, consequences, failure, recovery and alternative outcomes. Include what happens if a required person, object or location is gone. [Missions](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-missions.md) · [Continuity checks](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_continuity_ledger.gd)
- **Persistence · S.** Bed eligibility, time passage, world changes, permanent identities, authored-world differences, versioning, recovery, migration and correct load order. Keep mission triggers dormant until the restored world is ready. [Save system](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/src-save.md)

### Authoring and delivery

- **Content · G+S.** Editor, town plans, building recipes, prop kit, Blender bakes, character import, texture compression, asset provenance, validation, dependencies and reproducible exports. Ensure stable IDs survive edits to a building plan.
- **Testing and production · G+S.** Native and headless tests, benchmarks, reference images, blind playtests, agent bridge, replay, soak tests, build sharding, regression alarms, releases, pack settings, rollback and crash diagnosis. Keep private reports and captures out of public builds. [Western CI](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/ci.md) · [Bridge](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/the-dev-bridge.md) · [Soak](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/layout/the-soak.md)

## Connections to protect

These are proposed acceptance tests for any replacement. Some pieces already have tests in Western. Check them together as well.

| Change | What must still work |
| --- | --- |
| Damage a wall | Drawing, shadows, collision, bullet passage, sight, sound and light all use the same opening and material. A gap admits a ray before it admits a person. [Room light](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_room_light.gd) |
| Break a support | Furniture, people and attached items lose support once. Blocked paths update. A later wake cannot recreate the support. [Rubble](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_rubble_sleep.gd) |
| Leave town during trouble | Decide what runs fully, advances in coarse steps or waits. On return, reconcile fire, injuries, travel and witnesses once. Compare with staying nearby. |
| Interrupt an action | A held person, reserved seat, round of ammunition or payment has one owner. Cancellation releases the reservation and cannot duplicate or lose the item. |
| Sleep or reload | Compare a continuous run with a fresh process. Restore the building, people and clock before starting the next scene. [Next morning](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tests/test_no_justice_from_save.gd) |
| Edit an authored building | Reorder two boards, remove one and add one. Old damage follows the correct surviving board. An unknown ID produces a diagnostic and never silently damages a neighbour. |
| Start a bad build | A failed import, partial save or incompatible version leaves the previous usable save intact. A clean install can reproduce a reported failure using the build ID, seed and input trace. |

## Possible Western comparison

This is a separate proposal for Western if Sean chooses to revisit member storage inside Godot. SaltCreekEngine's current experiment uses the Occidental only.

**Start with a real wall from the [hotel specification](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/config/buildings/hotel.json).** Keep Godot responsible for drawing, physics queries and input. Let the Rust experiment own only the wall records and damage decisions. Run it beside the existing implementation before switching any gameplay over.

1. Export one wall with stable building and piece IDs, transforms, materials, supports, a window and a nearby prop. Record the Western revision, dimensions, coordinate conventions and seed. Confirm the undamaged wall matches.
2. Replay the same hit with the wall active and resting. Compare the struck ID, resulting opening, lost supports, pass-through queries and visible change. Check that an untouched neighbour stays intact.
3. Leave, return, save and restart. Compare the result with a continuous run. Then reorder the source pieces and repeat. Trial 01's vector index alone cannot identify a board across such an edit.
4. Repeat the saloon witness case in Western with the proposed storage enabled. Verify the same event reaches the right people exactly once. A later discovery must not reveal the shooter.
5. Only after those checks pass, scale to one furnished hotel and then repeated buildings. Compare the same scene, build mode, graphics settings, hardware and inputs. Record cold load, peak and settled process RAM, GPU memory, draw calls, slowest wake frame and 95th/99th percentile frame times over repeated runs. Separate headless numbers from rendered ones.

**Decision rule.** A faster wall that changes who saw the shot fails. If outcomes match, use the whole-building measurements to decide whether to keep the Rust change. If the cost sits in meshes, furnishings or lighting, address that measured cost first. [Town memory investigation](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/docs/reviews/2026-12-town-memory.md)

This proposal does not change the Western demo schedule or request a renderer rewrite.
