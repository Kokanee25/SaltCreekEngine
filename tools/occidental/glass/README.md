# Occidental glass lab · Salt Creek Old Rye

One original whiskey bottle and a pressed tumbler for review. The glass vessels, cork, paper and two liquid volumes are separate meshes. All coordinates use metres, with the base on the ground plane. The 273 mm bottle reaches 280 mm with the cork. The tumbler is 63.45 mm tall with a 63.8 mm rim diameter. Sizes, the Hart label and its valley illustration are design choices for the game.

The [Met's 1850–60 whiskey tumbler](https://www.metmuseum.org/art/collection/search/9809) informed the idea of a small pressed glass. The [Chambers bottle study, page 20](https://sha.org/bottle/pdffiles/A%26DHChambers.pdf#page=20) discusses cylindrical whiskey bottles with applied finishes in the 1870s and 1880s. These are references for form and technique. No museum imagery, game files or third-party models are embedded. The original type layout uses installed serif fonts, with no font files bundled.

For close inspection, compare the [museum photograph](https://collectionapi.metmuseum.org/api/collection/v1/iiif/9809/18460/main-image) and this [light amber Western fifth with an applied top, catalogued circa 1879–1887](https://auction.goldengatebottles.com/Lots/Details/7019). The new bottle carries an original paper label in place of that example's embossing.

## Room optics · Glass 02

Run **Optics.tscn** in a furnished Godot 4.7.2 Forward+ scene, on a clear level counter at the bottle base. It wraps **Barware.tscn**, which still loads the original comparison material. Keep the parent at unit scale and the pair upright. The room must be ready when this scene enters the tree. Include both scenes, the scripts, all shaders and the six models in selected-resource exports. No Western assets are required by the kit.

1. [Room sampler](optics.gd) renders six 256-pixel square views at the bar, omitting the pair itself. A temporary HDR viewport shares the parent world. It uses a linear tone map with unit exposure, disables glow and colour adjustments and builds a filtered texture array. The upper hemisphere, weighted by solid angle, supplies the colour and dominant direction. This uses the room rendered from one point, including geometry outside the player's view. It misses nearby parallax and the pair reflecting itself.
2. [Glass and whiskey](optics.gdshader) use the world-space reflection direction, Fresnel weighting and a refracted ray clipped to the cylindrical sides or end caps of the pour. Path length attenuates blue and green more quickly than red. Opaque screen colour, the room, a single internal return and a near-base scattering approximation provide transmitted colour. The response gain of three is an artistic setting. The analytical cylinder omits the exact pressed flutes. Other transparent surfaces do not appear in the screen copy.
3. [Tabletop shader](contact.gdshader) uses a small horizontal receiver per vessel. A soft footprint follows the glass. An amber pattern follows the measured incoming light direction. This is an approximation to a caustic. It assumes an unobstructed tabletop and uses explicit draw order with depth testing disabled for the receivers. Hands, clutter, ledges or a lifted glass can break the illusion. Keep this setup isolated from gameplay.
4. Shading responds to camera motion every frame. The room stays cached until the caller awaits `refresh()` after a change in lighting or position. This hides the pair during six renders and reads back each face. Capture during loading for the current prototype. A moving person or a new hole will not immediately change the room map.

### Repeat the comparison

Build a fresh kit as below, then run the following command. A quick run checks setup only. The full run writes a local HTML comparison, stills, room faces, raw measurements and a summary. Keep these outside Git.

```sh
python tools/occidental/glass/build.py out/Glass-02/kit
python tools/occidental/glass/package_kit.py out/Glass-02/kit out/Glass-02/Barware.zip
python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --optics out/Glass-02/kit
```

The [fixture](study.gd) uses the existing game's noon lighting, a fixed close lens and matched exposure without the previous two inspection lights, surface replacements or daylight compositor. It hides people for isolation. The released bottle and shot glass are hidden before either comparison. Both sides use the same 24,816 triangles from Glass 01, with the earlier shader on the left. Four still cameras run paused. The game then resumes for two scripted arcs of 33 frames each. Time of day stays fixed, player controls are disabled and the viewer offers nine matching positions. GPU samples cover the game viewport. Synchronous image readback and the fixed simulation step preclude a playability claim.

The [reviewer](optics.py) checks camera poses, settings, frame order and treatment switches. Disabling the mirror term leaves refraction enabled. Disabling absorption keeps the optics of the vessel. The contact comparison holds projected light off to isolate the shadow, then compares the shadow alone with the combined result. It checks signed changes in the lower two thirds of each counter or window image. At least six 20 × 20 patches in a view must exceed four red-channel levels above reset variation in the expected direction. These checks establish a visible response. They cannot judge realism.

### Glass 02 observations · 2027-01-01

Windows mini PC with Intel N100 and Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan, native 640 × 360 window and 1280 × 720 subviewport. Western 9079 loaded 7,025 members. Noon, exposure 0.9, multiplier 2.8. The following are repeatability diagnostics on this device. They do not set a target for the game. Each still entry gives median whole-viewport GPU milliseconds over ten frames and visible draw calls in that viewport.

| Camera | Earlier ms | New ms | Earlier draws | New draws |
| --- | ---: | ---: | ---: | ---: |
| Window | 334.73 | 351.51 | 300 | 302 |
| Counter | 279.86 | 310.93 | 130 | 132 |
| Close-up | 318.78 | 339.74 | 186 | 188 |
| Pair | 304.97 | 312.28 | 554 | 556 |

The two additional draws are the receivers. The room texture payload with mipmaps was 3,145,716 B. Capture, integration and upload took 4,453 ms including six scene draws and readback. Both sides had that map loaded. The first window reset fell to 290.52 ms, so timing drift alone can exceed a treatment difference. Do not subtract these medians to price a shader.

Across 33 unpaused frames per shader, mean / median / nearest-rank p95 / worst viewport GPU time was 314.25 / 319.16 / 339.51 / 342.26 ms before and 335.60 / 342.01 / 362.71 / 363.39 ms after. The machine did not deliver smooth motion. These are single passes on integrated graphics. The close-up changed 114,781 pixels when reflection was disabled and 65,849 when absorption was disabled. Reset changed zero at the same threshold of over eight levels in any channel.

I rejected the first room pass because the liquid was nearly black. I then changed the lighting output and tested three response gains at the same exposure. The selected gain retains variation in the whiskey without the old orange rim. The first tabletop test drew the receivers with no clear change on the wood. Its noisy pixel counts passed an early test. The stricter patch check rejected it. The final run uses a flat receiver, changed draw order and a broader light pattern. The close camera still shows vertical streaks on the pressed glass. The paper label is dark at this end of the bar.

In the window view 63 patches darkened with the shadow and 23 brightened when the projected light was enabled. The counter view gave 86 and 50. The acceptance check further restricts the count to unobstructed wood in x = 300–499 and y = 440–659. The window gave 26 and 16 patches in that region, the counter gave 32 and 23. Both effects must clear six patches independently in both views.

The game logged two bed slat warnings at startup. After capture, shutdown reported seven texture handles, 223 object instances and 13 resources still in use, the same counts as Glass 01. The cause remains unresolved.

## Original pair · Glass 01

Copy the **Barware** folder from the kit ZIP into a Godot 4.7.2 Forward+ project. Let it import, then instance **Barware.tscn**. Keep the relative paths. The root is at the bottle base, with the front facing local +X. The tumbler is 132 mm toward +X and 124 mm toward −Z. For a different level set the root's `level` before adding the instance to the scene tree. For example, instantiate the scene, set `pair.level = 1` and then call `add_child(pair)`. Reload to preview in the editor. Level choice is manual.

The [runtime](barware.gd) assigns the Godot shader by part name. Keep those names. For a packaged Godot game, include the six GLBs and shader explicitly in the export if using a selected-scene preset because they load dynamically. A lit, opaque 3D background is important. A blank material preview will give misleading results.

- The [Blender source](build.py) revolves closed profiles through the underside, lip and interior. It checks manifold topology, winding and nonzero face area. The paper is a deliberately open curved sheet. The pressed panels soften at the top, with slight irregularities and seam ridges on the bottle. The stationary pours include raised edges at the walls.
- The [shader](glass.gdshader) offsets a sample of the opaque screen, blends highlights from the scene and approximate window shapes, and attenuates channels over an estimated liquid chord. The glints are attached to prop space. This is an approximation. It misses off-screen geometry and other transparent surfaces in refraction. There is no caustic transport, fluid simulation, pickup logic, fracture, collision or automatic level switching. Test rotation, sorting, shadows and overlaps before considering game use.
- The GLBs have fallback materials. The appearance in Godot depends on the supplied shader. The editable Blender master has packed label and cork images. Its layout separates the pair for editing.

## Build and check

Run the commands below from the SaltCreekEngine root. The build used the Blender 5.3.1 Python module, Python 3.13, NumPy and Pillow. Install those in an isolated environment. The label uses Georgia when available, then system serif fallbacks. Regeneration with another font will differ. Use a fresh local output folder.

```sh
python tools/occidental/glass/build.py out/Glass-01/kit
python tools/occidental/glass/package_kit.py out/Glass-01/kit out/Glass-01/Barware.zip
python -m unittest discover -s tools/occidental/glass
python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --barware out/Glass-01/kit
```

For the standalone smoke test, unpack the ZIP into a scratch project containing a minimal `project.godot`, with `Barware` directly under the project root. Copy `verify.gd` from the source directory beside `project.godot`. Run `godot --headless --import` then `godot --headless --script res://verify.gd` there. This exercises the packed-scene import path. The Western harness loads the same GLBs using GLTFDocument.

## Mesh costs

| Pair | Indexed triangles | Vertex and index data | GLBs on disk |
| --- | ---: | ---: | ---: |
| 0 · close | 24,816 | 583,104 B | 1,819,448 B |
| 1 · medium | 8,000 | 192,864 B | 1,429,184 B |
| 2 · far | 2,572 | 65,352 B | 1,301,648 B |

Counts come from the GLB accessors and buffer views. Each bottle includes the same texture images. Mesh bytes exclude textures and engine allocations. All three levels reside together during comparison, so viewport video memory cannot isolate the per-prop cost.

## Occidental setup

Use the same Godot 4.7.2 editor and local Western 9079 export as the [daylight lab](../daylight/README.md). Only the capture harness needs Western. It pauses the game, uses the Lab 03 room settings and moves the existing shot glass next to the quart bottle for framing. It temporarily hides the old bottle shell and three separate batch instances for the new pair. The existing bottle and glass are used for both the first and reset captures. Their triangle count is unmeasured.

The unlit end of the counter made the first comparison much too dark. A second attempt exposed the props but produced glaring highlights, and the far background focus blurred the transparent bottle neck. The review uses two softer inspection lights shared between all conditions. This demonstrates the materials under controlled illumination. It cannot predict how the pair reads under every in-game light. The original shot glass and new pressed tumbler also differ in size.

Open the self-contained `Occidental.html` in the capture directory for the private inspection. Compare the pair, then the detail view. Toggle medium and far at the close camera to expose silhouette changes. This is a deliberate stress case. Drag the divider or tap Before and After. Reset returns to the original pair with the same framing. Measurements use PNGs. The viewer embeds JPEGs. A changed pixel exceeds a difference of 16 out of 255 in at least one display channel. The reviewer rejects missing comparisons, a stale daylight pass, mismatched exposure, changes in camera between treatments, missing detail levels or a reset changing more than 2% of pixels.

## Local validation · 2027-01-01

Windows mini PC, Intel N100 with Intel UHD Graphics, Godot 4.7.2 Forward+ Vulkan, native 640 × 360 window, 1280 × 720 subviewport. Western build 9079 loaded 7,025 members. Noon, exposure 0.9, multiplier 2.8. Each row reports total frame draws and median GPU time for the entire subviewport over ten samples in one paused run. Use these diagnostics only to reproduce the test. The sign of the timing difference reverses between cameras. Neither the isolated prop cost nor gaming performance can be inferred here.

| View and condition | Draws | Viewport GPU ms | Pixels changed |
| --- | ---: | ---: | ---: |
| Pair · original | 1,748 | 318.18 | — |
| Pair · close mesh | 1,765 | 320.88 | 12.09% |
| Pair · medium mesh | 1,764 | 316.51 | 12.06% |
| Pair · far mesh | 1,764 | 315.21 | 12.06% |
| Pair · restored | 1,748 | 318.59 | 0.00% |
| Detail · original | 1,526 | 345.56 | — |
| Detail · close mesh | 1,544 | 342.82 | 30.52% |

The counter shot showed a distinct cork, neck and fill line. The new label faces the camera more directly. Increasing the paper clearance removed visible intersections on the simplified bottle. The base of the tumbler still looks uniform and its contact with the wood is weak. The far mesh catches larger glints. Compare those features under camera motion and remove both inspection lights before deciding whether to extend the set.

All seven captures validated. Godot reported 2,920,204,928 bytes of video memory throughout, with every level loaded. Two pre-existing bed slat warnings appeared during startup. After capture, shutdown reported seven leaked texture handles, 223 object instances and 13 resources still in use. Attribution remains open. The separate headless Godot project imported the packaged scene and verified all three levels. The offline viewer passed condition switching and divider checks in headless Chrome at widths of 390 and 1,200 pixels.
