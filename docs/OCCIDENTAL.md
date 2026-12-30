# The New Occidental in SaltCreekEngine

[Phone reviews](https://github.com/Kokanee25/SaltCreekEngine/releases?q=native) · [Render again](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=native.md&title=Render%20the%20Occidental) · [Render workflow](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/native.yml)

Choose a release beginning with **native**. Each picture opens separately. The repository owner can submit the linked issue unchanged. The reply includes the pictures and run log. Both the request and results are public.

| Image | What to check |
| --- | --- |
| counter.jpg | New close-up of the lamp, bottle labels, tumblers and wood grain |
| street.jpg | Red frontage, sign, wraparound balcony and boardwalk |
| saloon.jpg | Sightline from the windows to the bar, stove and stage |
| last-light.jpg | Corner entrance and light across the stair and card table |
| lamplight.jpg | Bottle silhouettes and highlights on the counter |
| gallery.jpg | The opening between floors and the wheel of lamps |

## Source of the scene

The only game input is [Western's saloon_b.json](https://raw.githubusercontent.com/Kokanee25/Western/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/config/buildings/saloon_b.json) at commit `48771c8`. The loader in `tools/native.py` checks its SHA-256 before the native program reads it. There is no Godot build or asset download. The original reference comparison has a separate workflow.

The native importer reads the storey heights, floor bays, wall runs and openings, stairs, beams, support posts, balcony, gallery rails, stage, fixtures, table and lamp placements, and selected dressing rows. It uses metres, with Y up. The first three cameras follow the previous comparison in building coordinates. There is no simulated clock in these views.

A procedural kit supplies the furniture, shelves, fittings and trim. The shader supplies the grain, surface response, ground and distant ridges. The roof, framing, openings and glazing are simplified. Most back rooms are unfurnished, and the cellar, detailed roof framing, actors, surrounding town, interaction, fire and destruction are outside this first render. The number of shapes includes props and ornamental details. It cannot be compared directly to Western's structural count.

## Run from source

Install stable Rust, Python 3.10+ and a working Vulkan driver. From the repository root run

```sh
python tools/package.py
python tools/native.py
```

The second command downloads and checks the plan once, builds the locked dependencies and writes the six JPEGs and measurements into `out/native/`. Add `--verify` with Pillow installed to check image dimensions, contrast, distinct cameras and file sizes. To reuse an existing copy of the exact plan, pass `--spec path/to/saloon_b.json`. Use the trusted, pinned plan only. The importer is specific to its layout.

## Run an extracted desktop build

Download [the plan](https://raw.githubusercontent.com/Kokanee25/Western/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/config/buildings/saloon_b.json) and save it beside the extracted binary as `saloon_b.json`. Check it against the digest in [the loader](../tools/native.py). No network or Python is needed by the renderer itself. Run these commands from the extracted folder, choosing the one for your platform.

**Windows PowerShell**

```powershell
.\saltcreek-engine.exe render saloon_b.json review 1280 8
```

**Linux**

```sh
./saltcreek-engine render saloon_b.json review 1280 8
```

Append a camera name such as `lamplight` for one view. Use a fresh output folder for each comparison. The binary with no arguments and the Windows Run.cmd still run the storage trial.

## Compare lighting

The first five cameras retain the poses, fields of view and sampling settings from [the previous bounce lighting study](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-4-1). The counter is a new sixth view. It uses a 15 mm aperture and a focal plane through the camera target, with twice the requested samples up to a maximum of 32. The five original cameras remain pinhole views. The close-up has no earlier matching frame.

### Surface and geometry study

The Rust renderer generates three repeatable 512 × 512 material textures for timber, patina and earth. Each RGBA8 layer packs a tone variation, two surface slopes and roughness. Ten levels down to 1 × 1 filter the details with distance. The shader uses the long axis of each board to orient its grain, rotates the perturbed normal back to world space and keeps geometric normals for shadow ray offsets. Patterned wallpaper, felt, labels and card backs use additional shader patterns.

The bar includes a rounded rail, fluting, mirror panels, shelf trim and new counter dressing. The exterior includes turned porch posts, curved brackets, rosettes, barrels, a bench and scrub. These details and the interior curtains are interpretations of the setting. They do not establish historical accuracy. The mirrors use a single extra hit with simplified shading. Glass uses a clear shell and an approximate liquid tint. Sharp shadows, repeated patterns, lens noise and simplified scenery remain visible. There is no matched Unreal frame.

The three mip chains take 4,194,300 bytes of texture data, separate from geometry and probes. This count excludes temporary CPU generation and upload storage, padding and driver allocations. Generation happens once at startup, before the per-camera timer.

To isolate the new lighting pass, render a second time and append `--direct` after the optional camera. For example, run `./saltcreek-engine render saloon_b.json control 1280 8 saloon --direct`. This skips the light grid while retaining the same direct shadows, ambient fill, contact shading and material changes. The street always skips the grid. The `--verify` check also renders small paired controls and checks that each interior, including the counter, changes while the street stays identical.

The grid spans the main room and gallery. At each of 22 × 12 × 23 locations the shader traces 128 directions. It estimates incoming light from openings and a single diffuse bounce from sunlit surfaces by day or lamp-lit surfaces by night. Each location stores the average and three directional terms. Surfaces interpolate the eight nearest samples with a bias toward points in front of the surface. This coarse grid can leak through thin walls and misses some fine detail. The shader still uses an approximate ambient term. Glass chimneys use a single transparent layer without refraction, and reflected surfaces use simplified lighting.

## What the numbers mean

Rust builds a depth-first bounding volume hierarchy (BVH) and uploads it once per run. Each GPU object uses 64 bytes, each node 32 bytes and each light 16 bytes. A leaf references its solid after sorting. A miss skips the entire subtree. The shader traces geometry, sun visibility, near contact shadows, selected lamp shadows, approximate reflections and samples of light through dusty air. Window fill and indirect lighting use approximations. The result is a static lighting study with no full global illumination solver.

`native.json` reports camera parameters, scene upload sizes, the adapter and timings. The 388,608 bytes allocated for the probe grid are reported separately from the scene total. Both exclude the application, scratch allocations, framebuffer, readback and driver. The per-view timer includes command submission, the probe pass where enabled, GPU execution, synchronization and readback. The edge-aware filter and JPEG encoding run afterwards. GitHub uses Mesa's software Vulkan driver on an Ubuntu CPU. Use a hardware render for GPU measurements. Neither set of stills measures interactive gameplay performance.
