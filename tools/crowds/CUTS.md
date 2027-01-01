# Saloon B · Complete surface cuts

Target each damaged surface under 3 ms, keeping Western's exact output. This is the same operation as the 5.862 ms median in the [first fight study](FIGHTS.md#paired-results-and-handoff). The old archive preserved inputs and outputs for splitting alone. It lacks the member's damage history, face masks and final arrays. Recheck those 16 splits separately. Use new complete captures for the paired cut comparison. The runner makes wall-clock decisions, so two fights with the same seed can hit different boards.

## Results

[Lab 61089e0](https://github.com/Kokanee25/SaltCreekEngine/commit/61089e01d21366a2fb6cb458f608a0a7442c193f) against [Western 8cafb09](https://github.com/Kokanee25/Western/commit/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa). Godot 4.7.2 headless on a Debian 13 cloud VM with an AMD EPYC 9V74, five visible vCPUs and a four-CPU quota. Rust 1.101.0 release. The game was closed for timing. Each of three trials started a fresh Godot process for each fight.

**All 14 complete surface outputs matched Western byte for byte** in all trials, with identical inputs for each pair. The cover 1 fight ended at 13.28 s and yielded eight surfaces. Cover 3 ended at 8.58 s and yielded six. The set contains 12,806 output vertices, one dress layer and two surfaces on members that had already been hit. It came from new fights. The separate original split-only replay also matched all 16 batches, covering 193 planes, 16,333 vertices, 87,420 indices and 382,000 channel floats.

Wall times in milliseconds for the linked build. Each trial has 14 best-of-three results per arm. The last two rows pool all three trials.

| Sample | Western median | Western max | Rust median | Rust max | Rust below 3 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Trial 1 best | 11.424 | 41.982 | 0.159 | 0.480 | 14/14 |
| Trial 2 best | 13.247 | 44.189 | 0.157 | 0.653 | 14/14 |
| Trial 3 best | 13.866 | 51.955 | 0.192 | 0.846 | 14/14 |
| All best times | 12.837 | 51.955 | 0.168 | 0.846 | 42/42 |
| Every timed call | 15.865 | 115.721 | 0.236 | 5.283 | 122/126 |

The 95th percentile over all calls was 60.465 ms for Western and 2.540 ms for Rust. Four calls exceeded 3 ms, on four different surfaces. The slowest Rust call also took 5.312 ms on the Linux thread CPU clock, which brackets the wall timer. That same surface took 0.087 ms on its fastest repeat in the same trial. The measurements do not establish a hard ceiling or isolate the cause of the variation.

The separate-plugin version had to call through Godot for each off-face voxel check. An earlier three-trial check passed 42/42 best times, but only 118/126 individual calls, with a 133.539 ms outlier. A diagnostic rerun with thread timing passed 117/126 calls. The linked version avoids those calls by borrowing the volume once per surface. The trials used the same captures at different times on shared hardware. The outliers cannot be attributed solely to the calls through Godot.

The capture processes had shutdown issues after the test bridge confirmed quit. The first reached Western's five-second watchdog. The second reported 236 leaked ObjectDB instances and 13 resources still in use. See the later [shutdown checks](HEARING.md#shutdown) in the private fight fixture. The isolated cut replays completed without those errors.

## On hold for Western #2334

Resume only if [Western #2334](https://github.com/Kokanee25/Western/issues/2334) favors this over fixing Western directly. The target is a few milliseconds at worst per damaged surface. The following integration notes are conditional.

Use the [direct volume adapter](linked.rs.in) in the native plugin behind an opt-in switch, retaining Western's existing surface eligibility checks and script fallback. The linked replay compiles the pinned Western voxel modules in a temporary lab project. Both arms read the same live volume. Western uses its original script and voxel methods. Rust calls the volume's own interval query directly. No Western code or game assets ship with this branch.

The 3 ms best-of-three target passed for this sample. A shot can affect several surfaces. Before adopting it, test other materials and damage patterns and time the whole hit including collision and upload. Repeat the complete 12-fight gate with the switch off and on. This experiment gives no new smooth-fight score or Shadow PC measurement. Movement stays with [Western #2334](https://github.com/Kokanee25/Western/issues/2334).

## What changed

[The Rust adapter](src/surface.rs) now accepts the same inputs as Western's [CarvedSkin._cut_surface](https://github.com/Kokanee25/Western/blob/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa/src/structures/carved_skin.gd#L157-L299). Rust packs channels, transforms vertices into member space, selects ordered grid planes, splits the triangles, tests for remaining wood, compacts the mesh in first-use order and returns Godot's packed arrays. The [splitter](src/planes.rs) keeps a short list of cut edges per endpoint for each plane and copies untouched triangles in contiguous ranges. The [geometry tests](src/cut.rs) cover face orientation, mask offsets, coincident planes, degenerate triangles and index ordering.

The timer includes the Godot call, native allocations, all voxel queries and returning the arrays. The enclosing `cut` still computes damage boxes and masks and uploads the mesh. That work, voxel carving, rebuilding collision, rendering and other surfaces touched by the shot are outside this measurement.

## Check and time identical hits

The capture hook in a private copy records the member's setup and every carve, its current surface inputs and the bytes Western returned. It leaves movement and the combat scripts alone. Replay reconstructs the voxel state once per surface before timing. Both paths use the same immutable inputs and solid volume. The benchmark extracts Western's original function and dependencies from the pinned Git revision in a temporary project. A bad baseline replay fails the test even if Rust agrees with it.

The bench runs three calls per implementation on each surface. First mover alternates by surface and repetition. Every timed output must serialize to the original bytes, including indices, normals, colors, UVs, tangents, custom channels and empty slots. A separate untimed transformed triangle checks non-indexed input with all four custom float widths. Comparisons and file I/O are outside timing. The budget check uses each surface's fastest of three and fails if any is at least 3 ms. Report the tail over all calls too.

## Reproduce

Use a complete checkout of Western 8cafb09, its matching release Linux plugin in `addons/saltcreek_native/bin`, Godot 4.7.2, stable Rust and Python 3.10+. Set `western` to the checkout and `scratch` to a **new** private directory outside both repositories, both absolute paths. The Linux headless run uses uncompressed texture imports. Use one game at a time on a trusted machine. Its test bridge binds to loopback.

```sh
lab="$PWD/tools/crowds"
python3 "$lab/fight_probe.py" "$western" "$scratch" --raw-texture --capture-surfaces
cd "$scratch"
export GODOT=godot
godot --headless --import
for seed in 1 3
do
    mkdir "cuts-$seed"
    GF_SURFACES="$PWD/cuts-$seed" python3 experiments/gunfight_lab/run.py \
        --scenarios=saloon_b --hours=night --weapons=revolver --styles=cover \
        --variant=D --seeds="$seed" --fixes=all --jobs=1 --wallclock --yardstick \
        --out="$PWD/fight-$seed"
done
python3 "$lab/cut_replay.py" "$western" cuts-1 cuts-3 --linked --trials 3 \
    --log fight-1/logs/*.log --log fight-3/logs/*.log
```

Use a fresh directory for each capture and keep all game files, logs and captures private. The logs check each capture count. Omit `--linked` to measure calls through the separate Western plugin. Replay the same directories repeatedly without running the game again. The old split-only check remains `python3 "$lab/split_replay.py" "$western" "$planes"` with the original local archive.
