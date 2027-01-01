# Crowds · Sight, hearing and the first reaction

## Ready to bring across together

Hand [sight](README.md) and hearing to Western as **one opt-in comparison**. Keep the current game path available. A match here supports testing the pair in the plugin. It cannot establish a frame-time win or the nightly 9/12 target.

1. In `addons/saltcreek_native`, bring [memory.rs](src/memory.rs), [hearing.rs](src/hearing.rs), the `SightBatch` part of [lib.rs](src/lib.rs) and [EarBatch](src/listeners.rs). Reuse the existing extension entry point and LookCore. Leave fight geometry, player movement and the lab probes out.
2. Give each Senses one sight table. The existing look calls `minded`, runs Western's candidate and ray passes, then passes retained rows to `observe`. Positive slot + 1 means spotted, negative means lost. Forget departed instance IDs. Keep a single view of visual and heard memory for `sees`, `last_known`, `since_known` and brain queries. The lab's `inspect_pair` is test readback.
3. For **one** Events.noise, Senses supplies listener eyes, ear counts (−1 for skipped listeners), the original WORLD ray hits (INF for clear), position, loudness and fuse flag to `listen`. Keep self, consciousness, tree, distance and source exclusion checks before issuing any ray. A result of −2 skips the ray, −1 means muffled, and zero or more is the localization radius. Commit successes in connection order. Wake, take exactly two draws from that listener's Godot RNG, resolve identity using sight or the immediate in-view test, write the named memory or the last eight anonymous sounds, then emit heard synchronously. Preserve separate reaction RNGs.
4. OutlawBrain retains its guards, target, crew and mood. Use `plausible` for the distance test and `alert` for the choice. Apply the existing note, fear, fright and startled effects in place. CivilianBrain dispatches heard shots and blasts as usual, including news and its own fear. In Reaction.sense, call `sense` for **every** stimulus with the current table entry, stage, fear, nerve, shaken flag and shot revelation. One EarBatch per world owns the shared first-free-tick schedule. Seed existing claims once on switchover. Reset only between worlds. A positive result reserves a start, zero holds, −1 replaces and −2 looks again. On each actual START step, `start` returns wait, look or look with bark. Keep the pose, attention, dialogue and later LOOK/ACT logic in Western.
5. Compare both paths before enabling either. Assert the same ray requests, RNG states, named and anonymous memory, spotted/lost/heard order and payload, alert choice, fear, reserved ticks, actual ticks and barks. Include sleeping listeners, simultaneous shots, a shooter appearing mid-reaction, occlusion, deafness and disappearing bodies. Verify reentrant callbacks that read or change the next listener or sight row. Split batches or fall back to immediate evaluation where those callbacks can invalidate a snapshot. Check reload and verbose quit. Then time the pair on the same full 12-fight runs and 60-person crowd, including rays and brain queries. Report people against 4 ms and smooth runs against 9/12 separately.

## Results

**Exact on this trace. Hearing alone cost more through the Godot boundary.** On the final clean run, 49 noises produced 1,064 listener checks and 736 heard events. All matched, including positions, identity given the visibility observation and RNG state. All 40 anonymous outlaw decisions and 238 civilian stimuli matched. Across 435 START polls, the same 20 listeners' turns began in the same order on the same physics ticks.

Three outlaws and nine civilians were present for 43 noises across 34 ticks in the fixed-size replay. At 12 listeners the replay matched 491 ordered records and 8,868 listener states. At 60 it matched 2,458 records and 44,340 states. The separate sight rerun passed 631,584 state comparisons, 17,035 spotted and 14,949 lost signals.

Best of three, milliseconds per tick, on the AMD EPYC 9V74 cloud VM. Each row gives both arms the same inputs. The last columns show the largest of the best times. They are not worst-case guarantees.

| People | Tick | Samples | Western median | Rust median | Western p95 | Rust p95 | Western max | Rust max |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 12 | Noise | 680 | 0.040 | 0.045 | 0.108 | 0.122 | 0.195 | 0.321 |
| 12 | Only pending starts | 380 | 0.005 | 0.005 | 0.012 | 0.011 | 0.015 | 0.013 |
| 60 | Noise | 680 | 0.230 | 0.257 | 0.600 | 0.678 | 1.550 | 2.414 |
| 60 | Only pending starts | 1,020 | 0.018 | 0.019 | 0.025 | 0.027 | 0.038 | 0.049 |

