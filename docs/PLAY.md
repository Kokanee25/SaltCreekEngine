# The Occidental in real time

## Post and beam test

Open `#strain` in landscape. Press **Space**, click the scene or tap **Fire** once. Each location button resets the building and lines up a real shot. Drag to aim elsewhere, or walk with WASD or the touch stick. **T** or **↻** repeats the current starting point. **Overview** or **E** shows the whole building without resetting damage.

| Starting position | Expected result from the lined-up shot |
| --- | --- |
| Side (1) | The two 4.44 m balcony spans sag together and their joints slip. After about 2.2 simulated seconds both tear free. The low ends strike first and the outer ends follow. |
| Front (2) | Two shorter spans dip, rebound and hold with about 9 cm of deflection. Aim at an adjacent post to drop the bay between them. |
| Gallery (3) | A floor section gives way. A second follows as its load path changes, carrying two upstairs wall panels down. |

The sag readout tracks the largest free-tip displacement before detachment over the current run. **Stats** shows moving sections, peak motion count and current demand relative to estimated capacity. A post hit splits the shaft at impact height, leaving its bottom anchored. A shot at trim alone cannot sever a post. Instant severance from one round is a test shortcut.

`web/flex.js` shares one vertical displacement and velocity between spans at each lost balcony post. Spring stiffness scales with inverse span length cubed. Bending demand is reaction times lever arm. Sustained excess demand causes slip, softening and eventual release. A sudden loss of all support also releases a section. Joists pitch toward a missing bearing, and supported partitions and roof sections follow the vertical movement underneath. Creaks respond to accumulated slip. A falling balcony retains its inclination and pivots about the first edge that contacts the deck. Only the camera positions and initial aim are preset.

## Whole-building stress test

Use `#building` on the game URL. Open **Stats** or press **P** to see the frame interval, fixed-step CPU time per rendered frame and number of moving sections. The scene file size is the packed input. The optional JS heap reading excludes GPU allocations and is only an estimate.

1. Select **Cut corner** (**C**) in the street view. This removes the anchorage of nine posts and six wall sections around the entrance. The simulation decides which other sections lose support or exceed capacity. Wait for motion to stop. The reference run leaves 158 of 208 sections supported and drops 9 of 40 roof sections.
2. Switch to **Roof** to inspect the opening, then **Rear** to check the far wall. **V** cycles views while the simulation runs.
3. Select **Release all** (**X**) for the remaining lower supports. Use **↻** (**T**) to restore the original building. Try **Release all** first for the highest simultaneous load.
4. Select **Walk** (**E**) for the normal street entrance, then shoot posts or wall boards. Two adjacent porch posts can release the bay between them. The first shot through a board cuts a hole. Hit intact wood again to split it. **Overview** (**E**) returns to the stress controls without rebuilding.

### What moves

`web/building.js` derives 92 wall panels, 25 posts, 39 upper deck and gallery sections, 9 balcony spans, 3 stair flights and 40 roof panels from the exported geometry. It divides the continuous roof slab, long joists and floor surfaces along bay boundaries. All 1,569 wall boards retain individual hit tests. Window frames, trim, rails and selected furnishings follow the supporting assembly. The foundation, ground flooring, low entry steps, boardwalk and much of the bar dressing are fixed. Baked lace curtains are omitted in this mode.

Load travels down the available bearing paths. An upper floor can bridge one adjacent bay and the roof can bridge two. Volume approximates weight. Capacity is calibrated from the intact load and reduced as boards are lost. The graph is solved on changes, with fixed-step motion while the frame flexes or falls. Gravity, a single pitch axis and a coarse resting-debris height field approximate collapse. Pieces can overlap, particularly during simultaneous impacts. Connections represent groups of fasteners. Individual nails, mutual rigid-body collisions and calibrated timber strength are outside this model.

The building mode caches fixed scenery in a separate 2048-square sun depth buffer, then adds the changing structure to the live depth map. Sun shadows update during motion. Indirect lighting and the counter lamp shadow maps refresh on edits and at rest. Lamp emission positions remain authored. The existing balcony test and regular walk-in mode retain their original shadow resolution.

### Repeatable checks

