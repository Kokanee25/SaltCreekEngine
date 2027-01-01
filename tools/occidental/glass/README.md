# Occidental glass lab · Salt Creek Old Rye

One original whiskey bottle and a pressed tumbler for review. The glass vessels, cork, paper and two liquid volumes are separate meshes. All coordinates use metres, with the base on the ground plane. The 273 mm bottle reaches 280 mm with the cork. The tumbler is 63.45 mm tall with a 63.8 mm rim diameter. Sizes, the Hart label and its valley illustration are design choices for the game.

The [Met's 1850–60 whiskey tumbler](https://www.metmuseum.org/art/collection/search/9809) informed the idea of a small pressed glass. The [Chambers bottle study, page 20](https://sha.org/bottle/pdffiles/A%26DHChambers.pdf#page=20) discusses cylindrical whiskey bottles with applied finishes in the 1870s and 1880s. These are references for form and technique. No museum imagery, game files or third-party models are embedded. The original type layout uses installed serif fonts, with no font files bundled.

For close inspection, compare the [museum photograph](https://collectionapi.metmuseum.org/api/collection/v1/iiif/9809/18460/main-image) and this [light amber Western fifth with an applied top, catalogued circa 1879–1887](https://auction.goldengatebottles.com/Lots/Details/7019). The new bottle carries an original paper label in place of that example's embossing.

## Try the kit in Godot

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