The extra median cost on noise ticks was 5 µs at 12 and 27 µs at 60. Sight and hearing use different workloads and clocks. Adding the sight savings to these costs would give a misleading estimate of the pair's effect on a frame.

## Evidence

The source is [Western 8cafb09](https://github.com/Kokanee25/Western/tree/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa). The private copy ran the saloon B night fight, studio bodies, D, revolver, cover seed 3, fixes on, 12-second cap. Capture and timing are separate.

- **Game trace.** Read every callback in order. Recompute audibility and localization from Western's eye, first wall hit, hearing loss and incoming RNG state. Compare the emitted point, identity given Western's visibility, and final RNG state. Check anonymous outlaw decisions using the game's target and crew observations. Compare each civilian stimulus with its input state, carrying the shared reservation table across callbacks. Check actual START to LOOK transitions against the ordered list of polls that became due.
- **Stateful replay.** Load the pinned methods into a temporary project. Keep the outlaws and fill twelve slots with the civilians who heard the most, breaking ties by ID. Preserve listener order on the noises with all twelve present. Repeat that group five times for 60 independent listeners. Each arm runs from fresh seeded state. The fixture supplies observations, body positions from eye height, nerve, crew and target history. It skips every fifth poll per listener and stops each reaction at LOOK. Compare ordered signals and response records plus serialized state after every tick. The separate crossover test feeds real SightBatch changes into hearing while a shooter appears and disappears.
- **Timing.** Debian 13 Linux x86-64 cloud VM, AMD EPYC 9V74, five visible vCPUs, quota four. Godot 4.7.2 official headless editor, Rust 1.101.0 release. Three trials with one warmup and 20 paired replays each. Alternate arm order. Take the minimum elapsed time across the three trials for each matching repetition and tick. Use Godot's microsecond clock. Include packing, native calls, callbacks, RNG, memory and START polling. Exclude setup, state checks, real ray casts, later actions, rendering and the rest of the fight. The 60-person case is scaled replay data.

## Shutdown

The initial full game reported 232 leaked objects and 13 resources. The lab now breaks town helper cycles and terrain parent links at final deletion. That removed the retained scripts and terrain blocks. Twenty zero-count objects remained in one run. An isolated test loading the same six train recordings on a worker left six objects at quit. Loading them on the main thread left zero. The private fixture warms blast and train recordings synchronously before the fight. This changes startup cost. The timed replay excludes startup.

The final verbose saloon B run exited with zero leak reports and zero resources reported in use. The watchdog stood down at 3.52 seconds. Keep the extended watchdog for diagnosis. A successful bridge response alone is insufficient. Both the trace reader and replay reject Godot errors and leak diagnostics. The fixes live in [the private copy generator](ear_capture.py). Western itself is unchanged.

## Reproduce

Use a complete Linux checkout of the pinned commit and its built release plugin as in [the profile](FIGHTS.md#reproduce-the-local-profile). Set `western`, `scratch` and `out` to absolute paths. Use new private directories outside the repositories. The capture uses Western's local test bridge. Only the disposable copy gets probes.

```sh
lab="$PWD/tools/crowds"
cargo test --locked --release --test crowd_hearing --test crowd_senses
python3 "$lab/compare.py" "$western"
python3 "$lab/fight_probe.py" "$western" "$scratch" --raw-texture --capture-hearing
cd "$scratch"
godot --headless --import
printf '%s\n' '#!/bin/sh' 'exec godot --verbose "$@"' > godot-verbose
chmod +x godot-verbose
GODOT="$scratch/godot-verbose" python3 experiments/gunfight_lab/run.py \
  --scenarios=saloon_b --hours=night --weapons=revolver --styles=cover \
  --variant=D --seeds=3 --fixes=all --jobs=1 --wallclock --max=12 \
  --game-args=--quit-watchdog=60 --out="$out"
python3 "$lab/hear.py" "$western" "$out"/logs/*.log
```

The game can produce a different tape on a new run. Reuse the same private log for both arms. The runner extracts only the reviewed methods from Git at the pinned commit. No game code or traces ship here.