After packaging the playable scene, run `node tools/test_play.cjs` for graph coverage, weight conservation, shooting, collision, deterministic replay and reset. With Playwright and Chrome available, run `node tools/check_live.cjs` for browser controls and rendering, then `node tools/bench_building.cjs` for fixed 1280 × 720 timing.

The benchmark opens `?bench#building` and `?bench=posts#strain` to disable adaptive resolution and record frame intervals from the running game. It samples intact and settled views for about 2.4 seconds each, then tests each firing position. Each motion window extends through the first frame interval after motion stops. FPS uses total elapsed frame time. The p95 and worst intervals are in milliseconds. Simulation CPU excludes draw submission, input handlers and GPU execution. Draw calls cover all passes. The game caps catch-up at six fixed steps per frame, so long stalls can slow simulated time.

## Balcony test

Append `#structure` to the hosted or local game URL. In landscape, tap **Fire** after each new prompt. On desktop use **Space** or click. The guide waits for the player to shoot and aims at the next target. Walk or drag to take over. Reset with **T** or **↻**.

1. Break the first post. Watch both beams that share it.
2. Break the adjacent post. The unsupported middle bay drops and comes to rest against the porch and bench. Try approaching it along the boardwalk.
3. Shoot the window behind the fallen rail. The frame remains after the glass breaks.
4. Pierce the wall. Select **View from inside** and switch the light to see the difference. **Return to game** brings you back to the street.

Two separated supports should cause sag without collapse. Try this after reset by dragging to aim manually. In this mode a first hit on an intact board cuts a small opening. A later strike on the remaining wood breaks the board. Up to 24 cuts are available per reset. The regular walk-in route still splits a board on the first hit.

**Stats** or **P** shows mean browser frame interval, CPU time for fixed simulation steps per frame and draw submissions across all passes. Active bodies counts moving balcony sections, loose timber and small fragments. The scene file size measures the packed input. JS heap is an optional browser estimate. Neither reports total process or GPU memory.

### How the structure works

`web/structure.js` joins five exported front beams to six posts. The end returns stay anchored. The continuous deck and three rails are split at the beam ends. Each bay carries its balusters. A missing bearing leaves a damped spring at that end. Removing both lets gravity act on both endpoints. Contact impulses use the point of contact along the span. The porch, fixed furnishings and resting timber can arrest the fall. Once settled, a bay stops stepping. Its transformed collision bounds remain active.

Moving sections update sun shadows. While facing the facade from outside, the front panes sample a planar reflection of the porch. The interior view estimates scattering along the sun ray through the latest front cut and uses the shadow map for visibility. The diffuse voxel grid is too coarse to resolve individual holes. Broken glass uses short-lived triangular fragments.

This is a localized model with tuned failure rules. One hit releases a test post, the deck and rail stay joined, and each bay rotates in one plane. Contacts use approximate bounds and can overlap. The rest of the building remains fixed. The test does not predict real construction failure.

## Walk-in wall test

Choose **Walk in** or **E** at the starting point. The guided route uses the usual movement and collision checks. It turns to face the boards between the east windows. Wait for the firing prompt and shoot once. Look for the dust at the split, the changing shadow, the glint on the floor and the longer piece rocking as it lands. Try the sun/moon control after the wood settles. Walk, look or shoot to interrupt the route at any time.

Opening the game at `#breach` selects east daylight from the street. The guided walk selects the same light. It leaves the trigger under player control. To replay, reset and select **Walk in** again.

Hold forward from the road for about six seconds. Walk up the steps and through the corner entrance. Stop and turn left towards the windows. Aim at a vertical board until the gold crosshair reads **Wall board**. Shoot and look through the opening. Try three adjacent full-height boards away from the framing for a gap wide enough to walk through.

- On a phone, open the hosted page in a WebGL 2 browser and rotate to landscape. Push the left stick up, drag on the scene to look, then tap Fire. Tap Reload or the reset arrow as needed. Some mobile file previews cannot run downloaded HTML.
- On a computer, open the downloaded HTML in a browser. Use WASD, left Shift to run, and drag to look or select Capture mouse. Click or use Space to fire at the centre. R reloads and T restores the saloon. Escape releases the mouse.
- Six rounds per load. The revolver reloads automatically when empty. Reloading the page clears all damage.

