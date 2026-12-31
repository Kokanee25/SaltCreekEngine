# Occidental debris after launch

For the newer two-sided terrain tests and separate speed profile, see [Foundation contacts](FOUNDATIONS.md). This page preserves the earlier baseline.

**The contact comparison is still open.** The new native host reproduces the [Western 9079 structural results](WESTERN-SCALE.md), then advances rigid bodies through impact, sliding, rest and wake-up. Jolt runs inside the Rust benchmark without starting Godot. The original portable build still stops at fragment creation.

## Evidence

The private reference is the same Godot 4.7.2 Western corner release. A fresh Godot run collecting collision context reproduced all 159 original debris sample sequences exactly. The native code consumes the intact scene, damage commands and pre-break RNG state. Recorded trajectories, failures and launch observations are checked separately and never drive contacts.

| Check | Native result |
| --- | --- |
| Structural damage | Same 90 failures by ID and tick, same 2,038 lost supports and 159 launch states |
| Final sleep or freeze | 159/159 by tick 225. Western took until tick 286. |
| Complete sleep and wake history | 107/159 identical |
| Final position within 5 cm **and** orientation within 5° | 112/159 |
| Final centre displacement error | Median 0.92 mm, p95 42.0 cm, worst 2.23 m |
| Final orientation error | Median 0.13°, p95 92.05°, worst 164.20° |
| Position error across 2,978 observations | Median 8.76 mm, p95 30.38 cm, worst 2.23 m |
| Orientation error across observations | Median 1.24°, p95 77.19°, worst 179.60° |
| Absolute final sleep tick difference | Median 0 ticks, p95 145, worst 189 |

Samples are taken at first appearance, each recorded change of sleep state and every sixth tick while awake in Western. Final comparison uses the last recorded Western pose and the native pose at tick 660. The 5 cm / 5° bounds are diagnostic tolerances chosen for this experiment. The host reports `contact_parity=false` if any recorded pose or final pose exceeds either bound or any transition differs. An unsettled or missing piece fails validation. Exact replay between independent native copies is checked every tick outside the timer.

**Separate control.** An 8 kg block with a horizontal launch speed of 0.4 m/s fell from 2 m onto a flat floor. Both the clean Godot project and the native host first slept at tick 67. Across 181 observations the largest centre difference was below 0.00000005 m and the velocity difference below 0.00000024 m/s. This checks isolated contact, damping and sleep. It cannot establish parity for piles.

## Stress test

MINI S, Intel N100, Windows x64, one simulation thread, Rust 1.101.0 GNU release and LLVM-MinGW Clang 23.1.8, Jolt 5.5.0 as shipped with Godot 4.7.2. Headless at 60 fixed steps per simulated second. No graphics, browser, viewport or drawing buffer. [Full aggregate CSV](CONTACTS.csv) includes idle, projectile, forced removal, command and full-window times.

| Copies | Active | Peak process MiB | Impact worst ms | Corner mean ms | Corner p95 ms | Corner worst ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 173.81 | 0.625 | 3.092 | 11.072 | 14.017 |
| 5 | 1 | 173.84 | 0.763 | 3.140 | 11.177 | 16.487 |
| 5 | 5 | 173.84 | 5.646 | 15.709 | 55.811 | 62.163 |
| 20 | 1 | 215.70 | 0.710 | 3.066 | 10.695 | 26.043 |
| 20 | 20 | 239.05 | 13.169 | 64.195 | 226.738 | 284.404 |
| 50 | 1 | 499.96 | 0.645 | 3.091 | 10.919 | 14.984 |
| 50 | 50 | 557.20 | 34.748 | 152.971 | 541.152 | 684.204 |

These are diagnostic wall-clock timings. A successful run requires matching the physics and the budget. The 4 ms collapse target is exceeded with only one corner active. The earlier [launch-only result](WESTERN-SCALE.md) excluded these costs.

Three trials per case, fresh process per size, all buildings resident and stepped on each tick. Each building owns its own graph and Jolt world. All active means simultaneous identical commands in isolated worlds. There are no collisions between different copies. Corner times above include ticks 0–286 inclusive, using Western's last observed settling tick to avoid hiding work in the long quiet tail. The CSV also reports 0–82 and 0–660. Impact timing includes eight firing or flight steps per trial. The separate forced break measures launch only. The six shots detach nothing. Percentiles are nearest rank, pooled over three trials.

The timer excludes construction, JSON parsing and comparison. The process high-water mark includes these, native bodies, contact buffers, shared sequential scratch space and the single reference trajectory. The CSV model and state byte counts cover only the Rust structural records and launch data. There is no rendering or game frame measurement.

## What the test includes

- The 7,025 member boxes use the structural model's world transforms. An additional Western layer-one world query supplied 1,857 surrounding static shapes and a 65×65 terrain height field. Duplicate terrain hits are collapsed. The query contains only part of the surrounding valley. Rust removes each failed collider and creates boxes from its own splits.
- Linear cast continuous collision detection, 20 velocity and 8 position iterations, gravity, damping before integration, friction and restitution combination, margin, terrain diagonal and contact reduction follow the source settings. One single-threaded job system serves all worlds sequentially.
- Each break wakes debris within the member length plus two metres. Quiet checks sweep the local pile every half second. Recently disturbed areas delay forced rest. This approximates Western's global sleep manager. Full-world body allocation order, other dynamic objects, gameplay contact callbacks and the global work queue are absent.
- Jolt sorts constraints by a key involving body IDs. Independent world construction can change the solve order. The remaining error has not been isolated to a single cause. Compare contacts at the first divergent tick, including body and subshape IDs, before changing solver tolerances. Keep the original Western reference fixed.

## Reproduce

Use stable Rust, Python 3.10+ and a C++17 compiler. Supply the [pinned Godot source directory](https://github.com/godotengine/godot/tree/ed1daf0bf001b61586d9930840f2f1394092c079/thirdparty/jolt_physics). Jolt Physics is copyright Jorrit Rouwe, MIT. The build copies its licence beside the native library. On Windows use the GNU Rust toolchain and point `CXX` to LLVM-MinGW's clang++ without replacing Rust's linker. On Linux include `target/contact-run` in `LD_LIBRARY_PATH`.

```text
python tools/build_contacts.py <godot>/thirdparty/jolt_physics
python tools/compare_drop.py <godot-4.7.2-executable> target/contact-run/western_scale
```

The build runs a public block-drop smoke test. The optional second command compares that control to a local Godot installation. Use the .exe suffix on Windows. For the full private run, follow the [previous fixture instructions](WESTERN-SCALE.md#reproduction). Also capture the intact static world shapes with transforms, collision dimensions, materials and heights before the command.

```text
python tools/prepare_contacts.py <export>/members.json <context.json> <collisions.json>
target/contact-run/western_scale <export> 50 <pre-contact> <collisions.json>
```

Repeat for 1, 5, 20 and 50. Set `CHECK_ONLY=1` to run only the reference comparison. Public CI has no access to Western captures.
