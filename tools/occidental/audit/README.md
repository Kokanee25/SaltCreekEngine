# Lighting 11 · Diagnostic audit

The decision is still open. This audit uses the [frozen gate](https://github.com/Kokanee25/SaltCreekEngine/tree/4f67faf133f92cdd78ebe7f556e865961c0ca6a9/tools/occidental/gate) and [Western 9283](https://github.com/Kokanee25/Western/commit/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa). Neither runtime changed. The previous [RunPod attempt](https://github.com/Kokanee25/Western/actions/runs/53245583631) stopped before a rental. No gaming performance or blind verdict follows from these tests.

Machine for all figures here is the Windows N100 mini PC, Intel UHD Graphics, native Godot 4.7.2 stable unless specified. No browser. CPU tests use the headless driver. Standalone shader checks use Forward+ Vulkan, 256 × 144 window, offscreen compute. Lifecycle tests use Vulkan, 640 × 360 window, 320 × 180 subviewport. These are diagnostics only.

## 1. Why a break stalls

The headless replay selected the same siding and lining IDs with the gate's shot function. It held the game between physics ticks for each set of measurements. In each of three states, alternate five untouched preparations with five instrumented copies. Compare the material grid, solid array and packed bin array byte for byte to an extra control in that state. All 30 comparisons matched.

| State | Solids indexed | Material cells changed | Bytes in grid + bins + solids |
|---|---:|---:|---:|
| Intact | 7,012 | — | 13,235,860 |
| Siding off | 7,011 | 46 | 13,235,756 |
| Lining off as well | 7,010 | 46 | 13,235,636 |

Western reported 7,098 members. The index skips glass and broken members. The 46 changes count material codes at the same grid coordinates out of 2,860,000 cells. A deletion also changes packed indices. A 46-cell patch alone would leave the solar index stale. The table excludes the extra 128-byte removal mask and temporary allocations.

Across the ten uninstrumented post-break calls the mean was **373.01 ms**, median **357.34 ms**. Instrumentation raised the mean to **386.51 ms**. Timing boundaries cover preparing a fresh field including the member walk. The gate times the break, render-thread upload and GPU separately. These are repeated preparations of two actual damage states, not ten independent shots.

| CPU work in the instrumented copy | Mean ms | Share |
|---|---:|---:|
| Register oriented solids and populate bin lists | 144.73 | 37.4% |
| Record member bounds and stamp voxels | 114.55 | 29.6% |
| Pack 229,824 bins and their member lists | 68.49 | 17.7% |
| Get members, filter, transform, classify and loop overhead | 38.79 | 10.0% |
| Allocate and copy the grid | 8.11 | 2.1% |
| Read shader sources and prepare variants | 1.53 | 0.4% |
| Remaining setup, cleanup and timer overhead | 10.32 | 2.7% |

The first three operations account for **84.8%**. [The gate](../gate/measure.gd) calls build on every hit. [The field](../daylight/field.gd) recreates both spatial representations and submits all buffers. The older damage function patches just the voxel grid. The gate's history mask saves some solar samples but does not limit CPU preparation or the eight full probe dispatches. Any future incremental implementation needs a correctness comparison covering both representations.

## 2. Shutdown

**Texture handles.** With no game code, [a box and camera](lifetime.gd) gave the following exit counts. Each world owns a fresh 3D subviewport which is freed before the next world.

| Worlds × probes per world | 4.7.2 texture handles leaked | 4.8 stable |
|---|---:|---:|
| 1 × 0 | 0 | — |
| 1 × 1 | 7 | — |
| 1 × 2 | 7 | 0 |
| 3 × 0 | 0 | — |
| 3 × 1 | 21 | 0 |

The growth follows reflection atlas creation. This reproduces [Godot #122498](https://github.com/godotengine/godot/issues/122498). The [4.7.2 allocator](https://github.com/godotengine/godot/blob/4.7.2-stable/servers/rendering/renderer_rd/storage_rd/light_storage.cpp#L1765-L1783) creates a color buffer and six views. Its [cleanup](https://github.com/godotengine/godot/blob/4.7.2-stable/servers/rendering/renderer_rd/storage_rd/light_storage.cpp#L1558-L1580) misses that buffer. [Upstream fix](https://github.com/godotengine/godot/commit/29d351f9eb0dd7582469ad38e215e9902204df12). The separate 4.8 test ran only the reproducer. It establishes neither game compatibility nor a need to switch the benchmark.

The intact Western-only control reported 14 texture handles. Suppressing all 11 ReflectionProbe nodes before drawing the same scene left zero, with 3D still active. Disabling 3D also left zero. The longer frozen diagnostic reported seven in both arms. Counts vary with setup and teardown, and do not imply a per-frame leak.

**Object references.** Verbose logs showed four worker loads of blast audio. [Western's warm-up](https://github.com/Kokanee25/Western/blob/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa/src/audio/blast_sounds.gd#L68-L82) calls load on a worker. Six fresh headless boots of the same pack tested just those four resources in [audio.gd](audio.gd), alternating thread choice. No world was created and nothing was played. The script waited for the worker before exit.

| Control | Zero-reference objects at exit |
|---|---:|
| Main-thread load | 0, 0, 0 |
| Worker load | 4, 4, 4 |
| Intact Western, probes hidden | 4 |
| Same control, four audio streams primed on main thread | 0 |

For the last pair, start the gate's isolated scene without any compositor or breaks. Hide ReflectionProbe nodes on entry. Hold for 12 physics frames, wait for workers, disable 3D, resize to 64 × 64, drain five frames, free the scene and drain 24 frames. Both runs had 7,098 members, 11 probes suppressed and 914 visible draw calls. In the second control only, load and retain the four streams on the main thread before instantiating the scene. Neither run showed texture warnings. These controls establish separate triggers. They do not identify the internal C++ owner of each anonymous RefCounted or prove that every exit warning in other scenes has the same cause. Hiding reflections would change the scene and is not a proposed fix.

## 3. Light transport and history

[The GPU checks](check.gd) compile the existing shaders. They intentionally return a failing status while the following cases reproduce. These checks did not change the live solve or score the blind pairs.

* **Sky refill drops out.** The real post-siding and post-lining grids each produced 19,177 unoccupied probes. [trace.glsl](../daylight/trace.glsl) adds 64 samples divided by 512 per batch, so validity goes from 0.125 through 0.875 to 1. Of those 19,177 probes, **zero** satisfied the [resolve](../daylight/resolve.glsl) cutoff of 0.99 for batches 1–7, and **all** did on batch 8. The normalization runs after rejection. In an 8 × 8 resolve check a partial weight of 0.875 left the input red at 0.09991. The underlying Western image and separately traced solar term remain. This can cause a global step in the lab's sky response after even one board is removed. Saved gate pictures are taken outside the timed interval and miss this transition.
* **Closed wall leaks sky.** With no solar energy, a single synthetic receiver facing up near a wall returned 0.06995 linear red with dark probes. Lighting only the far side produced 0.21130 with the opening clear and **0.21130 with a solid 10 cm wall**. The six visibility checks reduce the solar probe weight, but sky and bounce still use the untested weight. Gate mode 4 replaces the solar probe result with the oriented gather. This finding concerns the sky contribution, not proof that direct sunlight crossed the wall.
* **History can survive a receiver swap.** A synthetic parallel replacement 10 mm deeper, with current light zero, inherited **0.35 of the previous 0.40** when the recorded path missed the deleted tag. At 20 mm, or at 10 mm with a matching damage bit, the result was zero. [The matcher](../daylight/temporal.glsl) tolerates 14 mm of normal displacement, uses position and normals, and has no receiver ID. A mature history can carry 7/8 of the old light. This is a demonstrated ghosting mechanism. It does not measure the frequency of ghosting on the saloon route.
* **Lamplight interpretation.** [The gate](../gate/measure.gd) blacks out solar energy at night. The sky proxy in the trace still uses the same direction-only function. Western supplies the lamp lighting. The lab multiplies the existing HDR scene by a sky-dependent gain and adds solar light with a proxy tint. The lamplight result cannot establish that the lab simulates lamp bounce.

If the gate is reopened, require continuous valid sky during refill, a closed-wall result matching the dark control, and zero old light on a different receiver while preserving stationary history. Keep the current branch's measured baseline intact until Sean's decision.

## Reproduction

Use a private directory outside the checkout for game-derived outputs. Each command below is run from the repository root with Godot's official console executable on PATH as godot, using the frozen 4.7.2 runtime unless explicitly comparing versions.

```text
godot --windowed --resolution 640x360 --rendering-driver vulkan --audio-driver Dummy --fixed-fps 60 --disable-vsync --script tools/occidental/audit/lifetime.gd -- 3 1
godot --windowed --resolution 256x144 --rendering-driver vulkan --audio-driver Dummy --script tools/occidental/audit/check.gd -- tools/occidental/daylight
```

The lifetime arguments are worlds and probes per world. Check the completion line and exit warnings. The shader check uses an empty grid by default. Supply a second argument pointing to grid1.bin to count probe weights after the actual siding break, or grid2.bin after the lining break. The two synthetic checks stay the same.

For the private CPU test, stage a fresh folder with `python tools/occidental/audit/profile.py stage OUTPUT`. Set GATE_OUTPUT to its absolute path, GATE_SOURCE to the absolute tools/occidental/gate directory and GATE_CHECK to 1. Set APPDATA and LOCALAPPDATA to an isolated writable profile. Use the same verified runtime directory as [Lighting 11](../gate/README.md), including the matching native library. Replace uppercase placeholders with absolute paths. Capture console output as UTF-8 including stderr.

```text
godot --main-pack PACK --headless --verbose --audio-driver Dummy --fixed-fps 60 --script OUTPUT/probe.gd -- --deterministic --region=saloon,30 --no-folk --town-seed=1882 --light-look=game --room-light=on
python tools/occidental/audit/profile.py summarize OUTPUT/run.log
```

For audio alone, use the same headless command with the absolute path to [audio.gd](audio.gd) instead of probe.gd. Alternate WORKER=0 and WORKER=1 with a fresh process per run. Check for four valid loads and inspect the final console warnings.
