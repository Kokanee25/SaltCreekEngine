# Crowd lab 01 · Visual memory

Does batching sight decisions save time once Godot has to pass data to Rust? This first experiment covers one observer's targets per call. It keeps Western's native sight geometry and moves the visual part of the observer's memory into Rust. The branch changes SaltCreekEngine only.

## Results

[Lab eb1b8b2](https://github.com/Kokanee25/SaltCreekEngine/commit/eb1b8b284b7c58072958ec16a063058f51b83eed) on a Debian 13 x86-64 cloud VM, AMD EPYC 9V74, five visible vCPUs with a four-CPU quota. Godot 4.7.2 official headless editor, Rust 1.101.0 release. All 631,584 state comparisons and 17,035 spotted and 14,949 lost signals matched. This includes self slots and unknown pairs. The test covers 136 looks per observer.

Each cell lists three trials in order, in milliseconds per sample. The last column compares the middle of the three medians for each arm.

| People | Looks | Western median | Rust batch median | Western p95 | Rust batch p95 | Median saved |
| ---: | ---: | --- | --- | --- | --- | ---: |
| 12 | 2 | 0.050, 0.051, 0.052 | 0.030, 0.031, 0.031 | 0.124, 0.103, 0.139 | 0.067, 0.062, 0.063 | 0.020 |
| 30 | 5 | 0.404, 0.401, 0.389 | 0.143, 0.141, 0.142 | 1.560, 1.696, 1.339 | 0.407, 0.368, 0.271 | 0.259 |
| 60 | 10 | 1.946, 2.594, 2.046 | 0.522, 0.618, 0.570 | 5.583, 8.631, 5.470 | 2.796, 3.346, 1.824 | 1.476 |

The advantage grew with the number of targets. With 12 people it saved only 20 microseconds per two looks. Tail times varied substantially on the VM. These results cannot predict frame times on Shadow or the outcome of a 12-person fight.

## What runs

The control uses Western main [702f431](https://github.com/Kokanee25/Western/commit/702f43121743cfdade7d721af5e282e5e99cd4e1). The runner checks the two source files against their hashes, then builds a temporary Godot project. Both arms use Western's [LookCore](https://github.com/Kokanee25/Western/blob/702f43121743cfdade7d721af5e282e5e99cd4e1/addons/saltcreek_native/src/look.rs). The control runs the original [Senses._look_native, _entry and _take_in](https://github.com/Kokanee25/Western/blob/702f43121743cfdade7d721af5e282e5e99cd4e1/src/people/senses.gd#L382-L451). No Western source, game assets or captures are shipped here.

- Each test crowd moves through a synthetic grid. Each sample gives one sixth of the observers a turn. Some turns stagger calm targets over three looks. Different speeds, poses, sight ranges, angles, cover and glass exercise both rounds of line requests. A deterministic substitute supplies visibility through obstacles and glare.
- Time includes checking which candidates the observer remembers, running LookCore, answering line requests, updating memory and emitting signals. The Rust arm also packs current IDs and world positions for the group, queries remembered flags and sends retained rows and visibility across the Godot boundary. Both use the same preselected candidates. The benchmark excludes placing people, gathering candidates, actual physics rays, hearing, AI, animation and drawing.
- Each observer owns a table keyed by instance ID. On a missed look the last seen time and position stay intact. A target already in mind accumulates the full interval between looks. Others get at most the current turn's allowance. The host must pass unique targets and forget departed IDs.
- Before timing, replay all 816 samples and compare each active observer's state against every grid slot, including empty entries. Check awareness, seen, counted time, last position, last time and remembered membership byte for byte, plus ordered spotted and lost signals. Readback is outside the timing runs.
- Each of three fresh trials alternates which arm runs first, warms up for 96 samples and times 720 paired samples with Godot's microsecond clock. Results are elapsed CPU-side time per group of looks. The game chooses its own observers per frame.

## Reproduce

Use stable Rust, Python 3.10+ and Godot 4.7.2 on Linux or Windows x86-64. Supply a read-only Western checkout at the revision above or a directory containing just the two linked files at their original paths. Run from the SaltCreekEngine root.

```sh
cargo test --locked --release --test crowd_senses
python3 tools/crowds/compare.py /path/to/Western --godot godot
```

The first command runs the portable tests for order, identity, loss, forgetting, skipped time and invalid input. The second builds a separate release GDExtension with the locked godot-rust 0.5.5 dependency. Changing either reference requires reviewing the extracted methods and updating their hashes. Keep generated projects and private captures out of Git.

## Integration status

Hold for a live comparison. The two implementations emit the same event sequence in this fixture. Western emits within its row loop, while Rust finishes the batch before the host emits events. A callback that reads another target or changes the scene could observe a difference. Test those callbacks, moving targets between observers, removal, hearing and the cost of brain queries before considering adoption.

Next replay a real saloon B fight with the actual observer schedule, line results and state consumers. Measure the full people cost and smooth runs out of 12 separately from the [60-person budget](https://github.com/Kokanee25/Western/issues/1784). The targets remain at least nine smooth fights and people under 4 ms on the intended hardware.
