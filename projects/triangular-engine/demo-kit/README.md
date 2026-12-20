# DemoKit

Import from `triangular-engine/demo-kit`. Use `DemoKit` for velocity-based chase, fixed side, static or free cameras, trails, vectors and a size-based focus box. Call `update()` after moving the subject, then `dispose()` at teardown. Only install `installDemoKitPageApi(kit)` on a page that intends to expose controls. Call its returned cleanup on teardown.

## Directing custom shots

For a Y-up game, save the current eye and aim once on a camera change. Recalculate the destination for a moving subject each frame. Use wall time for glides while paused. Set progress to one for reduced motion. A new move starts from the currently displayed pose.

```ts
import { interpolateDemoCameraPose, projectDemoBoundsPx } from 'triangular-engine/demo-kit';

const pose = interpolateDemoCameraPose(start, destination, elapsedMs / 1200);
camera.position.set(...pose.positionM);
camera.lookAt(...pose.targetM);
camera.updateMatrixWorld();
actor.updateWorldMatrix(true, false);
const rect = projectDemoBoundsPx(localBox, camera, canvas.clientWidth, canvas.clientHeight, actor.matrixWorld);
```

Use the optional fourth camera argument for displacement of an outgoing follow subject. Lens settings and shot composition stay with the host. For a world-space Box3 omit the matrix. Project each actor separately in the camera's render frame. A missing rectangle means hide the annotation. Check `rect.inside` to require a full frame. Report shot completion and semantic targets on your own page API so automation can wait for rendered state.

### Following curved ground

Stop Motion UI captures the rendered page. Set the horizon on the host before rendering. Use one `DemoCameraFrame` per shot. Its local +Y is the **displayed** normal. Its local +Z sets the bearing at zero yaw. On a cell planet use the same projection, basis and morph as the material. On an inner cylinder use the inward normal and the tangent toward increasing wrapped station after applying the current cut.

```ts
import { DemoCameraFrame, interpolateDemoCameraPose, type DemoCameraPose } from 'triangular-engine/demo-kit';

const frame = new DemoCameraFrame();
const start: DemoCameraPose = { positionM: [-8, 4, 6], targetM: [0, 0, 0] };
const end: DemoCameraPose = { positionM: [0, 12, 3], targetM: [0, 0, 0] };

// Every frame, using CellPlanetMorphCameraRig and a body-fixed unit direction.
const ground = rig.groundFrame(anchorDirection, morph);
frame.set(ground.normal, ground.north.clone().negate());
const pose = interpolateDemoCameraPose(start, end, progress, undefined, {
  frame, anchorM: ground.position.toArray(),
});
camera.position.set(...pose.positionM);
camera.up.set(...pose.up!);
camera.lookAt(...pose.targetM);
camera.updateMatrixWorld();
```

Keep both glide endpoints and any follow displacement local. The frame places them at the current anchor once, so even an abrupt move to the other map edge carries the whole shot. Glides keep a level horizon. At exact overhead supply local screen up for a specific bearing, or use `frame.orbit(yawRadians, elevationRadians)` for a unit direction from aim to eye and perpendicular screen up. If orbit controls own the camera, update their target and up too.

For live follow, call `follow.offsetM(angle, frame)` to score world-space sight lines. Apply the selected shot with `frame.pose({ positionM: [...follow.offsetM()], targetM: [0, 0, 0] }, anchorM)`. This takes the **local** offset. Passing the frame again to the inner call would rotate the eye twice.

For the director, provide `cameraFrame: () => frame` and apply `view.up` before aiming in `applyCameraView`. Subject, velocity and frame must share the displayed axes. A static eye stays fixed. The side shot locks a local bearing through reversals. With only `up()`, DemoKit carries the previous bearing by the shortest rotation between normals. Up alone cannot express a turn about that normal. For repeatable seeks, cuts or pole crossings supply both axes explicitly. Direct callers of `computeDemoCameraView` can keep a side by saving `frame.localDirection(view.sideAxis!)` and passing `frame.direction(savedSide)` after updating the frame.

## Automatic angles and occlusion

Create one `DemoSightLines` per director. In each update, call `prepare` with a small set of opaque mesh roots or low-detail proxies. Supply only geometry that should block the shot. Exclude the subject, effects, hidden camera layers, ground and UI. For example, given world-space Three.js Vector3 eye positions and a moving character's head and torso:

