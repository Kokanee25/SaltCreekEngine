# Direction

Where each lab stands, kept by the director. SaltCreekEngine is a research lab for Salt Creek ([Western #2320](https://github.com/Kokanee25/Western/issues/2320)): 90% lab work, 10% standalone engine. Salt Creek stays in Godot. Nobody from the labs edits Western; Claude brings a finished result in through `addons/saltcreek_native`.

Two labs run: **Lighting** and **Crowds**. Everything else waits for Sean. The task checklist stays in [NEXT.md](NEXT.md).

Last checked: 1 January 2027, against lighting `4f67faf`, crowds `e9308c5`, Western main `8cafb09`.

## Rules for every lab

- One lab per session, one branch, one current PR. Merged branches deleted.
- Numbers for every change, with the machine named. The N100 mini PC and cloud VMs are for diagnosis. Only the Shadow PC decides gaming performance.
- Done means matched against Western, measured, and a short "ready to bring across" note. Code written is not done.
- No new experiments, renderers, materials or art outside the brief. Art belongs to Western.
- No code copied from other engines or samples. Ideas cited, licences credited. No paid GPU without Sean's OK.

## Lighting

Branch `lighting/occidental-adaptive`, [PR #41](https://github.com/Kokanee25/SaltCreekEngine/pull/41) (open, checks green). Lighting 01–10 done.

**Sean's conditions.** An experiment, never a second lighting system in Western. One room: the Occidental's bar room, by day and by lamplight, with boards shot out. Realism first. It comes into the game only if it beats Western's lighting on the same cameras.

**The gate (Lighting 11), before any more tuning.**

1. The same cameras against Western main with RoomLight and the recent light pass on, at the same exposure.
2. A Windows build Sean runs on the Shadow PC with ms per frame on screen: probes, trace, and the update after a board breaks.

Target on the Shadow PC: the whole lighting system within about 4 ms with the room intact, and no frame over about 8 ms when a board breaks.

**Where it stands: the gate build exists; the Shadow PC run is outstanding.** Lighting 11 (`4f67faf`, checks green) compares Western main `8cafb09` (build 9283, RoomLight on) with the same game plus the Lighting 09 lab, over four passes: day and lamplight, each with and without the lab, with two forced board breaks. See the [gate procedure](https://github.com/Kokanee25/SaltCreekEngine/blob/4f67faf133f92cdd78ebe7f556e865961c0ca6a9/tools/occidental/gate/README.md).

| Extra cost of the lab (mini PC, diagnosis only, not a verdict) | Measured | Target (Shadow) |
| --- | ---: | ---: |
| Room intact, average | 169 ms | about 4 ms |
| CPU rebuild per board break | 338–377 ms | inside about 8 ms |
| All lighting work on a break, estimate | 813–835 ms | about 8 ms |

What the report leaves out:

- The mini PC numbers above decide nothing. It is a word-processor-level machine (Sean, 1 January 2027) and is no judge of speed. They only show where the time goes: a rebuild on the processor after each break, as well as the graphics work. The Shadow PC run is the only verdict.
- "Lamplight" compares Western's lamps with Western's lamps. The lab adds no lamp bounce; at night it only adds its sky response with the sun off. The lab has not yet lit the room by lamp.
- Two breaks are tested (siding and lining), not the wider breach.
- The N100 run was 40 frames, with 16 intact frames per arm. It is a diagnostic only.
- The Lighting 09–10 raw timings are still not in the repo. Seven texture leaks remain at shutdown in both arms.

**Last decision (1 January 2027).** Everything frozen until the Shadow report. Timing is read first. The blind picture review is only worth Sean's time if the timing is close.

**Verdict rule, set before the numbers arrive.** Pause the lab if the extra intact cost is over about 8 ms, or any break frame costs over about 16 ms more than Western (twice each target). Continue only if both are within target or close to it.

**Next step.** Sean runs `Lighting11.exe` on the Shadow PC and sends `Lighting11.json`.

Housekeeping, still open: delete the four merged `lighting/occidental-*` branches and `fix/collapse-parity` (none is ahead of main). The glass, whiskey and counter studies stay parked.

## Crowds

Branch `chatgpt/crowd-senses` (checks green). **No PR is open for it**, and it is based on main from before PRs #38–#40.

**The goal it serves.** Saloon B's 12-man fight smooth in 9 of 12 nightly runs, the people row under 4.0 ms, and the 60-man crowd affordable.

**Gate for bringing across.** Sight and hearing together (Sean's call), each matched exactly with Western, measured, with a "ready to bring across" note. The surface cut goes across only if [Western #2334](https://github.com/Kokanee25/Western/issues/2334) asks for it. No movement in Rust unless #2334 asks.

**Where it stands: sight matched, hearing not started.**

| Piece | Match with Western | Measured (cloud VM, EPYC 9V74) | State |
| --- | --- | --- | --- |
| Sight, batched | 631,584 states and all signals | 60 men: 2.05 to 0.57 ms median. 12 men: 0.051 to 0.031 ms | Held for hearing |
| Hearing and reactions | Not started | None | Next |
| Surface cut | 14 surfaces byte for byte | Median 12.8 to 0.17 ms. Worst single call 115.7 to 5.3 ms | Parked for #2334 |
| Fight analysis | 84 nightly fights read | Player timer led 22 of 36 over-budget frames | Done |

Sources: [README.md](https://github.com/Kokanee25/SaltCreekEngine/blob/e9308c58c918b504d2699484275b79f7dedb59af/tools/crowds/README.md), [FIGHTS.md](https://github.com/Kokanee25/SaltCreekEngine/blob/e9308c58c918b504d2699484275b79f7dedb59af/tools/crowds/FIGHTS.md), [CUTS.md](https://github.com/Kokanee25/SaltCreekEngine/blob/e9308c58c918b504d2699484275b79f7dedb59af/tools/crowds/CUTS.md).

What the reports leave out:

- Every number is a shared cloud VM. Nothing is measured on the Shadow PC, and no fight score or people-row figure has moved.
- The surface cut is newer and much faster than the first figure (5.9 ms median, 17.5 worst), which timed an earlier split-only version. It rests on 14 surfaces from two fights, and 4 of 126 calls went over 3 ms.
- The lab calls the cut "ready for a Western trial" twice. That call is Western #2334's. It has not been timed for a whole hit or through the 12-fight gate.
- The sight batch emits its signals after the batch, where Western emits inside its loop. A callback that reads another target could see a difference. This has to be tested before sight goes across.
- FIGHTS.md proposes more work on the player's gap search. That is movement and is out of the brief.
- Six of the branch's eight commits are fights and surfaces, on a branch named for senses. The raw results are not in the repo.

**Last decision.** Park surfaces and movement. Hearing is next, then reactions, then the sight-and-hearing note.

**Next step.** Open a PR, bring the branch up to main, and match Western's hearing exactly in the existing fixture at 12, 30 and 60 people.

## Backlog

None starts until Sean says so. When a running lab finishes or pauses, the next comes from this list in order. Same rules for each: matched against Western, measured on the right machine, a "ready to bring across" note, then Claude brings it in.

1. **The collapse.** Match Western's collapse that runs to its end (Western #2329 merged; compare against main after #2330 lands). Close the three known differences (impact damage, timing, the hotel's one member) and say what caused each.
2. **Sagging wood and nails** (Sean wants this in the slice). The Occidental's real porch and gallery from Western's data: bending under a man, a crowd and a horse; nails letting go in steps; a shot post; the sag saved. Builds on `flex.rs` and PR #35.
3. **Posing the bodies.** Skip unchanged bones, fewer bones for distant men, the pose maths in Rust. Measured in saloon B's fight and the 60-man crowd.
4. **Furniture and props as packed data.** No node or mesh per piece until it is touched.
5. **Fire.** Spread, char and weakening matched to Western's rules: a street on fire inside 2.0 ms, reading resting buildings without waking them.
6. **Bullets through the world.** Penetration, ricochets and hits matched to Western. Includes the surface cut if #2334 has not settled it.
7. **A man's whole tick** (Western #1784). Deciding, routines and speech look-ups, people under 4.0 ms with 60 in a room.
8. **The cloth solver.** Its own lab when Sean calls it.
9. **Buildings prepared before play.** Members, loads and analysis worked out ahead and loaded ready-made.
10. **Sound through walls.** Ties to the crowds lab's hearing.
11. **Ropes and reins.**
12. **Water.**

### Speed experiments

Added 1 January 2027. They come after the two running labs, and Sean picks when. They sit beside the numbered list and have no fixed place in its order.

- **A. Drawing many boards as a few batches** ([Western #2220](https://github.com/Kokanee25/Western/issues/2220), part B). Western's Claude session does part A (occluders, materials, lamp shadows) in Godot itself. The lab prototypes only part B's hard piece: thousands of boards drawn as a few batches per room and material, and one shot board taken out of its batch in the same frame without waking its neighbours. For MultiMesh, swap the last instance into its slot and lower the visible count. For merged meshes, collapse its vertex range. Shadows too. Measured against Western's batches, then handed to part B.
- **B. First-time hitches.** Stalls the first time something happens: the outlaws' first move in the valley gunfight (about 120 ms, [Western #926](https://github.com/Kokanee25/Western/issues/926)), the first shot through a person in saloon B's fight, and shaders compiling when something is first drawn. Find the cause of each in Western's own traces and prototype the fix: warming up before play without a loading screen, and spreading one-off searches over frames.
- **C. The engine's own share.** About 1.1 ms of every frame in saloon B is Godot's own work that no Western timer covers ([Western #2159](https://github.com/Kokanee25/Western/issues/2159)). Find what it is (node callbacks, transform updates, signals across tens of thousands of nodes) and what would cut it.

**Not for the lab:** the render thread. Sean tests that himself by launching Western with `--render-thread separate` on the Shadow PC ([Western #1783](https://github.com/Kokanee25/Western/issues/1783)). The lighting lab is not a speed experiment: it costs time rather than saving it.

**Parked until Sean says:** the standalone engine and native runtime (kept at 10%), the Vulkan path tracer and CPU renderer (references for the lighting lab only), the glass, whiskey and counter studies, and balcony PR #35 until lab 2 starts.
