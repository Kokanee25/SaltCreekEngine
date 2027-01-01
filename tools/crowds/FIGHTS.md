# Saloon B · What stalls the fight?

The [complete Rust surface test](CUTS.md) follows up on the split-only experiment below. Western tracks movement separately in [#2334](https://github.com/Kokanee25/Western/issues/2334).

## Seven nights in Western

Western runs 12 **fights**. Each starts in the valley's Occidental at night with a revolver, variant D, all fixes, three tactics and four seeds. The recorded room cast has 18 names in the December 31 cover 1 fight, plus the gang and player. This differs from the separate night crowd benchmark. Keep the 60-person sight experiment independent.

The [nightly workflow](https://github.com/Kokanee25/Western/blob/702f43121743cfdade7d721af5e282e5e99cd4e1/.github/workflows/nightly.yml) uses one headless job with wall-clock budgets, 60 fixed ticks/s and a yardstick before each fight. [Western's judge](https://github.com/Kokanee25/Western/blob/702f43121743cfdade7d721af5e282e5e99cd4e1/experiments/gunfight_lab/gate.py) takes the median of the 12 yardsticks and multiplies 43.077 ms by that median divided by 9.36 ms. It scores the measured game part of each of the eight longest wall frames. A fight can also fail if all eight wall times exceed the threshold and hide a possible slower game frame. Passing requires 9/12.

| Nightly on main | Revision | Gate ms | Passed | Leading timers on over-budget frames |
| --- | --- | ---: | ---: | --- |
| [Dec 26](https://github.com/Kokanee25/Western/actions/runs/51969920800) | d9d0afc9 | 45.66 | 9 | player 2, voxels 1 |
| [Dec 27](https://github.com/Kokanee25/Western/actions/runs/52135774316) | 18877bb3 | 48.21 | 11 | player 7 |
| [Dec 28](https://github.com/Kokanee25/Western/actions/runs/52374697867) | ba70bdb3 | 60.08 | 8 | player 6, ballistics 2, voxels 1 |
| [Dec 29](https://github.com/Kokanee25/Western/actions/runs/52572934847) | fd84c1d2 | 37.47 | 7 | player 2, ballistics 3, moments 2, settle queue 1 |
| [Dec 30](https://github.com/Kokanee25/Western/actions/runs/52797748550) | 8bc61cf7 | 60.15 | 12 | none |
| [Dec 31](https://github.com/Kokanee25/Western/actions/runs/53006472691/job/164125377968) | 6213905a | 48.37 | 7 | player 4, voxels 2, ballistics 1 |
| [Jan 1](https://github.com/Kokanee25/Western/actions/runs/53173247838/job/164660000672) | 702f4312 | 60.02 | 10 | player 1, voxels 1 |

The **player** timer led 22 of 36 over-budget frames across 84 fights. Twenty came from cover seed 1 and two from cover seed 3. The timer combines movement, wounds and active brawling. Neither the timer nor a nearby line of dialogue can identify the cause on its own. Different machines, revisions and wall-clock decisions rule out treating these nights as paired trials.

The closest player track samples for those 20 cover 1 frames fall within a **0.40 × 1.65 m patch by the west wall**, based on the lot in Western’s [valley configuration](https://github.com/Kokanee25/Western/blob/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa/config/valley.json#L286). This rectangle was fitted after seeing the failures. It also contains one of the two cover 3 player overruns, none of the 14 other overruns and 11 of the 636 within-budget samples. These are nearest half-second track entries among the eight longest frames per fight. They identify a place to reproduce a stall and cannot establish the player's exact pose or cause.

On those 36 frames, the body timer appeared in the top eight every time and peaked at 4.14 ms. The physics step peaked at 2.42 ms. Senses appeared 29 times and peaked at 2.83 ms in those samples. Skeleton appeared 12 times with a 0.91 ms peak, faces 14 times with a 0.86 ms peak. No separate speech or pose timer led a failure. The frame lists alone cannot rule out work nested under another timer. The single largest timer was voxels at 135.64 ms on December 28. The player led more frames and accounted for the largest sum of frame overruns grouped by leader.

On December 31 (GitHub Linux, four AMD EPYC 9V74 cores) four player spikes of 41.31–59.21 ms all belonged to **one** failed fight. The other failures were cover 3 and push 3 (voxels led), cover 4 (ballistics led), and hold 3 (all eight frames above the wall threshold, none above it for measured game work). Even removing every player spike could recover at most one of the two missing passes. January 1 used four Intel Xeon Platinum 8573C cores. Its 10/12 was already on Western before this experiment.

Run `python3 tools/crowds/fight_report.py WESTERN ARCHIVE.zip ...` on the original `saloon-b-fights` artifacts. It calls the trusted checkout's gate directly and rejects incomplete matrices. Timers can overlap and idle work can straddle frame boundaries. The leading timer is an investigation lead. The excess printed beside it is the frame's excess, normalized by the machine scale.

## Local cover seed 1

The lab ran the actual gunfight scene twice to completion in a private copy of Western 8cafb09. Both runs used Godot 4.7.2 headless, the release Rust plugin and its stock Jolt physics on Debian 13, AMD EPYC 9V74, five vCPUs with a four-CPU quota. Rust 1.101.0. These were the first complete runs with assets and scripts present. Discard earlier setup attempts with missing resources. The second run included substantial concurrent slowdowns across independent timers. Changing wall-clock budgets can change outcomes even with the same seed.

| Run | End | Yardstick | Player peak | Voxel peak (cut) | Ballistics peak (hit person) |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Dead at 10.58 s | 22.90 | 22.80 | 80.66 (69.53) | 62.84 (48.73) |
| 2 | Down at 56.03 s | 24.59 | 285.65 | 140.00 (137.05) | 93.90 (75.64) |

All costs in ms. Columns show independent maxima. In the shorter fight the player peak included 21.96 ms of wounds. In the longer one, at 49.83 s, the wall frame took 663.55 ms. Locomotion took 212.07 ms including 109.82 ms in move-and-slide, and wounds another 73.57 ms. No active brawl led those frames. The recorded player peaks have different causes. One search for a gap took 1.21 ms at 7.27 s on run 2. The first run had pairing enabled for gap searches but never invoked one. Wall time alone cannot separate scheduling delays from CPU work.

The full local frame lists were much noisier than the nightly. Run 1's worst measured frame was 546.75 ms at 6.07 s, with 65.63 ms in bodies and 56.06 ms in parallel preparation (236.50 ms summed across workers). In run 2 the worst was 783.37 ms at 50.22 s, with 489.27 ms in bodies. Several unrelated timers rose together. Bodies never exceeded 4.14 ms on the 36 nightly overruns. The lab prioritizes spikes that also occurred on the nightly runners. The local runs include extra timing calls and log output. Neither is a gate score.

On the better run the largest of the three instrumented spikes came from cutting the surface of a shot member. That work also dominated the second run's peak voxel frame. This is the first target. The first through-person shot at 0.92 s was expensive on both runs too.

## Paired results and handoff

[Lab 1bb430d](https://github.com/Kokanee25/SaltCreekEngine/commit/1bb430d77a271ba41e1e3b76a39b748674d3b348), same machine and Western revision. One further complete cover 1 fight ended in a lull at 66.05 s. The yardstick read 15.777 ms. The table uses **best of three for each arm on each input**. Each median is over these best times. Totals add these best times across inputs and do not represent a frame. The two mesh rows overlap.

| Stage | Inputs | Western median ms | Candidate median ms | Western total ms | Candidate total ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cut surface, including host work | 16 | 13.945 | 5.862 | 318.897 | 103.842 |
| Split planes alone, replay | 16 | 7.191 | 0.146 | 163.734 | 3.736 |
| Live player gap search | 1 | 1.414 | 1.466 | 1.414 | 1.466 |
| Reconstructed searches | 36 | 49.158 | 47.757 | 1721.632 | 1705.882 |

**Ready for a controlled Western trial.** Move only the ordered plane batch into the native plugin behind an opt-in switch. Keep the script fallback. Rust was faster on all 16 surfaces with byte-identical output on all six calls per surface. On Western's slowest surface, the three Western times were 77.982, 59.811 and 58.701 ms. Rust took 17.495, 19.534 and 18.585 ms. That saves 41.206 ms on this input. Intermediate results matched on all 16 replays covering 193 planes, 16,333 resulting vertices, 87,420 indices and 382,000 channel floats. The host still owns clipping decisions about the surviving wood, materials and collision. No visual verdict was made.

**Hold the contact change.** All 37 route comparisons matched, including the chosen side and last contact normal. Reuse cut the reconstructed overlap reads from 11,899 to 6,118 per pass, while the number of movement checks stayed the same. Only four reconstructed searches found a path. The other 32 needed 282–459 movement checks each, with a 55.012 ms baseline median. Reuse reduced that median to 51.199 ms but the worst best time rose from 74.293 to 106.297 ms. In the one live search, 15 checks found a path and saving six overlap reads did not help. There is no reliable win here.

**Next test.** Instrument a live cover run that actually reaches the west wall and count the sweeps on its failed searches. Test distributing long searches over ticks, invalidating on movement or world changes and rechecking a route before use. Check for delayed reactions and changed routes. Separately run all 12 fights without probes or paired calls on both sides of the mesh switch. Repeat whole matrices on the same revision and machine. Keep the 9/12 gate unchanged. No score improvement or 4 ms people budget has been established.

The two control processes reached Western's five-second shutdown watchdog. The paired run acknowledged quit, then Godot reported 237 leaked ObjectDB instances and 13 resources still in use. Their origin is unresolved. The reader surfaces these exit diagnostics as warnings only after a successful quit acknowledgement. It rejects earlier errors and any script errors.

## Reproduce the local profile

Use a complete Linux checkout of [Western 8cafb09](https://github.com/Kokanee25/Western/commit/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa), Godot 4.7.2, Python 3.10+ and the matching release plugin in `addons/saltcreek_native/bin`. Set `western`, `scratch`, `paired` and `dec31_archive` to absolute paths for the trusted checkout, two new private directories outside both repositories and the December 31 artifact. Keep its game files, logs and individual records local.

```sh
lab="$PWD/tools/crowds"
python3 "$lab/fight_probe.py" "$western" "$scratch" --raw-texture
cd "$scratch"
godot --headless --import
export GODOT=godot
set -- --scenarios=saloon_b --hours=night --weapons=revolver --styles=cover \
  --variant=D --seeds=1 --fixes=all --jobs=1 --wallclock --yardstick
python3 experiments/gunfight_lab/run.py "$@" --out=build/control
python3 "$lab/profile_report.py" --western "$western" build/control

# Use another fresh scratch directory for paired trials.
python3 "$lab/fight_probe.py" "$western" "$paired" --raw-texture --paired-surfaces
cd "$paired"
godot --headless --import
python3 "$lab/gap_cases.py" "$dec31_archive" "$paired"
mkdir planes
GF_CAPTURE_SPLITS="$PWD/planes" GF_GAP_TRIAL=paired python3 experiments/gunfight_lab/run.py "$@" --out=build/pairs
python3 "$lab/profile_report.py" build/pairs --require surface --require reconstructed
python3 "$lab/split_replay.py" "$western" planes
```

The runner reuses existing results, so choose fresh output directories each time. The probe script verifies the source lines against the pinned commit, adds nested timers to the scratch copy and leaves Western untouched. The headless test used uncompressed texture imports for GPU-compressed assets to avoid mobile texture encoding. Omit `--raw-texture` for the original import settings.

The control logs a frame when player, voxels or ballistics costs at least 2 ms. Nested timers are inclusive. Read the breakdown of a single frame, never the sum of parent and child. In paired mode each search repeats three times per arm inside one physics callback, alternating order. The comparison restores the initial wall normal and direction before every search, compares path coordinates, chosen side and final normal as bytes, checks query counts and returns the first reference result. Use the lowest time in each arm at each position. The extra searches inflate wall times, so these frames cannot be scored as normal gameplay.

### What the probes measure

- `--paired-surfaces` compares [Western’s subdivision and channel handling](https://github.com/Kokanee25/Western/blob/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa/src/structures/carved_skin.gd#L157-L399) to [the Rust batch](src/planes.rs) on every cut surface during the fight. Only the loop over split planes changes. The host still selects planes, checks for remaining wood, remaps vertices and builds the output channels. Each arm runs three times in alternating order on the same inputs. The timer includes preparing and sending planes, the native call and returning packed arrays. It excludes the caller's bounding boxes, masks, mesh upload, collision work, byte checks and capture. The game takes Western's first result.
- The output check compares Godot’s serialized array for every run, including index order, normals, tangents, UVs, colors and any custom channels present. The optional capture makes a seventh call outside the pair to save the intermediate arrays. The standalone replay checks both arms against those exact intermediate bytes, using the original ordered planes and Rust release build. It times subdivision alone. Never add that time to the surface time.
- `gap_cases.py` reads the six cover 1 frames over 30 ms of player time from the December 31 archive, including two below the gate. It takes the closest recorded X and Z per frame, retaining repeat positions. After Western has collected the result, the probe uses the final player's height and collider and the scene's final Jolt state. It tries west and ±0.25 radians from west, at the normal 0.9 m and extended 1.35 m search widths. These 36 reconstructed searches test contact reuse in a real room. They cannot recover the original motion, door, debris or NPC state. The report keeps them separate from any search made during gameplay.
- The contact experiment only reuses the initial overlap list at identical transforms in a single search. Each sweep gets its own list to append exclusions. It still performs all the motion tests. The game keeps the reference route. Disable live pairing by omitting `GF_GAP_TRIAL`. Omit the generated cases file to skip the staged searches.

Keep the source checkout trusted. The scripts run the checked-out lab and gate, with the runner's developer bridge bound to loopback. Use separate output directories and keep all raw captures outside both repositories.
