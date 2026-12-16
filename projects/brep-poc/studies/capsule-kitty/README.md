# Capsule kitty

Open `artifacts/capsule-kitty/coats.html` for **Salem**, a warm black kitten with tall ears, gold-green eyes and a swept chest ruff. Choose **Back view** to see the fine silver hairs and **Reset view** to turn around. The **Features** selector lets you use his face, ruff shape and silver hairs with other colours and patterns.

Choose **Felix** (`?coat=felix`) for golden eyes, a white moustache, crescent chin and short front socks. **Mezi** (`?coat=mezi`) has a pink nose, tapered blaze, higher socks and two iris colours. Facing the cat, amber is on the left and ice blue on the right. Try **Face view** to compare them. Both feature sets enable **White markings** by default. In code, omitting `tux` uses this default and `tux: false` hides the white coat markings while keeping the eyes, nose and ears.

Choose **Longhair** for the original black kitten with round pupils, a full mane and six white hairs above the tail. Try **Loaf** to wrap the tail around the kitten. The space kit covers the body fur and folds the tufts inside the helmet. Take the kit off to see the full coat again.

Compare **Little lion** for the same kitten with just the mane. The other presets are **Tabby**, **Calico** and the original **Peach**. A preset sets size, base colour, fur, markings and muzzle. Change **Pattern** separately to keep your other settings. **−** and **+** select one of 99 repeatable arrangements. On a solid coat these controls appear when at least one white hair is visible.

The regular viewer accepts `?coat=salem`, `?coat=longhair`, `?coat=lion`, `?coat=tabby`, `?coat=calico` and `?coat=peach`. In code, pass `coat: coats.salem, fur: coats.salem.fur, size: coats.salem.size/100` or customise the settings with `coat: {pattern: 'tabby', seed: 3, scale: 1.2, hairs: 4, mane: .6, length: .8, tufts: .7, plume: 1}`. Call `adjustCoat` on the result to change the numeric coat settings without rebuilding the body. The four fur amounts range from zero to one. The study shader paints the markings. A renderer replacing that shader needs its own support for the patterns and eyes.

Open the generated `artifacts/capsule-kitty/kitty.html` in a WebGL 2 browser. The uncovered peach cat walks in place by default. Choose **Run** for a bounding gait, or open the file with `?run` to start there. Choose **Jump** or use `?jump` for a repeating crouch, leap and landing. Use **Pause** or drag the timeline to inspect a pose. Try the jump at 50% speed and 140% belly to see the delayed rebound. **Face view** zooms in on the eyes. Set **Googly eyes** to zero to lock the pupils. **Speed** changes the playback rate, **Belly** changes the stride length and cadence, and **Wobble** adjusts the sway and secondary motion. The reduced-motion preference starts the cycle paused. **Stand** restores the original resting shape. For the running tuxedo, choose Charcoal, White markings, Puffy muzzle, Space kit and **Run**. **Run pose** keeps the original still for comparison. Drag to orbit, scroll to zoom and use **Save portrait** for a PNG. The file includes its own meshes, scripts and controls. It runs offline. This study leaves the existing actor and demo routes unchanged.

Choose **Face view** and tap an expression. Press again to replay its synthesized call, use **Sound on** to mute or choose **Neutral** to restore the original face. While paused, a selection shows the finished face. The voice and expression keep their own time when changing gait speed. **Idle** and **Sit** add body gestures. **Loaf** and **Stretch** clear the expression for sleep. Choosing an expression during sleep brings the kitty straight to **Idle**.

- **Excited** chirps twice, **Awe** looks up with huge pupils, and **Angry** pins its ears and growls.
- **Happy** squints and purrs. **Goofy** looks in two directions with a little tongue out.
- **Scared** flinches and squeaks, showing two tiny teeth. **Suspicious** glances both ways with a questioning chirrup. **Smug** lifts its chin, winks and settles into a crooked smile with a low purr.
- **Curious** follows something overhead with two tilts and a rising trill. **Sad** droops, pouts and sheds a single tear as the meow trails off. **Mischievous** glances sideways, flashes one fang and chatters three times.

Choose **Idle** (`?idle`) for a standing cat with slow breathing, two blinks, asymmetric ear flicks and a glance to either side. Choose **Sit** (`?sit`) for the same idle behaviour on folded haunches with a curled tail. During playback, switch between **Idle** and **Sit** to sit down or stand back up. Switch again mid-move to reverse it. Choose **Loaf** (`?loaf`) for a cat that tucks its paws and tail, fights sleep for a moment and dozes off. The eyes stay closed while it breathes. Switch to **Idle** to wake it up. To move between **Loaf** and **Sit**, the cat stands first. Drag **Loaf · Stand · Sit** to freeze the move at any point. Play resumes towards the selected pose. When paused, selecting a resting pose jumps to its endpoint. The static **Stand** button and other gaits still switch immediately. Scrub near 16% or 72% in **Face view** to inspect the closed lids.

After a full nap, **Idle** or **Sit** wakes the kitty with a stretch. Interrupt the tuck early for a quick return. **Stretch** replays the whole wake-up from sleep and finishes in **Idle**. Open with `?stretch` to start there. If paused, **Stretch** shows the deepest bow. Choose **Face view** to follow the chin through the stretch and yawn. To freeze the little pink tongue, pause, choose **Stretch**, then drag the posture slider about four fifths of the way from Loaf to Stand. Press Play to finish.

## Rebuild from the workspace root

