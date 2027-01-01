# Saloon B · Complete surface cuts

Target each damaged surface under 3 ms, keeping Western's exact output. This is the same operation as the 5.862 ms median in the [first fight study](FIGHTS.md#paired-results-and-handoff). The old archive preserved inputs and outputs for splitting alone. It lacks the member's damage history, face masks and final arrays. Recheck those 16 splits separately. Use new complete captures for the paired cut comparison. The runner makes wall-clock decisions, so two fights with the same seed can hit different boards.

## What changed

[The Rust adapter](src/surface.rs) now accepts the same inputs as Western's [CarvedSkin._cut_surface](https://github.com/Kokanee25/Western/blob/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa/src/structures/carved_skin.gd#L157-L299). Rust packs channels, transforms vertices into member space, selects ordered grid planes, splits the triangles, tests for remaining wood, compacts the mesh in first-use order and returns Godot's packed arrays. The [splitter](src/planes.rs) keeps a short list of cut edges per endpoint for each plane and copies untouched triangles in contiguous ranges. The [geometry tests](src/cut.rs) cover face orientation, mask offsets, coincident planes, degenerate triangles and index ordering.

The timer includes the Godot call, native allocations, every call back to Western's real `VoxelMember.runs` and returning the arrays. The enclosing `cut` still computes damage boxes and masks and uploads the mesh. That work, voxel carving, rebuilding collision, rendering and other surfaces touched by the shot are outside this measurement.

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
python3 "$lab/cut_replay.py" "$western" cuts-1 cuts-3 \
    --log fight-1/logs/*.log --log fight-3/logs/*.log
```

Use a fresh directory for each capture and keep all game files, logs and captures private. The logs check each capture count. Replay the same directories repeatedly without running the game again. The old split-only check remains `python3 "$lab/split_replay.py" "$western" "$planes"` with the original local archive.
