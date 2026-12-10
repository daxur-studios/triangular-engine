# Curved space cat study

The body is one solid lofted through eight elliptical slices. The centres rise toward the muzzle, and the slices control the profile and round both ends. Adjust length, girth, and face rise independently. Girth changes width and height together while keeping the belly near the same height above the floor.

The study covers the body only. The next fit can align it to the selected generated reference and define where the ears, paws and tail attach as the body changes.

```powershell
npx --no-install brep verify projects/brep-poc/studies/curved-space-cat/body.brep.ts --check
node projects/brep-poc/studies/curved-space-cat/build.mjs
node projects/brep-poc/studies/curved-space-cat/capture.mjs
node projects/brep-poc/studies/curved-space-cat/capture.mjs comparison
```

The build verifies 27 combinations and confirms that both preview and final tessellation cover the CAD bounds. The capture commands use headless Chromium and write `body.png` and `comparison.png` under `artifacts/brep-space-cat-curved/`. The second command to capture a still needs the two local generation outputs listed below.

The local image-to-mesh comparison used the same front crop, seed 4242, draft quality and 20-degree field of view in both runs. The second run supplied the side and rear crops as additional views. The 1536×1024 turnaround was cropped by hand to avoid neighbouring cats. Coordinates are left, top, right, bottom. Centre the crops horizontally on a 576×576 canvas without resizing, setting the listed floor line to y=500.

| Input crop | Source rectangle | Source floor y |
| --- | --- | ---: |
| `front.png` | 75, 71, 409, 511 | 488 |
| `right.png` | 946, 58, 1511, 510 | 487 |
| `back.png` | 854, 547, 1160, 981 | 965 |

Use preframed input and save the outputs locally as `front-only.glb` and `multiview.glb`. The review still shows the front, side and rear from fixed orthographic directions. Each generated model keeps one scale across its views. The concept crops are visual references for that board and aren't registered to the meshes.
