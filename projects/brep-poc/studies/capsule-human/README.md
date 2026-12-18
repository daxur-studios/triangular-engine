# Capsule human silhouette study

## Character workshop

Open `artifacts/capsule-human/workshop.html` after running the build below. The page works offline. Pick a starting look or **Shuffle** the crew. Try seeds **15**, **17** and **32**. A seed restores the initial shuffle. **Look code** captures the exact character after further edits. Keep the code and paste it into the same dialog to load it again.

Open `artifacts/capsule-human/bruno.html` to start on **Bruno**. In **Gear**, choose **Bare** and **Wire** to see the highlighted crop with rectangular glasses. The black cap and raised pilot goggles replace each other. Bruno starts with **Goatee**, a slim moustache and a small crescent of hair on the chin. Choose **Trim** for the previous jawline beard. Both work on any character.

**Original**, **Drawing** and **3D guide** set head size and leg length together. Switch between a capsule and short neck, tune eye size and spacing, then try **Hair & suit**. Shaggy’s locks sweep sideways. The bunches on Pigtails move around the scalp. Bob cut varies the length below a fixed fringe. Curly afro lifts the curls around the crown. Ponytail swings around one high tie that matches the suit accent. All ten looks support volume and colour changes.

**Gear** mixes a curled or classic moustache or a full beard with round glasses, raised goggles and radio headphones. Facial hair shares the hair colour. The goggle rims and radio use the suit accent. The glasses follow the eyes. Turning on the radio lifts low pigtails and buns to make room for the ear cups. Turn it off to restore the original tie angle.

**Goofiness** tilts the head, offsets the eyes and sends the pupils in different directions. Drag or press the arrow keys on the character to turn. Choose **Idle**, **Walk** or **Run** to inspect the rig in place. Reduced motion starts paused. Seeds 0–999999 replay the first six looks, 1000000–1999999 replay the first nine and 2000000–2999999 add the original gear. Try **2000000** for a pigtail pilot and **2000031** for a radio operator with glasses. Shuffle draws from 3000000–3999999. The workshop preserves C1 and C2 codes and uses C3 for Bruno, caramel tips, trimmed facial hair or wire frames.

`crewMember(data, look)` builds the animated display model from a recipe in `looks.ts`. For example, use `generate(15)` or a validated `decode(code)` result. Call `tune(look)` to change proportions and goofiness, then `update(seconds, action)`. Hair construction, colours, gear and profile changes need a fresh model. The recipes reuse the tessellated CAD parts. They do not update CAD solids or physics colliders.

```powershell
node --test projects/brep-poc/studies/capsule-human/looks.spec.ts
ae queue run --parallel --short --gpu --label "triangular crew workshop" '--' node projects/brep-poc/studies/capsule-human/workshop.capture.mjs
```

### Expressions

Choose **Face** to zoom in. Try **Excited** for a wide-eyed grin, **Terrified** for a trembling jaw, **Delighted** for a closed-eye laugh or **Clueless** for a wandering stare. Try changing characters while paused to compare the same expression across the crew. **Natural** restores the usual reactions.

**Angry** scowls, **Suspicious** gives a sideways glance, **Sad** looks up with a quivering lip and **Mischievous** grins with one tooth showing.

Tap **Sound off** to enable voices. Select a face again to replay its call. Head size and Goofiness affect pitch. The mouth follows the syllables while playing and holds still when paused. Select **Natural** or mute to cut a call short. The workshop starts silent on each load.

Pass the optional third argument to `update(seconds, action, mood)`, for example `actor.update(1.2, undefined, 'Clueless')`. Omitting the mood restores normal behaviour, including the laugh during waves and jumps. The expression, motion and sound settings stay out of look codes.

For an offline mix, `voice(mood)` in `voice.ts` returns mono 24 kHz samples for any of the eight reactions. Use `articulation(mood, elapsedSeconds)` as the fourth argument to the actor update to match the jaw to the call. Measure elapsed time from the start of the sound.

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
