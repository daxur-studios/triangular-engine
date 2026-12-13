# Capsule human silhouette study

Open `artifacts/capsule-human/humans.html` in a WebGL 2 browser. Drag either character to turn the pair, use the angle buttons for matching views or choose **Face** for a closer look. Select **Shaggy** or **Orange Pigtails**. The HTML contains the models and runs offline.

The view on the left carries the face straight into the collar. The right one uses a tapered jaw and short neck. Both use the same dimensions above the nose and the same suit, stance, accessories and lighting. The head profiles, suit and boot are BRep lofts. The nose is a shallow rise in the display mesh of the head. Each ear is a single rounded form with a small hollow. These details, hair, eyes, limbs and accessories are added after CAD tessellation. This is a static visual comparison, independent of the existing actors.

## Rebuild from the workspace root

```powershell
node projects/brep-poc/studies/capsule-human/build.mjs
node --test projects/brep-poc/studies/capsule-human/human.spec.ts
node projects/brep-poc/studies/capsule-human/capture.mjs
```

The build validates the solids and writes the tessellation used by the tests to `artifacts/capsule-human/parts.json`. After editing only the display meshes or controls, pass `--preview-only` to reuse this file. The capture checks the controls and saves paired PNGs for visual review.
