# Saloon B export for the native comparison

The private build 9079 export is available locally. The [member replay](WESTERN-SCALE.md) uses it through fragment release. The matched GPU comparison is outstanding. The earlier 1,569-board browser reconstruction remains a separate regression. To compare with Godot, export one intact, fully instantiated saloon B from Western **before any hit**. Preserve the authored members and connections. The plan alone cannot tell us which fasteners survived a revision.

## One local package

1. **Manifest.** Record the exact Western commit and build ID, schema version, building ID, creation seed, coordinate conventions, origin, units and fixed step. Include counts by member type, link type and assembly. Reconcile the count with the source build and explain any omitted items.
2. **Members.** One record per structural piece. Include its persistent source ID, parent ID if any, role, local position in metres, orientation as an XYZW quaternion, full dimensions, collision shape, material and species, local grain axis, mass or density, health, and initial anchored, sleeping and load-bearing flags. Give non-box shapes a separate collision record. Include doors, windows and supports with their opening geometry.
3. **Connections.** For each support or fastener give both member IDs, edge type, load direction, anchor positions in local coordinates, capacities and current state. Distinguish a ground anchor from a missing ID. Preserve alternate support paths. State which physical properties the source does not model.
4. **Replay.** Provide six timestamped shots with world origins, unit directions, ammunition settings and seed. Record expected entry and exit IDs, holes, removed IDs, support losses, transforms, and sleep ticks. Include a separate reset and corner release with explicit anchor IDs. Capture the original Godot outcomes independently. Never infer connections from nearby geometry.
5. **Comparison.** Record the camera transforms, window and drawing-buffer sizes, GPU, driver, CPU, Godot version and quality settings. Supply a warm baseline, frame intervals, draw calls, simulation and submission CPU times, RAM and VRAM from the same scene.

Suggested files are UTF-8 JSON with a manifest, member and connection arrays, and a tick-ordered replay. Use strings for long IDs. Validate unique identities, valid endpoints, finite transforms and positive dimensions. Reorder the members and confirm the same shot still hits the same ID. Reject an ambiguous export before timing it.

Keep this package local. The public repository only needs the importer, validator, test procedure and approved aggregate measurements.
