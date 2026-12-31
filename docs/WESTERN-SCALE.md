# The Occidental, from impact to fragment release

Western build 9079, Godot 4.7.2, 31 December 2026. Rust independently reproduced the member failures and fragment launches. Following debris through contact and sleep is still open. The measurements stop at launch.

**50 independent copies** held 351,250 members and 2,193,200 bearings. In the final run, with one building taking damage, the worst impact tick took **0.661 ms** and the worst corner tick **1.387 ms**. With all 50 taking identical damage simultaneously those rose to **33.469 ms** and **68.784 ms**. Even five simultaneous releases exceeded the 4 ms budget. Keep rendering on hold.

## What matched

The [headless Rust simulation](../simulation/src/western/mod.rs) reads intact members, local box colliders, material parameters and the directed contact graph. The input also supplies the scene transform, post-construction random state, aim rays and anchor IDs. The [host](../simulation/examples/western_scale.rs) compares independently calculated outcomes with separate Western captures. No recorded failure list or trajectory drives the simulation.

| Test | Result |
| --- | --- |
| Intact | 7,025 distinct source IDs, 43,864 bearings checked against the reverse lists, 210 grounded members in the export. Ground reaction 2,349,699.24 N. Largest per-member force difference 0.00000317 N. Utilisation difference below 0.000001. |
| Six shots | 14 impact IDs and observation ticks matched. Eight through, six stopped, zero detachments or support losses. Entry and terminal point within 0.01 mm, energy within 0.02 J. |
| Corner on fresh copy | Release 25 specified anchors, then 65 further failures. Exact failure IDs per tick through tick 660. Last at tick 82. Same 2,038 directed bearing losses. |
| Fragment creation | All 159 matched by source, creation tick and dimensions within 0.01 mm. Compared mass, position, rotation matrix, linear and angular velocity against a second pre-contact capture. Absolute errors below 0.0001 in kg, m, matrix components, m/s and rad/s respectively. |
| Sensitivity | Reversing the member rows passed. Altering one expected impact ID or one failure tick in disposable copies independently stopped the run before timings. |

The solver routes weight down the support graph, resolves bending, bearing reactions, joint uplift, compression and buckling, then redistributes loads after damage. The queue reproduces Western's immediate round and 64 queued rounds for this case. The corner still reported changed members awaiting settlement at tick 660 in Godot. Its debris had slept or frozen by tick 286. Rust emits launch records and does no subsequent rigid-body integration. No complete wall fall or stable final state is inferred.

The replay uses a circular bore approximation to section loss and checks existing through holes. It does not reproduce voxel spall, missing wood volume, fragment contacts or arbitrary repeated fire. The isolated single-projectile query covers these materials and angles. The six shots did not knock a board out in Western. A separate **forced break** of the first target checks removal and lost supports without attributing it to the ammunition.

## Time and memory

MINI S, Intel N100, Windows x64, Rust 1.101.0 GNU release, one simulation thread, 60 Hz fixed steps. Intel UHD idle for this test. Headless CPU only, no graphics API, browser, viewport or drawing buffer. Three trials per case, fresh process per town size. Times in ms for the **whole town** per tick. Each triple gives mean / p95 / worst. [All samples summarised in ns and bytes](WESTERN-SCALE.csv).

| Copies | Active | Impact ticks | Corner ticks 0–82 | Forced break worst |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 0.379 / 0.603 / 0.646 | 0.170 / 0.381 / 2.153 | 0.320 |
| 5 | 1 | 0.386 / 0.629 / 0.636 | 0.165 / 0.332 / 1.345 | 0.399 |
| 5 | 5 | 2.183 / 3.141 / 3.314 | 0.978 / 1.975 / 6.929 | 1.849 |
| 20 | 1 | 0.410 / 0.725 / 0.750 | 0.157 / 0.317 / 1.372 | 0.422 |
| 20 | 20 | 9.151 / 15.552 / 17.616 | 3.909 / 7.458 / 25.303 | 6.774 |
| 50 | 1 | 0.379 / 0.593 / 0.661 | 0.156 / 0.305 / 1.387 | 0.348 |
| 50 | 50 | 21.912 / 32.546 / 33.469 | 10.452 / 22.368 / 68.784 | 17.849 |

| Copies | Members | Model + state MiB, all active | Peak process MiB | Intact p95 ms |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 7,025 | 5.55 | 173.29 | 0.0001 |
| 5 | 35,125 | 27.77 | 173.20 | 0.0001 |
| 20 | 140,500 | 111.06 | 173.32 | 0.0003 |
| 50 | 351,250 | 277.65 | 313.86 | 0.0005 |

Each copy owns its geometry, ID strings, contact lists, graph, transmitted forces and damage state. No shared blueprint discount. One intact copy uses 5,157,923 bytes for the building and 632,120 bytes of state. With all corners released, retained model and state average 829 bytes per member. Counts include vector capacities and exclude allocator overhead, transient work and the host. Process high-water includes those costs, the JSON importer and verification. The import peak dominates the smaller runs. No meshes, textures, GPU buffers, characters or town interactions. This cannot establish savings against a complete Godot process.

Every copy receives each tick. Sleeping copies skip solving. Intact uses 600 idle ticks per trial and is close to clock resolution. Shot timing selects only the eight firing or flight ticks from 246 steps. Corner timing includes the command and all ticks through the last break. The CSV also isolates the release command and reports all 661 steps so the idle tail is visible. Forced break has three observations. Setup, initial load solve, file access and comparisons are outside the timer. Every active copy is checked afterwards. Percentiles use nearest rank on pooled observations. The 1 ms impact and 4 ms corner targets held with one active copy in this run. An earlier development run saw a 22.69 ms single-copy corner outlier. These are wall-clock observations without a hard latency guarantee.

## Reproduction

Run `cargo test --release --locked -p saltcreek-sim --lib` for the public synthetic cases. The full comparison requires the owner's [private export](OCCIDENTAL-EXPORT.md). Use its verified build 9079 data and a separate pre-contact capture directory. In the same deterministic corner scenario, write the signed decimal structure RNG state immediately before release to `start.txt`. At each physics tick after structural updates and before contact integration, append each new body once in creation order to `launches.json`. Each entry has `id`, `mass`, `pose` with world `p` and three `basis` columns, and world `linear` and `angular` vectors. A later physics frame already contains contact impulses.

```text
cargo run --release --locked -p saltcreek-sim --example western_scale -- <export> 1 <pre-contact>
```

Repeat with 5, 20 and 50. Public CI runs the synthetic tests. Keep both captures private. The next comparison needs a contact solver, trajectories and sleep checks before repeating this scale test.
