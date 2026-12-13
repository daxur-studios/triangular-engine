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

Use the optional fourth camera argument for displacement of an outgoing follow subject. Lens settings and shot composition stay with the host. For a world-space Box3 omit the matrix. Project each actor separately in the camera's render frame. A missing rectangle means hide the annotation. Check `rect.inside` to require a full frame. Visibility behind other geometry is game-specific. Report shot completion and semantic targets on your own page API so automation can wait for rendered state.
