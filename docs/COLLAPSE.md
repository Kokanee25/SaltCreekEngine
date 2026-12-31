# What falls when a support goes?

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

The solver still approximates Western's queue scheduling, contact ordering and rest manager. It uses box colliders and one toughness coefficient for the building. The adapter does not yet split a falling compound into individual bodies on hard landings. The old valley benchmark follows the recorded structural window and its original debris for historical comparisons. Use `--study` for live uncapped collapse and contact feedback.

## Reproduce

Build the [native host](CONTACTS.md#reproduce). The build runs the ordinary controls and a public synthetic two-block landing against a weak and a strong target, in both modes. The regression suite also exercises a 100-beam cascade.

```text
cargo test --release --locked -p saltcreek-sim --lib
target/contact-run/western_scale --landing
target/contact-run/western_scale --study <lab-export> [continued-export]
```

Use the .exe suffix on Windows. Repeat the last command for each building. The optional second folder supplies the continued corner observations and, where present, the continued far release. Omit it to compare against the original capped reference. Without native contacts the Cargo example exercises the structural part alone.

The private lab format uses the intact records and scenarios from Western's structure study. The native run additionally needs `collisions.json` with the surrounding static `boxes` and `ground` in the [contact format](CONTACTS.md), plus `speed` in m/s and `toughness` in J/m³ from the building. Source files, captures, individual IDs and private replay packages stay local. The test will fail on a stalled physics world after the observation window and 6,000 further ticks without pending structural work. A timeout never counts as a settled result.
