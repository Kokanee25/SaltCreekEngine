# What falls when a support goes?

**Archived baseline · Western 9079** · [Current investigation](#collapse-investigation) · [Verification instructions](#reproduce)

**All 136 failures in the three sole-support tests match Western by ID, order and tick.** The same bearings are lost. The native host now drops disconnected assemblies through Jolt and feeds landing damage back into Rust. Nine of twelve cases matched the complete set of failed members. Seven also matched their order and timing.

[All 12 cases](COLLAPSE.csv) · [Previous contact experiment](FOUNDATIONS.md)

## Removing the only support

| Building | Earlier Rust | Western | New Rust | Dropped whole | Impact breaks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Occidental | 1 | 37 | 37 | 36 | 0 |
| Hotel | 3 | 60 | 60 | 57 | 0 |
| Barber's | 2 | 39 | 39 | 37 | 0 |

The earlier column is the three-building review of PR #29 on a newer Western snapshot. The two comparison columns use the same freshly captured inputs. Each case produces one connected multi-member body plus separate pieces. The single forced board break also matches by ID, tick and lost bearings on all three buildings.

## Corner releases

The original Western 9079 queue stopped at 90 failures on each near corner. In the Occidental, 67 overloaded and 548 unsupported members remained. The hotel had 96 and 549, the barber's 50 and 478. Those numbers describe the unfinished analysis.

For an independent comparison, a second **local Godot harness** kept the original queue running by lowering its round counter to one between ticks whenever it exceeded one. This preserves the distinction between a new job and a continuing job. No game source or installed build changed. All three near corners and the Occidental far corner needed this treatment. The other two far corners finished in the original capture. The host verifies identical member, graph, material, scene, seed and release inputs across the paired runs. The resulting numbers describe that experiment, not an official uncapped release of Western.

| Building | Corner | Western | Rust + Jolt | Shared IDs | Impact breaks |
| --- | --- | ---: | ---: | ---: | ---: |
| Occidental | Near | 776 | 781 | 776 | 6 |
| Occidental | Far | 2,062 | 2,061 | 2,061 | 1 |
| Hotel | Near | 988 | 988 | 988 | 0 |
| Hotel | Far | 430 | 430 | 429 | 1 |
| Barber's | Near | 643 | 643 | 643 | 0 |
| Barber's | Far | 2,398 | 2,398 | 2,398 | 0 |

- **Occidental** — the near release broke five additional members. Tracing the contacts implicated falling office joists hitting four floorboards and a door jamb. The far release missed one cellar stone.
- **Hotel** — the near release matched the entire failure order. Only 584 of 988 also matched the tick at the same position in the sequence. The far release exchanged one member for another despite the equal totals.
- **Barber's** — the near release matched the order but only 187 of 643 ticks. All 2,398 far-corner failures matched in order and time.

All live runs finished with zero overloaded or hanging members, no queued changes, no awake bodies and no bodies lost below the lab. This does not prove identical trajectories or final poses. In the CSV, `hung` removes the only support, `corner` releases the near corner and `wide` releases the far corner. The CSV counts shared unique member IDs, the initial ordered ID prefix, exact ID-and-tick matches at the same sequence index, and the symmetric difference in lost bearings.

## How the test works

MINI S, Intel N100, Windows x64, headless Godot 4.7.2 and the full single-threaded Jolt 5.5 adapter at 60 fixed physics steps per simulated second. No GPU, window, browser, drawing buffer or frame-rate measurement. The 4 ms target was not used.

The lab built 7,025 Occidental, 15,697 hotel and 2,554 barber members. All 25,276 intact loads agreed within 0.0001 N. Worst differences were 0.00000317, 0.00007287 and below 0.00000001 N respectively. This is the local Western build 9079, two fewer saloon members than the later study. The lab's standalone saloon and the previous valley capture also have different bearing counts and release commands.

The imported resistance table now drives shot energy where present. Comparing the full hit sequence by member, tick and incoming and outgoing energy within 0.02 J gave 5/6, 3/5 and 6/6 shots respectively. These checks do not cover identical hole geometry, glass shattering or ricochets.

Rust marks loss of the last bearing upwards, resolves overloads first and then releases connected whole members. Each productive round removes at least one live member. The queue continues over ticks without a round cap. A 40-member slice can finish a larger connected group. The native host builds one compound collider per group from all its boxes. Once the solver returns, new contacts can break intact members according to normal effective mass, incoming speed and material toughness per volume. That damage re-enters the same queue. Dynamic pieces remain separate from the immutable authoring data.

The solver still approximates Western's queue scheduling, contact ordering and rest manager. It uses box colliders and one toughness coefficient for the building. The archived comparison kept compounds intact. Later opt-in breakup tests are separate. The old valley benchmark follows the recorded structural window and its original debris for historical comparisons. Use `--study` for live uncapped collapse and contact feedback.

## Collapse investigation

**Status · All three differences still need a fresh comparison.** The tables above describe the archived 9079 runs. The calculations below use their existing event records, group membership and support graphs. No new building replay, performance trial or Western change went into this investigation.

### 1. Timing

Rust skipped the surviving neighbours of groups already marked unsupported when those groups physically detached. It also charged a worker tick for an empty load check. The two errors interact. Western can spend a 120-unit tick on up to three 50-unit rounds when the intervening checks have no work. After the third round, preparation starts on the next tick.

Count distinct surviving neighbours and their supports for each released batch. Apply the deterministic queue rule to that count. These are **predicted deadlines** using the archived groups as input.

| Near corner | Rows needing work | Predicted gaps in ticks | Archived Rust finish | Predicted finish | Archived Western finish |
| --- | --- | --- | ---: | ---: | ---: |
| Hotel, from tick 818 | 2,682 / 3,705 / 452 | 17 + 24 + 4 | 821 | 863 | 863 |
| Barber’s, from tick 443 | 0 / 0 / 1,080 / 607 | 0 + 0 + 8 + 5 | 447 | 456 | 456 |

At the barber’s the first two groups held 47 and 119 members. Neither touched a surviving member. A third round released groups of 10 and 254 together. That accounts for all 430 releases on tick 443 and the extra preparation tick afterward. A fresh replay must produce those same groups and ticks by itself.

The [queue regressions](../simulation/src/western/tests.rs) check real graph propagation on synthetic fixtures plus deadline arithmetic. Before the changes a 600-neighbour case scheduled tick 2 instead of 5, and the first queued tick dropped 40 of 160 members instead of 120. Both now pass.

### 2. Impact damage

The original Occidental near release had five extra failures, the far release one missing stone. An earlier contact trace implicated joists landing on floorboards and a jamb. It does not establish why the solvers produced different contacts.

Two implementation differences are now covered by controls.

- A landing interrupted the queued solve and immediately applied secondary overloads. The struck member now breaks immediately while the solver waits for the old deadline and replaces stale work. In a synthetic two-foot beam the secondary break moved from tick 0 to tick 3.
- The native bridge combined a contact arm measured during collision detection with inertia from after integration. It also discarded one sign of normal velocity. The bridge now uses the reported world point with the post-step centre and inertia, and squares normal speed for newly reported contacts as in Western. Five analytic checks cover both signs, an offset blow, spin cancellation and the energy limit. No toughness was tuned.

### 3. Hotel far corner

The first 429 failures matched. Rust added a landing break at tick 53. Western broke a cellar stone at tick 55. An earlier contact selection rule broke two adjacent stones on ticks 53 and 56. Selecting the deepest four points removed one failure but left only 429 shared IDs. The final aggregate did not retain the extra ID. The earlier two-hit trace cannot establish which stone survived the change or what selected the wrong target. Compare the first differing contact, source piece, target and energy on both sides before changing any more physics.

### Test boundaries

Windows x64, Intel N100, Rust release, Jolt 5.5, headless. No GPU, browser, window, drawing buffer or gaming performance measurement. Both native modes passed five landing cases each, with two accepted hits per mode. A synthetic two-member study accepted an exact match and rejected a substituted ID at equal count, a shifted tick, a changed bearing, a busy reference queue and a hanging member. These controls check the comparison itself.

### Reference validation

Strict mode checks each case before simulating that release. Its own `tick_hz` must be 60. Event ticks must be ordered and inside the recording through `last_tick`. Several failures may share a tick. The final `broken_ids` snapshot must contain every logged failure exactly once, in any order. Historical diagnostics without `--require-collapse` remain available for older formats.

The [public tests](../simulation/examples/common/study.rs) accept a 100-event recording with a reversed final list and reject a shortened window, a truncated log, the wrong clock and inconsistent final IDs. Run them with `cargo test --release --locked -p saltcreek-sim --example western_scale`. They exercise the reader without a Western export. A consistent file alone cannot establish that the game ran without a round limit. Verify the source revision and the Western test separately.

## Reproduce

Build the [native host](CONTACTS.md#reproduce). The build runs the ordinary controls and a public synthetic two-block landing against a weak and a strong target, in both modes. The regression suite also exercises a 100-beam cascade.

```text
cargo test --release --locked -p saltcreek-sim --lib
target/contact-run/western_scale --landing
target/contact-run/western_scale --study <lab-export> [continued-export]
target/contact-run/western_scale --study <fresh-export> --require-collapse --trace
```

Use the .exe suffix on Windows. Follow the [comparison hold](NEXT.md) before exporting or running building studies. The first study command supports historical diagnostics with an optional folder of continued observations. The Cargo example without native contacts only exercises the structural part.

For verification use the last command once per building on the same uncapped Western revision. `--require-collapse` requires native contacts, disallows a continued folder and fails on a different failure sequence (ID or tick), lost-bearing set, unfinished reference, residual overload, hanging member or lost body. The host also waits for its own queue and bodies to settle. Shot matches are reported separately. This checks outcomes, not identical contact trajectories.

`--trace` is optional and **private**. It adds JSON lines on standard error alongside normal log messages. Filter lines starting with `{`. The first differing event index is zero-based. The trace includes extra and missing IDs, the first differing bearings and each reported member hit with its source slot, root, target, velocity, energy, threshold and acceptance. Contact ticks describe the physics step. Rust applies feedback after advancing its structural clock. Compare failure ticks separately. Keep traces local. Use `--landing --trace` for public synthetic inputs.

The private lab format uses the intact records and scenarios from Western's structure study. The native run additionally needs `collisions.json` with the surrounding static `boxes` and `ground` in the [contact format](CONTACTS.md), plus `speed` in m/s and `toughness` in J/m³ from the building. Source files, captures, individual IDs and private replay packages stay local. The test will fail on a stalled physics world after the observation window and 6,000 further ticks without pending structural work. A timeout never counts as a settled result.
