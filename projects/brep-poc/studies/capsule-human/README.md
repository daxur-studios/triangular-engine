# Capsule human silhouette study

## Moon buddies

Open `artifacts/capsule-human/companions.html` for a self-contained 3D short. Shaggy explores with the peach kitty and Orange Pigtails with the tuxedo space cat. The short-neck astronauts lead the way. Each cat follows the same bends a few steps behind, offset towards the camera. The three scenes use a scripted path and timing.

Choose **Stroll**, **Zoomies** or **Hello!** to jump to that scene. The pair changes after each 18-second sequence. **Switch pair** keeps the current moment. Drag the timeline to pause and inspect a pose, then press **Play** to continue. **Sound** enables the original cat calls. Reduced motion starts paused.

Build both studies once to create their local geometry files, then run the following commands from the workspace root.

```powershell
node projects/brep-poc/studies/capsule-human/trail.build.mjs
node --test projects/brep-poc/studies/capsule-human/trail.spec.ts
ae queue run --parallel --short --gpu --label "triangular moon buddies captures" '--' node projects/brep-poc/studies/capsule-human/trail.capture.mjs
ae queue run --exclusive --gpu --label "triangular moon buddies video" '--' node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run projects/brep-poc/studies/capsule-human/trail.video.mjs --out artifacts/videos/capsule-human --codec h264 --json
```

The capture uses headless Chrome on Windows. The video recipe uses local Kokoro narration and mixes in the synthesized cat voices.

## Profile comparison

Open `artifacts/capsule-human/humans.html` in a WebGL 2 browser. Drag either character to turn the pair, use the angle buttons for matching views or choose **Face** for a closer look. Select **Shaggy** or **Orange Pigtails**. The HTML contains the models and runs offline.

The view on the left carries the face straight into the collar. The right one uses a tapered jaw and short neck. Both use the same dimensions above the nose and the same suit, stance, accessories and lighting. The head profiles, suit and boot are BRep lofts. The nose is a shallow rise in the display mesh of the head. Each ear is a single rounded form with a small hollow. These details, hair, eyes, limbs and accessories are added after CAD tessellation. The comparison is independent of the existing actors.

The two profiles share a ten-second idle loop. The suit rises with each breath, the eyes glance before the head turns and the hair settles a little later. **Pause** holds the pose while you turn the camera or switch characters. **Reset pose** returns to the original stance. **Idle** starts the loop again. Reduced motion starts paused. Append `?still` for the static comparison without controls.

## Rebuild from the workspace root

```powershell
node projects/brep-poc/studies/capsule-human/build.mjs
node --test projects/brep-poc/studies/capsule-human/human.spec.ts
node projects/brep-poc/studies/capsule-human/capture.mjs
```

The build validates the solids and writes the tessellation used by the tests to `artifacts/capsule-human/parts.json`. After editing only the display meshes or controls, pass `--preview-only` to reuse this file. The capture checks the controls and saves paired PNGs for visual review.

Use `capture.mjs --idle` for matching frames during blinks, tilts and breaths. Add `--hardware` on Windows to use installed Chrome with D3D11. To record the narrated comparison with local Kokoro, run this from the workspace root.

```powershell
ae queue run --exclusive --gpu --label "triangular human idle video" '--' node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run projects/brep-poc/studies/capsule-human/idle.video.mjs --out artifacts/videos/capsule-human --codec h264 --json
```

Run the capture with `--hair` for Shaggy’s four-angle comparison or `--hair --pigtails` for Orange Pigtails. The top row shows the capsule and the bottom row shows the short neck. Use `--shaggy` or `--pigtails` alone to refresh one character’s individual views. Append `?style=pigtails` to the viewer URL to open directly on Orange Pigtails.
