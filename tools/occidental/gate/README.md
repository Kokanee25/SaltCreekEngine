# Lighting 11 · Shadow decision

**Hold further lighting changes.** Compare [Western main 8cafb09](https://github.com/Kokanee25/Western/commit/8cafb09274b901e1621c2ffdf05d8d38a1af7eaa), Windows build 9283, to the same game with Lighting 09 added. RoomLight, the game light pass, period grade and camera finish stay active in both. Lighting 10 remains a replay. Western is unchanged. Refresh the pin and hashes for any new baseline.

## Two steps on Shadow

1. Extract the private ZIP into a writable folder on Shadow and double-click **Lighting11.exe**.
2. Keep the window visible through four passes and send **Lighting11.json** privately from the folder that opens.

The launcher checks the four runtime files and runs without installing software. Each process has its own profile. A failed pass produces an incomplete report and local logs. Keep any game files and raw results out of this public repository.

## Blind decision

Give the independent reviewer only **Blind.html**. Pick A, B or tie for each pair and save the ballot. Sean reopens the same file, chooses his name and saves a separate ballot before seeing the first review. Match both review IDs to the private report. Reveal its private_lab_side field only after both votes. Each pair gets an independently randomized order. The key and filenames stay out of the page. Record preferences, ties and disagreements. No lab author votes. Sean makes the final visual call.

**Known limits.** The [diagnostic audit](../audit/README.md) found that the sky contribution drops out during the first seven refill frames. The four settled views per arm cannot show this transition. Judge motion separately. The frozen runtime has not been changed.

## What is measured

* Four fresh launches run daylight Western, daylight lab, lamplight lab and lamplight Western. The clocks are fixed at 16:45 and 21:30. Both arms isolate the saloon region with the same seed, no townspeople, no visible weapons and no player input. Western supplies the lamps. The lab adds its existing sky response and solar bounce with the sun off at night.
* A dedicated route camera retains the lens attributes, environment, compositor, visibility mask and actual LightFinish node from the player rig. Lock exposure and check both arms for matching settings, captured poses, dimensions, GPU, 7,098 members and break sequence. Four captures per arm show the intact bar and wall, then the opening and the bar again. Image readback occurs outside the measured interval.
* Shadow uses 1920 × 1080 with a fixed 60 Hz simulation step and VSync disabled. Whole-frame measurements use elapsed wall time between physics ticks with a draw between them. The first 120 frames move from the doorway through the bar toward the stairs. At zero-based frames 120 and 180 a ray must select the expected siding and lining. Western forces the breaks. The camera holds on the wall through frame 239. This isolates damage from combat and crowd costs.
* Each hit rebuilds the voxel stamp and oriented member index on the CPU. Record dependency checks and upload submission on the render thread and bracket buffer updates on the GPU. The eight successive probe batches run alongside trace and resolve. The shader normalizes the partial probe average during refill. Only the candidate runs the extra passes. Zeros in Western indicate the lab is absent. Western's built-in RoomLight cost is included in the whole frame.
* GPU timers cover upload, probes, receiver extraction, trace including temporal and spatial work, resolve and their enclosing interval. The conservative lighting estimate adds the enclosing GPU interval to CPU rebuild and upload submission. CPU and GPU may overlap. This estimate can exceed elapsed frame time. The report also gives frame-by-frame differences against Western, raw timings, average, nearest-rank p95 and worst by phase, plus hit and refill summaries. Initial probe build and shader warm-up are excluded.
* Screen for about 4 ms intact (average and p95) and about 8 ms maximum across both damage windows. Check matched whole frames too. Recommend pausing on a clear miss. A close result still needs the blind judgment and Sean's decision. Compression, moving debris lighting, offline comparisons and unrelated work stay frozen.

## Local diagnostic

Windows on Intel N100 with Intel UHD Graphics, official Godot 4.7.2, Vulkan, native 1280 × 720 window and viewport, no browser. The shortened diagnostic completed four 40-frame passes with releases at 16 and 28. Both pairs matched the poses, exposure, GPU, member count and break IDs. The blind page passed navigation and ballot checks at 390 and 1200 pixels. No visual votes were cast.

All values below are average / p95 / worst in ms. The intact sample has only 16 frames per arm. The highest sample therefore also sets its p95.

| Measurement | Day | Lamps |
|---|---:|---:|
| Western whole frame, entire route | 476.80 / 623.01 / 693.79 | 476.62 / 623.92 / 730.32 |
| Western + lab whole frame, entire route | 723.67 / 859.85 / 899.38 | 724.79 / 861.41 / 989.38 |
| Paired whole-frame difference | 246.87 / 441.57 / 455.53 | 248.17 / 456.85 / 582.11 |
| Extra intact lighting | 169.08 / 282.62 / 282.62 | 169.31 / 284.03 / 284.03 |
| CPU rebuild on hits | 353.03 / 367.90 / 367.90 | 367.36 / 376.56 / 376.56 |
| CPU upload submission on hits | 24.78 / 28.56 / 28.56 | 21.31 / 21.84 / 21.84 |
| GPU probes during refill | 292.01 / 363.39 / 363.39 | 291.67 / 364.47 / 364.47 |
| Conservative lighting estimate on hits | 813.18 / 826.38 / 826.38 | 823.25 / 834.95 / 834.95 |

CPU rebuild alone ranged from 338 to 377 ms here. A GPU upgrade alone cannot eliminate that work. The N100 is for diagnosis only. The full Shadow route, shutdown evidence on Shadow and both ballots are outstanding.

Shutdown handling detaches the compositor, frees the lab resources on the render thread, waits for workers, releases terrain tree links and lets the device process delayed frees. Early runs reported leaked textures and object references. The launcher captures late console warnings separately because the engine log can close first. Check shutdown_diagnostics in the report before any adoption.

## Private packaging

Use Windows with Python 3.10+ and the .NET Framework 4 compiler. Supply the extracted Western 9283 executable and native DLL and the official Godot 4.7.2 Windows editor and console executables in INPUT. The packager and launcher verify SHA-256. Use a fresh destination outside version control.

```text
python tools/occidental/gate/package.py INPUT DESTINATION --zip
python -m unittest discover -s tools/occidental/gate
```

The Windows tests exercise both route lengths with synthetic inputs. The optional --diagnostic mode cannot decide the gate.