## Compare the light

Use **L** or the sun/moon button to change lighting. Press **G** or select **Bounce** in a review view to compare with and without the new indirect light. Try **1** in daylight and look beneath the gallery. Try **2** at night and inspect the woodwork below the bar lamps. Direct lights, the minimum ambient term, atmospheric scatter and reflections remain active either way. **V** or **Views** steps through nine live cameras. Select **Return to game** or press Escape to resume. Reviews pause the simulation without discarding damage or moving your character. The display returns to the previous gameplay lighting on exit.

| Key | Camera and optional URL fragment | What to inspect |
| --- | --- | --- |
| 1 | Saloon `#saloon` | Daylight on the card tables and stove |
| 2 | Lamplight `#lamplight` | Pools of warm light and back-bar mirrors |
| 3 | Counter `#counter` | Brass, chimney glass, bottle labels and varnish |
| 4 | Street `#street` | Painted boards and dusty window reflections |
| 5 | Gallery `#gallery` | Light across both storeys |
| 6 | Bar `#bar` | The one-square-metre counter study under the first lamp |
| 7 | Whiskey `#whiskey` | Refraction, the fill line and the thick foot of the glass |
| 8 | Detail `#detail` | Coin relief, contact shadows and worn varnish |
| 9 | Lamp `#lamp` | Filler cap, spring clips and the thumbwheel beneath the flame |

In views **6–9**, drag to orbit the subject. Use the mouse wheel to zoom or press the same number to reset. The flame continues to move during review. The same objects appear when you walk to the bar.

The turned meshes have small variations around the circumference. The glass lip, scalloped heel and coin nicks change silhouettes. The height of the liquid stays level. The renderer approximates refraction through two surfaces at the upper wall and estimates the distance through the pour separately. It can lose detail at grazing angles. Wear, droplets and label stains stay fixed. The artwork and coin dies are fictional.

