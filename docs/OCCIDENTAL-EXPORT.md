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

## Member identity across edits

Persist the building identity and the authored member ID together. Numeric slots belong to one import. A replay must select the correct building first. Its `release_named` command resolves every source ID before applying any break. A missing ID rejects the whole command. The importer rejects blank and duplicate IDs. If a replacement gets its predecessor's ID, the importer cannot detect that mistake. Western must give replacements new IDs.

**Public controls.** The [Rust tests](../simulation/src/western/tests.rs) move and resize a beam, insert another member and reverse the rows. The old shot misses, the new one hits and releasing the original support breaks the intended beam with both expected bearing losses. A replacement in the same slot with the same box and a new ID rejects an old two-member command with zero failures. Run `cargo test --release --locked -p saltcreek-sim --lib western::tests`.

**Archived Occidental control.** On Windows x64, Intel N100, headless Rust with no graphics, browser or window, a synthetic addition shifted all 7,025 slots of the private 9079 valley export. All original IDs, world boxes, intact loads and utilisation values matched. Both imports had 43,864 bearings. All six rays reproduced the 14 recorded impacts, including IDs, ticks, penetration, local hole endpoints within 0.01 mm and energies within 0.02 J.

Set `OCCIDENTAL_9079` to the extracted valley fixture directory and run the following. The test edits an in-memory copy. No new Western export, collapse or performance measurement is involved.

```text
cargo test --release --locked -p saltcreek-sim --example western_scale shifted_member_slots -- --ignored --nocapture
```

These controls test the consumer of authored IDs. Checking the producer requires two Western revisions with a known edit and a record of which pieces should survive. Save migration remains untested.
