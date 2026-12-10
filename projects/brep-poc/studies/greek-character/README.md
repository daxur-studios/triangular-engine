# Greek capsule character study

This study uses one supplied full-body illustration to generate a 3D reference and build a separate editable B-rep assembly. It uses the [concept fitting plan](../../../../docs/plans/088_concept-reference-fitting.md) to explore the comparison step. The part positions and dimensions are hand-authored.

`character.brep.ts` exposes head height, leg length and tunic width. Face and hair placements follow the head height. The tunic, upper body and hands move with leg length while the soles stay at floor level. Tunic width moves the sleeves, hands and foot stance together. Individual character solids may overlap at joins for rendering.

## Reproduce

1. Store the 384 × 613 concept under `artifacts/brep-greek-character/concept.png` and crop to `(0, 0, 384, 559)` for `concept-crop.png`. This removes the caption while keeping the soles and their shadow.
2. Generate `reference.glb` in that directory with the local Pixal3D front input, draft quality, seed `4242`, and FOV `20`. The illustration is a three-quarter view supplied to the front slot.
3. Run the following from the workspace root. Run the render through the machine queue.

```powershell
npx --no-install brep verify projects/brep-poc/studies/greek-character/character.brep.ts --check
node projects/brep-poc/studies/greek-character/build.mjs
node projects/brep-poc/studies/greek-character/compare.mjs
```

`build.mjs` checks valid solids, planted shoes and overlap of attachment bounding boxes across 27 parameter combinations. It exports the default and three edited variants. The bounding-box checks are a geometric sanity check for attachment placement.

`compare.mjs` saves an overview, a multi-angle contact sheet and `silhouette.json`. It centres each model on its horizontal bounds, aligns both soles to the floor and normalizes the reference to the height of the default B-rep. All edited variants keep the default model's scale so comparisons show their size differences. It reports intersection over union and extra and missing pixels in four height bands at fixed front, side and rear angles. Those bands cover projected outlines. Appearance, anatomy behind the body, and agreement with the drawn camera still require review.
