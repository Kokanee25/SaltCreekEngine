# The New Occidental in SaltCreekEngine

[Phone reviews](https://github.com/Kokanee25/SaltCreekEngine/releases?q=native) · [Render again](https://github.com/Kokanee25/SaltCreekEngine/issues/new?template=native.md&title=Render%20the%20Occidental) · [Render workflow](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/native.yml)

Choose a release beginning with **native**. Each picture opens separately. The repository owner can submit the linked issue unchanged. The reply includes the pictures and run log. Both the request and results are public.

| Image | What to check |
| --- | --- |
| counter.jpg | Fluted lamp, refracted glass, liquid depth and close-up grain |
| street.jpg | Faded siding and worn porch steps in front of the saloon |
| road.jpg | New low view of the wheel channels, gravel and opposite fence |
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

The second command downloads and checks the plan once, builds the locked dependencies and writes the seven JPEGs and measurements into `out/native/`. Add `--verify` with Pillow installed to check image dimensions, contrast, distinct cameras and file sizes. To reuse an existing copy of the exact plan, pass `--spec path/to/saloon_b.json`. Use the trusted, pinned plan only. The importer is specific to its layout.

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

The new road view places the camera 0.62 m above the zero datum. The six matched views use the camera poses, lens settings and sample counts from the [previous cottonwood study](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-10-1). The counter uses a 15 mm aperture focused through the camera target, with twice the requested samples up to 32. Other views use a pinhole camera.

### Surface and geometry study

The renderer embeds [three Poly Haven material sets and a daylight panorama](../assets/surfaces/README.md). Each surface uses diffuse, OpenGL normal and roughness inputs at 1024 × 1024. The renderer linearizes the diffuse maps and packs roughness into their alpha channels before filtering. The GPU holds seven 512 × 512 layers, including procedural patina and ten mip levels down to 1 × 1. The floor samples narrow strips of the plank scan. The counter, stained wood and painted trim follow the grain of the finer scan. Weathering follows the grain and sawn edges, with vertical stains aligned across siding boards. The floor has a worn path through the saloon. The varnish on the bar carries broken glass rings and fine scratches.

The road mesh covers 40 × 9 m. Its 5,184 triangles follow four wheel channels with denser rows at the banks. The geometry participates in primary, shadow and reflection rays. World-space texture coordinates continue across the road and flat lot. Two scales of the dry ground scan vary the gravel and soil, with darker material and reduced roughness in the ruts. The 1,120 loose stones sit on the triangulated surface. Ruts are static and do not simulate soil movement or wagon physics.

The renderer decodes the 2048 × 1024 Radiance file to linear RGB9E5 at startup. Daylight views use this panorama for the distant landscape, reflections and ambient light, including sky samples seen by the diffuse probes. It rotates with the benchmark sun's azimuth. The original sun elevations remain fixed. The distant landscape is a placeholder, and the direct sun is a separate light. There is no matched Unreal frame.

The two bar lamps use revolved profiles for the fluted brass reservoirs and shaped chimneys. The curtains are fixed draped meshes. Smooth triangle normals are stored in two 16-bit components per vertex. Mesh faces share the same acceleration structure as the analytic shapes. The scenery and props are interpretations of the setting.

Glass uses angle-dependent Fresnel reflection and the lateral displacement of a ray crossing a thin local slab at each detected surface. Liquid absorption follows the refracted path to the far side of its cylinder. This approximation omits repeated internal reflections, lens-like focusing by curved glass, and caustics. The mirrors use simplified secondary shading. The stills can show fine shadow noise, repeating grain and light leaks.

The seven mip chains take 9,786,700 bytes and the panorama adds 8,388,608 bytes. These numbers exclude temporary CPU decoding and upload storage, padding and driver allocations. Scene, lighting and texture counts are separate. Decoding happens before the per-camera timer.

### Street vegetation

Nine fixed-seed cottonwoods grow around the lot. Bending trunks split into leaders, limbs and small twigs. Each twig carries sprays of cutout foliage with varied autumn colour. The same mask applies to camera rays, reflections, probe rays and shadows. The leaf material approximates sunlight transmitted from behind. The trees and bunchgrass add 8,149 analytic shapes and 1,043,072 bytes of scene buffers including BVH nodes. The trees are static and the leaf sprays are intended for street distance.

### Lighting controls

The default interior render uses two diffuse passes. Add `--single` to stop after the first or `--direct` to skip both. The ambient approximation, exposure, shadows, geometry and cameras stay fixed. For example, render the same view three times.

```sh
./saltcreek-engine render saloon_b.json two 1280 8 saloon
./saltcreek-engine render saloon_b.json one 1280 8 saloon --single
./saltcreek-engine render saloon_b.json control 1280 8 saloon --direct
```

The grid spans the main room and gallery. At each of 22 × 12 × 23 locations the first pass traces 128 directions to collect light from openings, emissive surfaces and directly illuminated materials. Each probe stores the mean and three directional terms. A second dispatch traces the same directions to nearby surfaces. At each hit it samples the finished first grid with the surface normal, weights that light by diffuse reflectance and accumulates it in a separate bank together with the first result. It skips sky and emissive hits. Surfaces interpolate eight probes with a bias toward locations in front of the surface. This approximation can leak through thin walls and misses fine indirect shadows.

`--verify` renders all three modes at 320 × 180. It checks for a measurable image change with each pass, a positive mean luma gain on the second pass in every interior and identical decoded images for each of the two exteriors. Both exterior views bypass the interior grid.

### Scene buffers

Rust builds a depth-first bounding volume hierarchy (BVH) and uploads it once per run. Each GPU primitive uses 64 bytes, each node 32 bytes and each light 16 bytes. Each triangle also uses 48 bytes in a separate vertex buffer included in the scene total. A leaf references its primitive after sorting. A miss skips the entire subtree. The shader traces geometry, sun visibility, near contact shadows, selected lamp shadows, approximate reflections and samples of light through dusty air. Window fill and indirect lighting use approximations. The result is a static lighting study with no full global illumination solver.

`native.json` reports camera parameters, scene upload sizes, the adapter and timings. The 777,216 bytes allocated for the two probe banks are reported separately from the scene total. Both exclude the application, scratch allocations, framebuffer, readback and driver. The per-view timer includes command submission, the probe pass where enabled, GPU execution, synchronization and readback. The edge-aware filter and JPEG encoding run afterwards. GitHub uses Mesa's software Vulkan driver on an Ubuntu CPU. Use a hardware render for GPU measurements. Neither set of stills measures interactive gameplay performance.
