# The New Occidental · lighting study 01

Compare five matched views of the furnished New Occidental in [Western build 9079](https://github.com/Kokanee25/Western/releases/tag/build-9079). The benchmark runs inside Godot 4.7.2 Forward+ against that release's own embedded pack and native plugin. Both passes use the same renderer. Neither is an Unreal render.

## Review on a phone

Open the **Occidental.pdf** attachment on the [lighting prerelease](https://github.com/Kokanee25/SaltCreekEngine/releases?q=occidental). Each page puts A above B. Zoom in on the same detail, then pick **A**, **B** or **same** for each scene. Pay special attention to lost shadow detail, blown highlights and light appearing to pass through wood. [Leave a public review](https://github.com/Kokanee25/SaltCreekEngine/issues/new?title=Occidental%20lighting%20review&body=Noon%3A%20%0ALate%20sun%3A%20%0AOvercast%3A%20%0AOil%20lamps%3A%20%0ABroken%20wall%3A%20) or reply privately in chat.

On main, the owner can [request another run](https://github.com/Kokanee25/SaltCreekEngine/issues/new?title=Run%20Occidental%20lighting&body=Render%20the%20five%20lighting%20pairs.) with the exact title **Run Occidental lighting**. A successful run replies with the PDF and summary. The manual [Actions workflow](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/occidental.yml) also runs from main. Look in the run log for any failure. Public inputs are never executed as commands.

## What changes

| Shot | Time on day 1 | Compare |
| --- | --- | --- |
| Midday | 12:00 | Gallery shade, stove feet and table legs |
| Late sun | 17:45 | Daylight at the west windows and shadow direction |
| Overcast study | 12:00 | Same camera as noon, direct sunlight muted and openings cooled for both passes |
| Oil lamps | 21:30 | Glass highlights, counter and reach of the pools of light |
| Broken wall | 17:00 | A side wall broken by the structure system, including falling timbers and daylight |

A uses Western's existing lighting within the specified conditions. B lowers general fill, adjusts screen-space occlusion and indirect light, changes the balance of window and bounce lights, and adds shadowed spots at the authored window or lamp positions. The breach has one additional spot aimed through the known opening. This is a hand-positioned trial for one interior. It does not compute global light transport, change the art or infer new light sources from arbitrary damage. The overcast case is an interior lighting approximation and leaves the sky simulation alone.

The capture adapts [Western's lighting bake-off](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/tools/lighting_bakeoff/bakeoff.gd) and [Saloon B specification](https://github.com/Kokanee25/Western/blob/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/config/buildings/saloon_b.json). The run loads the saloon region with a 30 m margin. Geometry, clock and camera remain fixed within each paused A/B/reset triplet. Time advances between scenes. Only the last scene breaks the wall. Its broken count records the initial pieces selected by the test.

## How to read the measurements

- The report measures mean absolute RGB byte difference, over all pixels and channels, before any PDF layout. The control measures the same difference after removing the experimental lights and resetting the changed properties. Screen-space history, flicker and render-time effects can still change. A change twice as large as drift is a practical flag for visual inspection, not a statistical test.
- The raw JSON contains frame intervals, viewport GPU timer readings, draw calls and Godot static and video memory counters. Zero or unavailable GPU counters are not measurements. Static allocations exclude some process memory. Integrated graphics can share system RAM. Avoid adding the counters together.
- The hosted runner uses `--software`. It keeps the full resolution and reset controls, renders all 24 warm-up steps for the first view and the last two for subsequent views. It allows five paused frames to settle each lighting change before sampling two intervals. The local default renders all 24 steps, settles for twelve frames and samples ten. Software and hardware images can differ in temporal effects and render history. The report rejects a scene if its reset drift reaches or exceeds the treatment change.
- Fixed simulation stepping, frozen actors and a short stationary sample make these visual checks. Use the same physical device, a moving camera, repeated trials and a live crowd before drawing performance conclusions. Hosted Mesa software rendering is for visual regression checks only.

## Reproduce

The report checks for the 7,025 structural pieces from this build, 15 images at 1280 × 720, the chosen frame sample count, the planned times, matching camera angles and a return to the reference light settings. The late sun and broken wall share a camera but differ by 45 minutes. These two views hide patrons after the simulation settles so a bystander cannot block the lens. Compare A against B within each page when judging lighting.

1. Download the [Godot 4.7.2 editor](https://github.com/godotengine/godot/releases/tag/4.7.2-stable) and Western 9079 for the same OS. Extract to a dedicated test folder. Put the editor beside the exported game and its native library. On Windows include the console executable and its matching GUI executable.
2. Install Python 3.10+, Pillow and ReportLab. From the engine repo, run the command below with a new output directory. It creates a temporary user profile, invokes the game and checks the matched images. The Linux CI steps pin both downloads by SHA-256.
3. Inspect the PDF and metrics. Keep the temporary PNGs, logs and the Western runtime outside source control. Only the public review PDF and metrics go on a separate prerelease. No videos or paid GPU services are used.

```sh
python tools/occidental/run.py /path/to/godot /path/to/SaltCreek.x86_64 out/occidental
python tools/occidental/report.py out/occidental
```

On Windows pass the editor's console executable and SaltCreek.exe instead. The second command only rebuilds the report from an existing full capture. A diagnostic run with `--quick` skips the reset and cannot produce an accepted review.
