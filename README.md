# SaltCreekEngine

**[20-phase engine roadmap](docs/ROADMAP.md)** · **[Active development checklist](docs/NEXT.md)** · [Game systems](docs/SYSTEMS.md) · [Test results](docs/COLLAPSE.md)

**[Godot daylight lab](tools/occidental/daylight/README.md)** · The active experiment measures sky visibility and one diffuse bounce in the furnished Occidental from Western 9079. Compare Western, 64 rays per probe, 512 rays per probe and a reset at the same camera and exposure. The lab runs locally against the game export. It makes no changes to Western.

The repository also contains a native Rust runtime, a playable WebGL 2 saloon and two offline still studies. Salt Creek remains in Godot. The native window currently runs a synthetic shooting test with no 3D view.

## Native runtime check

Use the build from [PR #36](https://github.com/Kokanee25/SaltCreekEngine/pull/36) or build this revision locally. The default command still runs the storage trial.

**Walk through the board.** Extract the Windows package and open **Walk.cmd**. On Linux run `./saltcreek-engine runtime`. Focus the range window. The window title shows position and the blocking member. The console lists impacts and breaks. There is no 3D view yet.

1. Hold **W** until the title says **blocked by board** at z = 0.31 m.
2. Keep holding **W** and press **Space** once. The board breaks. Continue through its former position until the title says **blocked by stop** at z = −3.19 m.
3. Release **W**, press **R** to reset, then hold **W** again. The restored board stops you at the original position.

WASD moves, arrows aim, left click also fires, P pauses and Esc exits. Focus loss clears held controls. A movement blocker is reported while pushing against it. For the original free camera use `runtime --free`.

```sh
cargo run --release --locked -- runtime --walk-check
cargo run --release --locked -- runtime --headless
cargo run --release --locked -- runtime --window-smoke
cargo run --release --locked -- runtime
```

The [walking check](src/runtime/range.rs) runs 300 ticks including reset and verifies the in-memory recording. The first contact occurs on tick 81. The shot on tick 91 releases the board, movement resumes on tick 92, the player centre crosses the original plane on tick 101 and the iron backstop blocks on tick 196. Contact rows list the reset count, tick since reset, member or clear, and z position in millimetres.

The [walking controller](simulation/src/western/walk.rs) sweeps a 1.80 m tall capsule of radius 0.30 m along a level plane and slides along attached member boxes. A small bore leaves the member solid. A split removes the intact collider. Detached fragments are launch records only. Ground following, stairs and collisions with moving debris are still open.

`--headless` and `--window-smoke` run a separate 120-tick test using direct commands and hidden-window bindings respectively. Expected hits are board 31, backstop 32 and backstop 62. The range uses a synthetic split threshold and one projectile at a time. All checks print JSON and fail on a different result. The 60 Hz clock is a simulation rate. Linux windowed runs need X11 or XWayland and the X11 keyboard library (`libxkbcommon-x11-0` on Ubuntu).

### Record a local session

From the extracted Windows build, run these commands in PowerShell. Use `./saltcreek-engine` on Linux.

```powershell
.\saltcreek-engine.exe runtime --record walk.screplay
.\saltcreek-engine.exe runtime --replay walk.screplay
```

Move, aim, shoot, pause or reset in the first window. Press Esc or close it normally to finish the file before running the second command. Use a fresh filename for each session. The host refuses to overwrite a recording. Keep the files local. Git ignores `*.screplay` and the packaging script excludes them.

The recording stores gameplay controls consumed on each simulation tick, pause transitions, resets and expected results. Paused wall time and window dimensions are omitted. Playback starts from an intact synthetic range and applies only the commands. It compares the camera, movement blocker, shot counters, ordered member hits and failures, fragment count, projectile and queue state. Camera tolerance is 0.00001 metres or radians. Event IDs and ticks must match exactly. Version 1 files replay with the old free camera. Version 2 records walking collision.

Playback needs no display. Success prints total verified ticks, reset and pause counts, and the final run since the last reset. A mismatch exits with an error showing the first divergent tick and field. A missing end record also fails. For a repeatable check use `runtime --window-smoke --record test.screplay`, then `runtime --replay test.screplay`. This records scripted controls in a hidden window.

## Collapse through stability

**[Three buildings compared with Western](docs/COLLAPSE.md)** · [12 test cases](docs/COLLAPSE.csv)

When the only support broke, all 136 failures matched Western by member, order and tick. Unsupported assemblies now fall together. Their impacts broke eight members across the corner tests. All 12 tests settled. Nine matched the exact set of failed members and seven also matched order and timing. Both Occidental corners and the far hotel corner still differ in which members failed.

The Rust queue runs until stable. Four Western captures used a local Godot harness to continue past the original 64-round limit. The tests used Western build 9079 and measured headless simulation outcomes only.

## Earlier diagnostic runs on the MINI S

**[Foundation contacts and 50-building test](docs/FOUNDATIONS.md)** · [All timings](docs/FOUNDATIONS.csv) · [Earlier contact test](docs/CONTACTS.md)

With 50 Occidentals loaded, one collapse in fast mode took 2.30 ms p95 and 3.30 ms worst. A repeat measured 2.56 ms p95 and **11.31 ms worst**. With all 50 collapsing together, the repeat reached 169.38 ms worst and 526.67 MiB peak process memory. Each run used three trials on one Windows Intel N100 thread, headless.

The default solver matched 116 of 159 final poses against Godot. Fast mode matched 109 and changed most sleep histories. Both matched 9 of 22 foundation fragments. This archived test ended structural failures at Western’s former queue limit. Its timings do not measure complete collapse or gaming performance.

**[Western 9079 structural replay](docs/WESTERN-SCALE.md)** · [Measurements](docs/WESTERN-SCALE.csv)

In the archived valley replay, Rust reproduced 14 impacts, 90 corner failures by member and tick, 2,038 lost supports and 159 fragment launches. These earlier numbers stop at launch. On one Windows N100 thread, 50 independent Occidentals held 351,250 members in 277.65 MiB of model and state, 313.86 MiB peak process. Headless, no graphics or browser.

| Active out of 50 | Worst impact ms | Worst corner ms |
| ---: | ---: | ---: |
| 1 | 0.661 | 1.387 |
| 50 | 33.469 | 68.784 |

### Earlier browser prototype

Windows, Intel N100, Intel UHD Graphics, Chrome 159.0.8154.113 headless, WebGL 2, Performance preset. Viewport and drawing buffer both 1280 × 720, DPR 1, default pacing. Three trials per scenario. CPU columns and draw calls are means per frame.

| Browser view | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway to bar | 24.80 | 53.80 | 54.40 | 39.00 | 0.21 | 11.39 |
| East wall | 33.63 | 36.20 | 37.90 | 24.00 | 0.22 | 7.98 |
| Six shots | 30.14 | 70.80 | 105.10 | 28.31 | 0.52 | 11.29 |
| Corner collapse | 22.87 | 54.30 | 88.60 | 28.33 | 2.08 | 11.25 |

**Rust CPU test.** On the same N100, 50 copies of the prototype held 78,450 boards and 10,400 assemblies in 5.06 MiB of model data. Process peak was 11.46 MiB. Releasing all 50 corners together took 2.78 ms on the worst tick. All failure IDs and ticks matched the browser. Simplified debris settled 14 ticks early. No graphics, furnishing or character costs are included.

[Browser measurements](docs/BENCHMARKS.md) · [75 trial results](docs/BROWSER-TRIALS.csv) · [Rust scale test](docs/SCALE.md) · [Private export format](docs/OCCIDENTAL-EXPORT.md) · [System map](docs/SYSTEMS.md)

The first native gameplay image is planned as a compute path trace. Work on that window waits for post-release physics and a repeat of the full CPU test.

## What runs the game

JavaScript simulates movement, hits and structural failure. WebGL 2 draws the browser prototype. Rust builds the scene and independently replays a subset of the simulation. The Windows and Linux downloads run the **synthetic storage trial**. They cannot launch the saloon.

For [browser testing](docs/RUNTIME.md), append `?bench=milestone#building` or `?bench=milestone&size=1080#building` to the playable URL. Keep the tab in front through three trials. Shadow PC, native GPU performance and a matched Godot comparison are still unmeasured.

## Compare room lighting at fixed exposure

In local Chrome, capture the same four cameras from two exports with the J exposure switch. Use the original 1280 × 720 JPEGs from [the native study](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-11-1) as references. Pick a fresh output directory for the combined gallery.

```text
node tools/pictures.cjs --fixed --width 1280 --views lamplight,counter,saloon,gallery --game path/to/baseline.html --reference path/to/native --out out/base
node tools/pictures.cjs --fixed --width 1280 --views lamplight,counter,saloon,gallery --reference path/to/native --out out/candidate
node tools/compare_light.cjs --gallery out/comparison out/base out/candidate
```

For a control capture add `--direct` to switch off indirect illumination. Score standalone runs with `node tools/compare_light.cjs out/base out/candidate`. Each view divides the unmasked image into 144 squares of 80 × 80 pixels. Decode sRGB, average linear relative luminance in each square, floor at 0.001 and take log base two. Error is the mean absolute difference in stops. Bias is the signed mean, and spatial error subtracts that per-view bias first. All views have equal weight. This compares displayed brightness including the material response, lighting, filtering and changes in dressing. These cameras are development references, not an independent validation set.

The WebGL light grid combines the luminance-weighted first moment of returning rays with the receiver normal. The sky fraction occupies the remaining channel. Daylight rays reach about 13 metres, with a shorter range at night. Late sun uses the native study's warmer light in direct shading, the light grid and reflections. The grid still averages colour over directions and can leak at thin partitions.

## Lighting and motion

Start with `#interior` and press **Q** to cycle Performance, High and Cinematic. **P** displays the current setting and frame timings. A URL can select a preset, for example `?quality=high#interior`.

- Performance is the default. It uses adaptive resolution and single-frame filtering while walking.
- High uses larger planar reflections and reprojects previous colour using the current depth and the two camera transforms. It rejects mismatched depth, strong colour changes, hands, camera cuts, lighting edits and active damage. It adds two RGBA8 textures at the working resolution. Moving objects lack per-object motion vectors.
- Cinematic also keeps the full canvas within the device pixel budget and uses half-resolution reflection targets. It can run slowly on integrated graphics.

The eight-phase light grid now records the direction of incoming light and the fraction of rays reaching open sky alongside coloured indirect light. Both respond to damaged timber. This is a coarse 45 cm grid with 15 cm occupancy, so narrow cuts still rely on direct sun and the separate bullet shaft. Reflected geometry receives sun shadows. Lamp atlases soften with blocker distance. The moving wick drives the visible flame, light pool and reflected light. Volumetric dust samples the sun shadow map. The two counter lamps have depth maps, while secondary lamps use the shared approximate light field.

Locked review views use the mean wick power, fixed dust time and eight subpixel samples. To check the walk, run `node tools/check_quality.cjs` after repacking. Run `node tools/check_skylight.cjs` to measure the resolved sky and bounce fields before and after a wall shot, then verify reset. This GPU readback runs only in the test. Measure the presets on the target device. Fixed images cannot establish frame rate or motion quality.

## Exposure in the Occidental

Walk in from the road with **E**. Look from the doorway towards the bar, then back towards the street. Press **J** to compare automatic and fixed exposure. **L** changes between daylight and lamps. **M** still controls mouse capture.

The GPU samples a centre-weighted grid of 144 points in the linear scene before glare and tone mapping. The meter averages log luminance and limits the adjustment to −0.42 through +0.82 stops. It adapts faster towards bright scenes than dark ones. Fixed review views meter immediately and hold exposure during the eight samples. For lighting comparisons use **J** to keep the same exposure between variants. The meter adjusts the whole frame and cannot recover clipped highlights from an 8-bit scene buffer.

## The Occidental from floor to ceiling

Start the playable build with `#millwork` to see the new woodwork. Use `#interior` to walk up to the counter. Press **L** to switch lighting. **Views** cycles through the original nine cameras, then **Millwork**, **Footrail**, **Service**, **Canopy** and **Daylight**.

The folded linen uses a fixed mesh and receives both wick and sun shadows. Bottle shapes and label angles vary deterministically. Glass colour and liquid depth attenuate the captured room light in the two close-up bottles. Shelf glass uses a simpler approximation. The cloth and the contents of bottles are visual details with no independent simulation.

The six-metre counter and four mirrored cases retain the original layout and collision volumes. The new panels, trim, drawer fronts, overhead coffers, hand-lettered glass, floor grilles and countertop items are instanced details. They do not each simulate or break apart. The four spittoons share one turned mesh. Their collision shapes and the shelf bottles move with their visual placement. Selected new props cast shadows. The small room capture supplies approximate reflections on brass, bottles and floorboards. It can miss nearby objects.

Use `python tools/play.py --repack` with an existing scene, then `node tools/test_play.cjs` and `node tools/check_live.cjs`. With a local copy of the nine-camera interior build and the earlier Vulkan JPEGs, the following command produces a private comparison folder.

```text
node tools/pictures.cjs --views millwork,service,footrail,canopy,lamplight,counter,daylight,saloon --before path/to/interior.html --match-cameras --reference path/to/native --out out/millwork
```

`--match-cameras` adds the new positions and focus settings to the older build in memory. The gallery offers path-traced comparisons only where the original study used the same camera. The new millwork is absent from those originals. Fixed views get eight samples once settled. Moving cameras use a single frame, adaptive resolution and smaller planar reflection targets.

## Walk the lamplit interior

Open the playable export with `#interior` to start in the aisle. Walk toward the bottles, move sideways and look down at the counter. **L** switches to daylight, **G** toggles indirect light and **T** resets the walk. On touch screens use the stick, drag to look and tap **Lamps**. The normal entrance and structural trials keep their own starting points.

The moving camera gets the same lamp shadows, warm varnish reflections, depth-tested scattering and diffuse light as the fixed views. During the eight lighting updates, surfaces return a bounded fraction of the previous probe estimate. This approximates additional bounces. The grid can leak light through thin objects, and the two lamp halos use screen depth. The detailed counter uses a local reflection capture. Close-up depth of field and stationary edge smoothing are reserved for the review cameras.

For a three-way comparison, provide the original JPEGs from [the Vulkan study](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-11-1) in a local folder. After building, run `node tools/pictures.cjs --views lamplight,counter,saloon,gallery --reference path/to/native --before path/to/previous.html --out out/interior`. The left side of the slider switches between the original path-traced picture and the previous build. The right side shows the current WebGL capture. The cameras match, though some props and finishes differ between builds. The original JPEGs stay at their source resolution. Keep review output local or on an owner-only site.

## Render pictures locally

Open the playable export, choose **Views** and press **Save photo** to download a JPEG of the game camera without the controls. The photo uses the current canvas resolution. Let the camera settle for a second after moving. **L** switches between daylight and lamps.

For a repeatable batch, use Node 20+, a locally available Playwright installation and Chrome. From this directory, run `node tools/pictures.cjs` after building the playable file. It opens the local HTML in offline browser contexts and writes four 1920 × 1080 pictures and a self-contained review folder to `out/pictures/`. Open its `index.html` to review the shots or launch the game. No cloud account is required. Keep this generated folder out of Git.

- Build the game with `python tools/play.py` or use `python tools/play.py --repack` after shader edits if the compiled scene is already present.
- Use `node tools/pictures.cjs --game path/to/occidental.html` with an existing playable export. A previous build with the same cameras can be supplied with `--before path/to/previous.html` to enable the comparison slider.
- For a different shot list, try `--views street,saloon,lamplight,bar,counter,whiskey,detail,lamp,gallery`. Choose `--width 960`, `1280`, `1920` or `2560` and a separate folder with `--out`.
- For machines without working graphics acceleration, `node tools/pictures.cjs --software --out out/cpu-photo` requests SwiftShader for one 960 × 540 street picture. Use this only with trusted local builds. CPU rendering can take minutes per shot and make the computer sluggish.

These are captures from the same WebGL renderer as the playable game. Fixed review cameras accumulate subpixel samples to smooth edges after light and reflection updates settle. Movement or a lighting edit invalidates that history. The Performance preset uses single-frame filtering during the walk. The independent Vulkan path tracer below provides a separate reference.

## Shoot a support

Open the playable export with `#strain`. Start with **Side** and fire once at the marked post. Watch the shared beam ends dip, listen for the joints slipping, then follow the deck down to the boardwalk. **Front** and **Gallery** reset the saloon and aim at different bearings. Drag or move to take your own shot. **Overview** keeps the damage in place.

The long balcony, short balcony and gallery use the same graph and hit tests. The first shot deliberately severs the targeted shaft to expose the structural response. [Model details and controls](docs/PLAY.md).

## Whole-building stress test

Open the playable HTML with `#building`. **Cut corner** releases 15 supports at the saloon entrance. Check the roof from above, then **Release all** to remove the remaining ground-level supports. Reset and try **Walk** to damage individual posts and boards. **Stats** shows live timings, peak moving sections and the surviving frame's maximum load relative to its simulated capacity.

This experiment models 208 connected assemblies over a fixed foundation and ground deck. It uses approximate load sharing and debris contacts. [Controls, model limits and repeatable benchmark](docs/PLAY.md).

## Front balcony · four-shot test

Open the playable HTML with `#structure` at the end of the URL. Fire when each prompt appears. The first two shots remove neighboring posts, the third breaks the window and the fourth pierces a board. Select **View from inside** for the light shaft. **Stats** or **P** shows frame and simulation times, draw calls, active bodies, scene size and JavaScript heap where available.

Move or drag to interrupt the guide. Try knocking out two separated posts to see how location changes the outcome. **↻** or **T** restores the test. This experiment covers the five front balcony bays. [Controls and physical limits](docs/PLAY.md).

## Walk into the Occidental · real-time lighting

**Shoot through the east wall.** Select **Walk in** or press **E** at the road. When the crosshair turns gold between the east windows and the walk stops, press **Space**, click or tap **Fire**. Watch the shadow move over the floorboards as the two pieces land. Toggle **L** to check the opening in lamplight. Use **T** or **↻** to try again. Move or drag during the walk to take over.

[**Download the playable HTML from Releases**](https://github.com/Kokanee25/SaltCreekEngine/releases) · [Controls and build instructions](docs/PLAY.md) · [Build again](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/play.yml)

Open `occidental.html` in a desktop browser with WebGL 2. Hold **W** for six seconds, drag to look and click when the crosshair turns gold. On a hosted phone build, use the left stick, drag to aim and tap **Fire**. Shoot individual boards out of the wall and watch the light change. Reset with **↻**.

Press **2** for the lamplit bar or **3** for a close look at the glass chimney, brass and counter. **L** switches between sun and lamplight during play or review. **G** or the **Bounce** button in a review view toggles indirect light. Check the wood under the counter and the wall beside the windows. The indirect light updates as boards come down. **Escape** returns to the spot where you were playing. Touch users can cycle the same cameras with **Views**.

**One square metre of the Occidental.** Press **6** at the bar, **7** for the whiskey, **8** for the coins or **9** for the lamp. Drag to orbit and scroll to zoom. These views use the same real-time scene as the walk-through.

Watch the window frames sweep across the lamp chimney as you orbit. Switch lighting with **L** and allow six frames for the new reflection to settle. Compare the broken highlights on the wood with the sharper reflections in the glass. **3** looks down the row of wall lamps.

This first-person prototype uses the Rust saloon builder and a real-time browser renderer. The images below are offline lighting studies.

## The Occidental bar · one square metre

[**Open the three-image study**](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/bar-1-1) · [Render again](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/bar.yml) · [Study notes](docs/BAR.md)

Start with [the whiskey glass](https://github.com/Kokanee25/SaltCreekEngine/releases/download/bar-1-1/whiskey.jpg) from about 30 cm away. Check how the window reflections bend near the rim. Open [the full arrangement](https://github.com/Kokanee25/SaltCreekEngine/releases/download/bar-1-1/bar.jpg) for the brass lamp and bottle, then [the coins and wood grain](https://github.com/Kokanee25/SaltCreekEngine/releases/download/bar-1-1/detail.jpg).

This offline CPU still-life study uses different materials, cameras and lighting. It cannot establish physical accuracy or gameplay performance.

## The New Occidental · offline ray-traced stills

[**See the new road view and six comparisons**](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-11-1) · [Request a fresh render](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=native.md&title=Render%20the%20Occidental) · [Run locally](docs/OCCIDENTAL.md)

SaltCreekEngine now reads Western's published building plan directly. Rust constructs the saloon and a Vulkan compute shader traces the scene. No Godot installation or exported game is needed. These are static renders with generated geometry and [bundled CC0 material maps](assets/surfaces/README.md). The town and people are absent.

### Wagon road and weathered timber · phone review

Start with the new low view along the wagon tracks. The other six cameras match the previous study. Look for exposed grain along the edges of painted boards, scuffed porch steps and broken drink rings in the varnish. The horizon is a temporary photographic panorama. Each link below opens one 1280 × 720 JPEG.

- [Wagon road at wheel height](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/road.jpg)
- [Street entrance](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/street.jpg)
- [Counter close-up](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/counter.jpg)
- [Saloon floor](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/saloon.jpg)
- [Late sun by the stairs](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/last-light.jpg)
- [Oil lamps at the bar](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/lamplight.jpg)
- [From the gallery](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/gallery.jpg)

The owner can submit **Render the Occidental** to receive a fresh gallery on the same issue. Changes to the native rendering code on main also publish new [phone reviews](https://github.com/Kokanee25/SaltCreekEngine/releases?q=native). The [measurements](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-11-1/native.json) in this review come from a software Vulkan runner.

## Earlier experiments

[**Run tests from your phone**](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=test.md&title=Run%20engine%20tests) · [Results](https://github.com/Kokanee25/SaltCreekEngine/issues?q=is%3Aissue%20%22Run%20engine%20tests%22%20in%3Atitle) · [Latest desktop build](https://github.com/Kokanee25/SaltCreekEngine/releases/latest)

[Godot reference comparison (23 MB PDF)](https://github.com/Kokanee25/SaltCreekEngine/releases/download/occidental-5-1/Occidental.pdf) · [Measurements](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/occidental-5-1)

## Trial 02 · The New Occidental

[**Open the lighting reviews**](https://github.com/Kokanee25/SaltCreekEngine/releases?q=occidental) · [Run another test](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=lighting.md&title=Run%20Occidental%20lighting) · [How it works](tools/occidental/README.md)

Open **Occidental.pdf** on your phone. The first five pages compare midday, late sun, overcast light, oil lamps and a broken wall. Pick **A**, **B** or **same** for each pair. A shows Western's reference lighting. B changes the fill, indirect lighting and shadows in the same Godot scene. The last page gives the test conditions. There is no Unreal render in this trial.

To repeat the test, the owner can submit the issue with its title unchanged. GitHub replies on that issue with the new PDF or a link to the failure log. The hosted runner renders in software. Use the images to judge lighting and a local GPU to measure hardware performance.

## Phone workflow for the storage trial

1. As the repository owner, tap **Run tests from your phone**. Submit the issue with its title unchanged. In GitHub Mobile you can also create an issue titled **Run engine tests**.
2. Check the same issue for the Windows and Linux result, storage table, tested commit and logs. All issues and replies are public.
3. [Review a change](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=review.md) or [leave feedback](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=idea.md). Use the development chat for anything private.

To test another branch, open [Actions → Build and test](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/build.yml) in a browser and select **Run workflow**. Pull requests and branch commits containing `[build]` also run checks. Only a passing push to main publishes a release.

## Trial 01 · Building storage

The Rust benchmark creates 1, 10 and 50 synthetic buildings with 15,697 pieces each. It checks damage isolation and a 32-byte budget per record. The table measures the record buffers alone. Geometry, physics, furnishings and total application memory are outside this trial. The playable hotel is still future work.

## Desktop downloads for the synthetic storage trial

- [Windows ZIP](https://github.com/Kokanee25/SaltCreekEngine/releases/latest/download/SaltCreekEngine-Windows.zip) — extract the ZIP and open **Run.cmd**.
- [Linux ZIP](https://github.com/Kokanee25/SaltCreekEngine/releases/latest/download/SaltCreekEngine-Linux.zip) — extract and run `./saltcreek-engine`.
- [Checksums](https://github.com/Kokanee25/SaltCreekEngine/releases/latest/download/SHA256SUMS.txt) — compare with the downloaded ZIPs.

Both packages include Report.md. Look for all three rows and the message confirming that only one piece took damage per run.

## Develop locally

With stable Rust and Python 3.10+ on Windows or Linux, run `python tools/package.py` from the repository root. The script runs native tests, builds the executable, packages it and verifies the extracted copy. Output goes to `dist/`. For unit tests alone use `cargo test --release --locked`.

CI uses standard GitHub-hosted runners. Temporary artifacts expire after one day. Desktop releases include only the two packages and their checksums. Lighting reviews use separate prereleases.
