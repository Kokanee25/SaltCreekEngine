# One square metre of the Occidental

[Phone gallery](https://github.com/Kokanee25/SaltCreekEngine/releases?q=bar-) · [Render again](https://github.com/Kokanee25/SaltCreekEngine/actions/workflows/bar.yml) · [Earlier Vulkan counter](https://github.com/Kokanee25/SaltCreekEngine/releases/download/native-12-1/counter.jpg)

This is a separate offline reference inside SaltCreekEngine. The square of walnut, tumbler, rye bottle, oil lamp and four coins are arranged for close inspection. The props, placement, lighting and camera differ from the full saloon. The artwork on the bottle and coins is fictional.

| View | What to inspect |
| --- | --- |
| whiskey | The liquid surface, window reflections, thick glass foot and light absorption through the drink |
| bar | The paper label, chimney, wick adjuster and tarnished brass |
| detail | The marks on the varnish, drink ring, reeded coin edges and droplets |

The whiskey lens is about 30 cm from the centre of the tumbler. The scene uses millimetres, a finite aperture and a fixed seed per pixel. Camera positions and focus settings are in `study.json`. The shared wood scan is [credited here](../assets/surfaces/README.md).

## Render on a phone or desktop

From the GitHub Actions link choose **Run workflow** on **main**. A standard Ubuntu runner renders the set and publishes three small JPEGs and the report in a public prerelease. Open the gallery link above and choose the newest bar study.

With the desktop package, run the following from its extracted folder. Use `.\saltcreek-engine.exe` in Windows PowerShell.

```sh
./saltcreek-engine study review 1080 96
./saltcreek-engine study preview 480 8 whiskey
```

From a checkout with stable Rust and Pillow available, run the same render and verify the gallery.

```sh
cargo test --release --locked
cargo run --release --locked -- study out/study 1080 96
python tools/check_study.py out/study 1080 96
```

Use a fresh directory per run. A single-camera render writes its own report. Width is 128 to 2400, sample count is 1 to 1024. Higher counts reduce speckling and cost more CPU time.

## What the image measures

The CPU renderer intersects turned profiles directly. The liquid touches the inner wall below a curved meniscus. Fresnel reflection, refraction, total internal reflection and distance-dependent absorption use the media on each side of the boundary. The integrator samples a window and a flame, traces secondary paths, and splits early glass reflections to reduce variance. A scanned wood texture, procedural wear and normal variation supply small-scale detail.

This is a biased lighting reference. The backdrop uses a procedural room and the direct shadows approximate transmission with straight chords. The renderer limits path length and indirect scattering, estimates split reflections with a simplified shader, caps bright samples, adds highlight bloom and applies an edge-aware filter. It does not solve focused caustics. The glass and lighting have not yet been transferred to the larger Vulkan scene. The timings measure offline rendering and give no gameplay frame rate.
