# The Occidental in real time

Hold forward from the road for about six seconds. Walk up the steps and through the corner entrance. Stop and turn left towards the windows. Aim at a vertical board until the gold crosshair reads **Wall board**. Shoot and look through the opening. Try three adjacent full-height boards away from the framing for a gap wide enough to walk through.

- On a phone, open the hosted page in a WebGL 2 browser and rotate to landscape. Push the left stick up, drag on the scene to look, then tap Fire. Tap Reload or the reset arrow as needed. Some mobile file previews cannot run downloaded HTML.
- On a computer, open the downloaded HTML in a browser. Use WASD, left Shift to run, and drag to look or select Capture mouse. Click or use Space to fire at the centre. R reloads and T restores the saloon. Escape releases the mouse.
- Six rounds per load. The revolver reloads automatically when empty. Reloading the page clears all damage.

## Build

Use stable Rust, Python 3.10+ and Node 20+ from the repository root.

```sh
python tools/play.py
node tools/test_play.cjs
python -m http.server 8000 --bind 127.0.0.1 --directory out/live
```

Open http://127.0.0.1:8000/ on the build machine. The first command verifies the same pinned public plan as the native renderer. Use `--spec PATH` for a local copy or `--repack` after changing only the web code. The resulting `out/live/index.html` includes all geometry, scripts, textures and sky. Host just this file over HTTPS for phone play. The Play the Occidental action on main creates a downloadable prerelease.

## Scope

Rust compiles the plan, street and cottonwoods into a little-endian scene. In this variant the 1,569 wall boards replace the continuous wall backing. Each has an ID within this export. The 60 Hz JavaScript simulation uses the same shapes for walking, shot queries and rendering. The first solid hit wins. A detached board leaves the stationary draw list, collision grid queries and sunlight shadow pass together. The spatial grid keeps the original records for reset.

WebGL 2 draws instanced geometry, textured surfaces, a sky panorama, sunlight and local lamps at adaptive resolution. The FPS counter measures displayed browser frames separately from the simulation. Visual quality differs from the offline path tracer. See the [surface credits](../assets/surfaces/README.md).

Collision and stairs are approximate. Doors, glass, posts and furniture stay fixed. Loose boards and splinters use a short gravity animation with a simplified landing height. They cannot block another shot. No structural collapse, projectile penetration, saves or NPCs yet. The Node checks use the exported scene and cover entry, occlusion, a walkable breach, reset and ammunition. Browser and device performance require separate checks.