```powershell
node_modules/.bin/brep.cmd verify projects/brep-poc/studies/capsule-kitty/body.brep.ts --check
node --test projects/brep-poc/studies/capsule-kitty/kitty.spec.ts
node projects/brep-poc/studies/capsule-kitty/build.mjs
node projects/brep-poc/studies/capsule-kitty/capture.mjs
node projects/brep-poc/studies/capsule-kitty/reactions.capture.mjs
```

Use the machine's test queue for the headless capture. The build requires one continuous CAD face per capsule, validates each BRep solid and checks that the triangle mesh covers the CAD bounds on all three axes. The capture exercises the controls and writes local portraits beside the HTML. After editing only the preview, use `build.mjs --preview-only` to reuse the last local mesh cache.

- `body.brep.ts` lofts the entire body, including the face end, along a gently rising spine. The rings vary around the belly and settle to a shared rounded end so the eyes hold their spacing. It gives seven girths from 80% to 140%. The viewer switches between those cached meshes. Size scales the whole assembly in 5% steps from 65% to 125%.
- `parts.ts` builds the cupped ear, boot, tank and visor. The parts use Z-up millimetres. The viewer rotates them to Y-up once.
- `layout.ts` locates facial features and feet for the standing, running and seated poses. `skin.ts` samples cross sections on the tessellated loft, leaves four openings underneath and extends each boundary down to a paw or into a boot. Catmull-Clark subdivision rounds the transitions. This creates one closed display mesh for the head, body and legs. The CAD loft itself remains legless. The running pose moves the openings with the stride, and the seated pose turns the rear openings outwards. The three resting poses share vertex order and connectivity. Only the static running pose has its own topology. The seated version bends the loft through the shoulders, keeping the muzzle level. Subdividing the original coat coordinates alongside the bent cage keeps the blaze on the face.
- `sit.ts` blends the sampled standing and seated skins and coat coordinates. Each pair of feet takes a short step while the other pair supports the body. The same progress value drives the spine, head, tail, boots, gear and contact shadows. The idle clock continues independently, so blinks and ear flicks keep their timing when the direction changes.
- `loaf.ts` drives the slow eyelids, quieter ear flicks and one breath per loop. The bare cat folds the paw loops underneath a flattened belly. Boots stay rigid and need a shallower tuck for visor clearance. The signed posture control runs from −1 (loaf) through 0 (standing idle) to 1 (sitting).
- `walk.ts` binds the standing mesh to the moving torso and four paw tracks. At least two feet stay planted during the walk. In the run the forepaws land in succession, then the back legs gather and push off. The toes and boots tilt in flight. Heavier cats have a lower arc and longer ground contact. The tail trails the roll and an extra displacement ripples through the bare belly. The belt restrains that motion in the equipped version. Both pupils and highlights pivot around their respective eyeballs. The spring response is periodic, so scrubbing and playback agree. During the jump, the rear paws push off last and the forepaws land first. A parabolic arc connects the crouch and landing. The belly, tail and pupils settle while the paws stay planted. All three cycles run in place without terrain or collision physics.
- `kitty.ts` adds the ears, facial details, tail, boots, collar, belt and fittings as separate pieces. Orbit below the cat to inspect the leg joins. The capture includes `belly.png` and `belly-run.png` for this angle.
- `studio.ts` uses coat coordinates for the white markings and a flat X under the tail. Adjust `tailMark` to move its centre (x and y), resize its diagonal reach or change its stroke radius in millimetres. `tailInk` sets the colour. The shader approximates light occlusion with spheres. The eyelids cover the curved eye surface and clip the pupil and glint together. The visor uses a transparent surface with painted light reflections. The viewer shows the study material, independent of game lighting.

For the narrated walk, eye close-up and heavy variation, run the local Stop Motion UI recipe with the machine's GPU queue.

```powershell
ae queue run --parallel --gpu --label "triangular capsule kitty walkthrough" '--' node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run projects/brep-poc/studies/capsule-kitty/walk.video.mjs --out artifacts/videos/capsule-kitty --codec h264 --json
```

For the run or jump, use `run.video.mjs` or `jump.video.mjs` in the same command. Each shows the peach cat at full speed, the heaviest build at half speed and the space kit at full speed.

Use `idle.video.mjs` for the standing idle, seated heavy cat and seated space cat. Use `sit.video.mjs` for the move in both directions, including the heaviest cat at half speed. Use `loaf.video.mjs` for falling asleep, breathing and waking up in the space kit.

Use `stretch.video.mjs` for the wake-up, including a heavy cat at 65% speed and a shallow bow in the suit. `stretch.ts` times the sleepy squint, forward reach and rebound. The bare cat's front leg openings move along the chest and the paw loops turn forward. The helmet limits how low the equipped version can bow.

Use `yawn.video.mjs` for a full wake-up followed by close-ups of the heavy cat and space kitty. The mouth follows the chin surface in face coordinates. The nose, cheeks and rounded tongue move with the wake-up, including when scrubbing backwards.

Use `reactions.video.mjs` for all eleven expressions. Set `$env:KITTY_REEL='attitude'` before running it to show Scared, Suspicious and Smug, or `$env:KITTY_REEL='personality'` for Curious, Sad and Mischievous. The recipe pairs a spoken label with the same 24 kHz mono call the preview plays. It uses local FFmpeg to mix them because the recorder captures the narration track separately from browser sound.

See [Plan 096](/docs/plans/096_capsule-kitty.md) and [ER 096](/docs/engineering-records/096_capsule-kitty.md).
