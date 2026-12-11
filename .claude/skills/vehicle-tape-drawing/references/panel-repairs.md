# Repairing and consolidating vehicle panels

## Locate the visible surface

A good wheel silhouette can coexist with a dent across the fender crown. Use the user's close-up to locate the
wheel centre, A-pillar foot and door shut line. Save that inspection angle. Tint the candidate skins with separate
temporary materials and record each original assignment first. Include the gasket, inner flange, glass seal and
lining. Draw height contours on the triangulated surfaces through the marked area and compare a transverse and
longitudinal section. A crease drawn by the texture will not appear in the mesh heights.

For a numerical check, prepend a configuration like this to `scripts/probe-surface.js` and send the combined text
in one read-only `run_code` call. Replace the illustrative IDs and coordinates with live measurements. Set points
on the intended section from sound edges or an aligned reference; a point copied from the suspect face will give
zero offset on that face even when the shape is wrong.

```js
const probe = {
  meshes: ['outer-skin-id', 'flange-id', 'gasket-id'],
  towardView: [0, 1, 0],
  reach: 8,
  tolerance: 0.1,
  samples: [{ point: [90, 72, -65], owner: 'outer-skin-id' }]
};
```

All lengths use Spline world units. With 100 units per metre, a tolerance of 0.1 measures 1 mm.
Each segment extends by `reach` on both sides of its point. Positive offsets lie toward the viewer. The output
lists up to two *distinct meshes*, frontmost first. Both offsets can be negative when the surfaces lie behind the intended section. A miss can also mean the reach is too short. Close surfaces warrant
inspection at a grazing angle; neighbouring panels can legitimately share an edge. Take samples on either side.
Repeat with a direction from the repair toward the three-quarter camera. Include only effectively visible meshes.
This is a two-sided geometric measurement within the candidate set. Glass transmission, face culling, shader
displacement and two overlapping faces within one mesh need a render or separate inspection. Batch long sections
by sample; keep the candidates together so closer layers participate in every comparison.

## Rebuild the joint that failed

- **Fender, cowl and door.** Take the lower edge of the glass, the door's shut edge and sound points on the fender
  as rails in one coordinate system. Loft the painted surface between them. Match height and tangent where the
  reflection should continue; preserve the hard fold and the real door gap where the reference has them. Trim
  conflicting old faces to the footprint. A narrow return under the neighbouring edge closes a grazing view.
  Refit the seal if its contact edge moved. Check both sides if the design is mirrored.
- **Side intake.** Trace the opening and keep the door handle's outline clear. Cut the opening into the side panel,
  seat the rim against its perimeter, then add the recessed throat and vanes. Measure recess depth from the skin.
  Rotate to a grazing view to check the outer rim and the gap behind the handle.
- **Rear diffuser.** Read the rear elevation for the mouth, grille and fin positions. Read the rear three-quarter
  view for the ramp and side-wall depth. Model each tunnel with its throat and returns; check that a backing plate
  or undertray does not close the mouth ahead of the ramp.

Restore all diagnostic materials. Re-run the same section and compare the same close-up with a grazing view.
A numerical check can establish clearance or ownership when captures run out; record which visual check remains.

## Consolidate after the shape is approved

Record the editor's object and polygon counts and a fixed inspection view. Inventory explicitly hidden meshes
separately. Check ancestors, events, states, animations, HTML name/ID lookups and custom shader bindings before
retiring a mesh. Keep the hub and body pivots, calipers and independently edited doors addressable.

For fixed pieces, batch siblings by motion role, material and render settings. Compare the full ordered material
layers, texture assets and mapping. Keep transparent sorting and position-dependent projections in mind. In one
tested native merge, the triangle count survived and the UV channel disappeared. Try a small batch first.
For single-material custom meshes with a common local transform, concatenate the local buffers, offset indices,
and keep UVs, normals, winding, parent and transform. Weld only vertices whose complete attributes agree.
Keep the originals until a separate read verifies the replacement's triangle corners in world space, its normal
and UV channels and its material. Compare the render and check moving assemblies in Play. Report scene-tree
objects and performance-panel objects separately; their counts can differ when a file contains hidden revisions.