Views **1–5** use the [Vulkan reference](https://github.com/Kokanee25/SaltCreekEngine/releases/tag/native-14-1) camera positions and vertical fields of view. Use a 16×9 window to match framing. Review cameras render at the full configured pixel budget. Gameplay adapts to frame time, so compare both frame rate and actual drawing-buffer size.

## Build

Use stable Rust, Python 3.10+ and Node 20+ from the repository root.

```sh
python tools/play.py
node tools/test_play.cjs
python -m http.server 8000 --bind 127.0.0.1 --directory out/live
```

Open http://127.0.0.1:8000/ on the build machine. The first command verifies the same pinned public plan as the native renderer. Use `--spec PATH` for a local copy or `--repack` after changing only the web code. The resulting `out/live/index.html` includes all geometry, scripts, textures and sky. Host just this file over HTTPS for phone play. The Play the Occidental action on main creates a downloadable prerelease.

For an optional browser test, run `node tools/check_live.cjs` with Chrome and the Playwright package available. You can pass a downloaded HTML path. It compares lit pixels before and after toggling bounce and checks that restoring it recovers the same image. It exercises the live page at a 1280 × 720 viewport, reports the internal widths, mean browser frame rate and 95th percentile frame interval during the approach, fires, reports the slowest of 12 frames starting at impact, switches views and resets. It needs no server.

## Scope

Rust compiles the plan, street and cottonwoods into a little-endian scene. In this variant the 1,569 wall boards replace the continuous wall backing. Each has an ID within this export. The 60 Hz JavaScript simulation uses the same shapes for walking, shot queries and rendering. The first solid hit wins. A detached board leaves the stationary draw list, collision grid queries and sunlight shadow pass together. The spatial grid keeps the original records for reset.

WebGL 2 renders depth before shading visible surfaces. It samples the three sets of albedo, normal and roughness maps from the offline study. Sunlight and the two counter lamps have shadow maps refreshed on board removal. The other 22 fixed lamps and five new wall lamps contribute to an interpolated light field sampled every 16 cm. It stores incident energy and an average direction. These lamps have no individual shadows and can leak through thin walls. The added shelf stock, rails and wall fixtures are visual details with no collision or simulation state.

### Indirect lighting and wear

The live renderer rasterizes structural solids into 15 cm occupancy cells. Opening a gap changes those cells. A GPU pass traces up to 64 directions from each of 30 × 18 × 48 probes, spaced 45 cm apart. A ray can see the sky or collect a diffuse reflection from a surface lit by the sun and lamps. The renderer spreads this over eight frames, blends changed samples after damage and reuses the result until a wall or light setting changes. Direct shadow maps change on the first rendered frame. A single isolated board edit on an intact, stable building updates its projected rectangle in the sun map and only the lamp faces within reach. Structural failure and overload use the conservative full update path. Reset and multiple edits between frames trigger full redraws. The flame-lit counter adds a small analytic area-light approximation for the patch of varnish under each lamp.

This is one approximate diffuse bounce with a short ray range, coarse geometry and simplified reflectance. Small leaks are possible at corners and thin surfaces. The grid omits glass, fine detail, triangle meshes and flying debris. The daylight shadow filter estimates blocker distance from two depth comparisons. Lamp filtering stays inside each atlas face. Neither method resolves a physical area light exactly.

Paint chips follow timber edges, runoff follows gravity, and wear along the route across the porch changes the floor finish. The weathering is fixed. Moving through the scene does not leave new footprints.

The counter and rear mirrors use simplified planar reflections. Performance uses one quarter of each screen dimension during walking. High and fixed review views use one third. Cinematic uses one half. The varnish stretches highlights according to roughness. The mirror has slight waviness and wear near the edges. Within about four metres of the first bar setting the renderer copies the scene colour after drawing the bottle, lamp and coins. The chimney and tumbler sample it with view-dependent offsets. A ray through a cylinder estimates absorption in the whiskey. Objects outside the screen are missing from this transmission. At distance and in planar reflections the glass uses cheaper shading.

For curved reflections the renderer captures the room from the counter in six directions at 128 × 128. Within six metres of the setting it updates one face per frame after a lighting change, damage or reset. It keeps the previous complete capture until all six faces are ready. The two mipmapped cubes occupy about 2 MiB total with HDR. Orbiting reuses the capture. A box around the room corrects the sample direction for each surface point. Rougher materials sample softer levels. The capture excludes the foreground setting itself and uses simplified lighting, including an approximation of skylight through the panes. The two nearest sconces add narrow highlights. The glass has one approximate internal return. The amber patch on the wood remains fixed.

The detailed meshes and the label and coin artwork are generated at load time in `web/counter.js`. Staging depends on the Occidental export coordinates. Picking and shadows still use coarse shapes, so silhouettes can differ. The props are fixed in place. The extra colour buffer costs up to eight bytes per rendering pixel with HDR.

The renderer adds contact shading, shafts of sunlight, bloom, edge filtering and a filmic colour curve. Close-up cameras isolate distant surfaces by depth before filtering a disc of samples at one third resolution. This keeps the foreground flame out of the blurred background. Walking skips both lens passes. HDR uses floating-point colour where supported. The FPS counter measures displayed browser frames separately from the simulation. Visual quality differs from the offline path tracer. See the [surface credits](../assets/surfaces/README.md).

## Wall response and limits

The shot removes one board from the collision grid and continues to the next solid within 18 metres of the hit. That surface can throw chips. It stays intact. A strike within 18 cm of a board end frees it whole. Other strikes split it at the hit height. Each part moves and rotates in a vertical plane with four contact steps per simulation tick. Sampled edges transfer impulse against nearby horizontal supports. Floor impacts trigger the landing sound. Small chips fade. Up to 48 large pieces remain until reset or displacement by newer debris.

The sun map redraws the old and new shadow footprints during motion. Diffuse probes refresh after impact and again when the wood settles. While facing the east wall inside the main room, the renderer uses the rear mirror buffer for a floor reflection at the same preset-dependent resolution. It includes the moving pieces. The curved bar reflections update for the wall opening and settled timber. The lamp atlas tracks the opening only.

Collision and stairs are approximate. In the balcony test, tall piles of resting wood obstruct walking. Small chips and glass do not. Loose wood does not stop subsequent shots. General rigid body contacts, material ballistics, saves and NPCs remain outside the prototype. Node checks cover independent supports, the blocked boardwalk, repeatable settling, the through-hole, reset and a walkable gap. The optional browser check exercises both guides, including daylight and lamplight.