```ts
import { DemoSightLines, chooseDemoAngle } from 'triangular-engine/demo-kit';

const lines = new DemoSightLines();
const names = ['side', 'high'] as const;
let current: typeof names[number] | undefined;

// Inside the frame loop, after updating actor positions:
lines.prepare([rock, wall]);
const choice = chooseDemoAngle(names, current, name =>
  fitsFrame(name) ? lines.visibility(eyes[name], [head, torso]) : 0);
current = choice.angle;
```

Use the lowest actor score when several must remain visible. Keep the chosen name across frames and glide toward its pose. Hold decisions during a glide to avoid interruptions. Manual views can bypass the choice. Check visibility again from the **displayed** eye during motion. Report the score alongside frame readiness and hide a label when the subject disappears. If every angle scores zero the existing angle is retained with zero visibility. The default minimum improvement between partial views is 0.2. A fully clear view wins immediately.

These perspective rays test sampled landmarks, independent of lens and clipping. They don't measure pixel coverage or guarantee a collision-free path. They use Three.js mesh raycasts with material face culling, skip invisible nodes and invisible or zero-opacity materials, and treat translucent surfaces as solid. Keep cameras outside solids. Use separate projection checks for the viewport and test the intended click point with `blocked(eye, point)`.

## Preferred live camera

Use `DemoFollowCamera` for live movement when the route is unknown. List the preferred orbit first, then small turns, a modest lift or another composition, and finally a higher fallback. Order matters among equally clear views. Yaw starts at +Z and turns toward +X. Elevation is measured up from horizontal.

```ts
import { DemoFollowCamera, DemoSightLines } from 'triangular-engine/demo-kit';
import { Vector3 } from 'three';

const follow = new DemoFollowCamera([
  { angle: 'side', yawDeg: -90, distanceM: 5 },
  { angle: 'left', yawDeg: -110, distanceM: 5 },
  { angle: 'right', yawDeg: -70, distanceM: 5 },
  { angle: 'lift', yawDeg: -90, distanceM: 5.4, elevationDeg: 30 },
  { angle: 'front', yawDeg: 0, distanceM: 5 },
  { angle: 'high', yawDeg: -130, distanceM: 5.5, elevationDeg: 45 },
]);
const lines = new DemoSightLines();
const eye = new Vector3();

// Each frame, after moving actors. Aim and landmarks are world positions.
if (!gliding) {
  lines.prepare(blockers);
  const choice = follow.update(gameSeconds, angle => {
    eye.copy(aim).add(new Vector3(...follow.offsetM(angle)));
    return fitsFrame(eye, aim) ? lines.visibility(eye, landmarks) : 0;
  });
  if (choice.transition === 'glide') beginGlide(1200);
}
eye.copy(aim).add(new Vector3(...follow.offsetM()));
// Apply the eye and aim directly, or interpolate from the saved glide start.
```

The optional second constructor argument sets `preferredElevationDeg` (20), `maxElevationDeg` (45), `toleranceS` (1), `minimumShotS` (3), `returnAfterS` (2) and `autoReturn` (true). The cap applies to the candidate orbits. The host owns manual views and paths between shots.

The first sample frames immediately. Later, brief cover including total loss is tolerated. A lasting obstruction allows a better view, with a cut if the subject is completely hidden. While clear, the camera can move back to an earlier orbit after continuous clearance, even if the first choice is still blocked. Disable automatic return to keep a clear fallback. Timers use simulation seconds. Skip decisions while moving, check actual rendered visibility separately, and call `reset()` on re-entry or `reset(savedAngle)` on snapshot restore. A clock rewind starts fresh.

## Predictable moving obstacles

Use `chooseDemoShot` when the host can predict motion. Exclude clipped angles and pass one row per subject, with the same sample count and interval across all views. For example, with samples every 200 ms, three consecutive affected samples span at least 400 ms. Here the preferred side angle holds through two separate crossings.

```ts
import { chooseDemoShot } from 'triangular-engine/demo-kit';

const angle = chooseDemoShot([
  { angle: 'side', visibility: [[0, 0, 1, 1], [1, 1, 0, 0]], composition: 0.7 },
  { angle: 'lift', visibility: [[1, 1, 1, 1], [1, 1, 1, 1]], composition: 0.9 },
], 'side', 3);
```

For each subject the weakest continuous stretch determines the score, using the clearest sample in each window. The worst subject wins priority. Keep the active angle on ties and require 0.2 improvement between partial views. When switching, prefer the smallest single dip and then higher composition, such as greater separation or lead room. Input order resolves remaining ties. Pass one sample per actor and persistence one for paused scenes. Evaluate moving blockers in the same time frame as the camera and subjects. The result is an angle, so check actual visibility again during and after glides.
