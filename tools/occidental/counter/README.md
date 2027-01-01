# A square metre of oak · Occidental counter study

An isolated visual replacement in Godot 4.7.2 Forward+. The [fixture](study.gd) checks the released ValleySaloonBar1 mesh against its bounds in building space. The oak top runs from x 2.11 to 2.95 and z 7.08 to 10.22 metres with its upper face at y 2.045. One square metre around the drink spans the 84 cm width and about 119 cm along the length. The whole 314 cm slab is rebuilt to keep the grain continuous. The previous mesh is hidden during treatment. No change to collision, damage, saves, furnishing batches or the Western repository.

### Use the scene

Extract the kit and copy the **Counter** folder into a Godot 4.7.2 project. Open it in the editor so Godot imports the two GLBs. Place **Counter.tscn** in a furnished scene with a current Camera3D. Keep the rig level and at unit scale. Its origin is the bottle foot on the top surface. The front rail lies 35 cm along local +X. Keep the same camera node while moving. A room map is measured once at startup. This editor-run kit needs the original shader, script, JPG and PNG files on disk. It has no game content, underlying cabinet, camera controller or collision.

The [rounded mesh](deck.gd) uses a 12 mm radius on a 65 mm thick slab. Its projected grid gives the fillets continuous normals. The [finish shader](finish.gdshader) samples the grain, roughness and pore normals of **Wood Table 001** by Dimitrios Savva and Rico Cilliers, [Poly Haven CC0](https://polyhaven.com/a/wood_table_001). The three 1K JPEGs already ship in [the experiment](../../../assets/surfaces/README.md). The 2048 × 4096 map is separate finish detail. [Its generator](wear.py) encodes slopes, abrasion and signed wetness at 0.375 mm spacing. Dry blush and damp prints have different roughness. The wear and stain are authored approximations, with a seed and coordinates fixed relative to the bottle. There is no spill simulation.

The coat filters light from the same six-face [room capture](../glass/README.md) used by Glass 02. The cached capture sees the original bar, and both comparison passes share it. The [planar camera](mirror.gd) tracks the player camera every frame, mirrored about the top plane. Its own transparent HDR viewport contains the bottle, glass, whiskey, label and cork only. It shares their materials and mesh data. The coat samples that texture with a soft, normal-dependent footprint. Other nearby props, actors and changes to the room are absent from this live pass. The old contact patches still require a clear counter. The varnish and bounce response are art-directed approximations.

### Reproduce

Start in SaltCreekEngine with the Python dependencies from [Glass 02](../glass/README.md). If its pair already exists, skip the Blender build. The kit and replay use only the close mesh.

```sh
python tools/occidental/glass/build.py out/Glass-02/kit
python tools/occidental/counter/pack.py out/Glass-02/kit out/Counter-01
python -m unittest discover -s tools/occidental/counter
python tools/occidental/run.py GODOT WESTERN_9079 EMPTY_DIRECTORY --counter out/Counter-01/kit
```

Use a fresh output directory. Only the last step needs the existing Western 9079 export. Add `--quick` for diagnostic controls at 768 × 432. Open the full run's private **Occidental.html** locally. Keep the reports and captures outside Git. For an independent scene check, copy `verify.gd` beside a scratch project's `project.godot`, with the extracted Counter folder in the same directory. Run `godot --headless --import` then `godot --script res://verify.gd` with Forward+.

### Measured in the Occidental · 2027-01-01

One run on the Windows Intel N100 mini PC with Intel UHD Graphics. Native Godot 4.7.2 Forward+ Vulkan, 640 × 360 window, 1280 × 720 game viewport and a 640 × 360 HDR reflection with 2× MSAA. Western 9079, 7,025 members, noon, exposure 0.9 and multiplier 2.8. No browser rendering. These figures diagnose this experiment on this device. Gaming performance is untested.

| Camera | Earlier GPU ms | Rebuilt GPU ms | Main draws both | Mirror draws |
| --- | ---: | ---: | ---: | ---: |
| Window | 352.52 | 317.99 | 302 | 5 |
| Old Rye | 311.59 | 293.00 | 556 | 5 |
| Serving side | 328.33 | 307.13 | 481 | 5 |
| Rail | 352.76 | 339.96 | 652 | 6 |
| Close-up | 339.78 | 302.79 | 188 | 5 |
| Finish | 311.83 | 260.23 | 132 | 5 |

The still columns are ten-sample GPU medians for the main viewport. Additional mirror draws vary with frustum culling. The original window reset measured 308.27 ms, so the apparent improvement lies within the drift of this run. The rebuild was loaded throughout the comparison. The main timings, mirror timestamps, CPU work and image readbacks must not be added together or read as a game frame rate.

In two unpaused 33-frame arcs, mean / median / nearest-rank p95 / worst main viewport GPU readings were 340.46 / 347.54 / 356.77 / 356.77 ms before and 303.22 / 309.69 / 320.95 / 320.95 ms after. The reflection viewport read 2.00 ms at the median. Counters can repeat between frames. The mini PC did not produce smooth gameplay. All 33 camera transforms matched across passes and the reported mirror positions matched their expected positions. This does not measure final display latency.

The new mesh has 3,468 triangles. Mipmapped CPU image data totalled 57,322,153 bytes, including the 32 MiB uncompressed base finish field. Mesh and material setup took 688 ms plus 4,473 ms for the shared Glass 02 room capture. Godot's overall video memory counter went from 2,995,593,728 to 3,021,799,552 bytes following first mirror use. The counter's isolated allocation remains unknown. Compress and share the maps before considering wider use.

The first pass was too red and showed a hard window reflection. The second softens the brightest reflections, blends the room across face boundaries and lifts the paler worn finish. A pixel counts if any channel changes by more than eight levels out of 255. In the window comparison the total change was 675,773 pixels against 5,862 at reset. Relative to per-pixel reset noise the mirror changed 16,419 pixels underneath the tumbler and the wear changed 2,727 pixels on the adjacent wood. These measurements verify visibility only.

The distant highlight remains broad. The opaque screen copy and the cached room still limit the appearance of overlapping glass. The game logged two bed slat warnings at startup. Shutdown after the final capture reported seven texture handles, 223 object instances and 13 resources still in use. The same counts appeared in Glass 02. The cause is unresolved.

### What to inspect

Start at Window and drag the divider underneath the glass. At Old Rye, watch the bottle base. Wear compares unmarked and distressed varnish. Varnish isolates room reflections without the local pair. Reflected pair isolates the extra camera. Reset restores the original slab. Rail reveals the roundover, and Camera arc compares nine saved positions from two 33-frame passes in the running game. Both passes use the Glass 02 pair with fixed noon lighting, no inspection lights and a fixed exposure. The six still views use a paused scene. The moving camera uses scripted poses with the simulation unpaused, time of day fixed and people hidden. The viewer displays JPEGs. The [checker](review.py) compares the PNG captures.
