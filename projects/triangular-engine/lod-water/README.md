# Open water (`triangular-engine/lod-water`)

One ocean for flat worlds, planets and the inside of spinning habitats, seen from orbit down to under the surface. It has a realistic and a stylized look, and any blend of the two.

It needs `WebGPURenderer` (`preferredRenderer: 'webgpu'`), including its WebGL 2 fallback. The classic `WebGLRenderer` isn't supported.

## In a template

```html
<scene>
  <lodWater
    [shape]="{ kind: 'sphere', radiusM: 600_000 }"
    [body]="planetRoot"
    [sunDirection]="sun"
    sea="swell"
    look="realistic"
  />
</scene>
```

Import `LodWaterComponent`. Inside `<planet>` the radius, object and sun come from the planet unless you set them. The component updates in `beforeRender$`, so place the camera and the body by `lateUpdate$`.

## Without Angular

```ts
const water = new LodWater({ kind: 'cylinder', radiusM: 1200 }, { reversedDepth: renderer.reversedDepthBuffer });
water.body = habitatRoot;
scene.add(water.object);

// Each frame, after the camera has settled:
water.time = simulationSeconds;
water.update(camera);
renderer.render(scene, camera);
```

## Shapes

| Shape | Body frame | Air |
| --- | --- | --- |
| `plane` | Sea level at y = 0 | Above |
| `sphere` | Centred on the origin | Outside |
| `cylinder` | Inner wall around the Z axis | Towards the axis |

A cylinder runs on without end unless you give it a `lengthM`. With one, the water stops half that length either side of the origin, and a viewer outside can look in through an open end. Build a wall at each end, reaching at least above the waves: the cut water has no side of its own.

`body` places that frame in the scene by position and rotation. Everything is drawn relative to the camera, so an Earth-sized planet and a floating origin both work.

## Waves and physics

`water.heightAt(point)` gives the height above sea level at a point of the body frame. It is the surface you see near the camera, so buoyancy and boats can use it. `Swell` is the same function without a renderer, for a server or a worker. Height depends only on place, time and wave height, so there is nothing to synchronise except those.

`waveHeightM` is the significant wave height. `SEA_STATES` names three: calm (0.35 m), swell (1.6 m) and storm (5 m). Change it gradually for weather. Whitecaps follow from how steep the crests are.

## Rivers, lakes and floods

`water.addFlow` puts a square of flowing water into the sea. Your own grid simulation moves the water. This draws it, and joins it to the open sea with no line between the two.

```ts
const flow = water.addFlow({ cellsX: 128, cellsZ: 128, cellM: 1, frame }); // frame: grid middle at sea level, Y up
// After each tick of the simulation:
flow.set({ bed, depth, velocityX, velocityZ }, tickSeconds);
// Between ticks, 0 to 1:
flow.blend = sinceTick / tickSeconds;
```

- Heights are metres above sea level. Water at the border of the square must be at sea level, or absent.
- The sea's waves run in where the water is deep and at sea level. They fade in shallows and stop where a river stands higher.
- Rough water makes foam by itself. The current carries foam and the river's colour away, and both fade. `flow.addFoam` adds more.
- `water.sample(point)` gives height, depth and current for buoyancy and drag, in sea and river alike.
- `flow.toBody(x, z, height)` bends terrain to match the water on a planet or in a habitat.
- One body of water takes up to four squares. They can't overlap.

`water.splash(point, speed, radius)` throws up drops and mist where something hits the water. Rough flowing water throws its own, limited by `sprayRate`. Drops are for show and follow `time`, so they pause with it.

## Beaches

Give the sea the ground near a coast, and waves break on it.

```ts
water.setShore({ cellsX: 300, cellsZ: 300, cellM: 1, frame, bed }); // bed: ground in metres above sea level
```

- Breakers slow down in the shallows and turn to face the beach. They wrap round islands and are smaller in the lee.
- Each one leaves foam that thins out behind it, runs up the sand and leaves it wet. Their size follows `waveHeightM`.
- `heightAt` and `sample` include them, and `sample().depth` uses this ground.
- They depend only on place, time and wave height, like the open sea. Nothing is stored or stepped.
- The square is worked out once, in the call, which can take longer than a frame. Move it by calling `setShore` again.
- For a square that follows the viewer, spread the work out. Call `water.prepareShore(options)` once, then `run(2)` on the result every frame (about 2 ms each) until it returns a shore for `setShore`. Do this in `lateUpdate$` or earlier, because the water sets up its own frame in `beforeRender$`.
- Breakers fade out at its border and close to flowing water.
- One body of water has one shore. `setShore(undefined)` removes it.

## Boats, tunnels and other dry spaces

`water.addDry({ kind, object, size })` keeps water out of a box, an ellipsoid or a cylinder that moves with `object`. It returns a function that lets the water back in. A camera inside sees the sea through the walls, starting where the space ends. Use up to eight, overlapping where a hull needs more than one. `water.isDry(point)` tells physics the same thing.

## Wakes

`water.disturb(point, velocity, radius, seconds, draft)` pushes water aside. Call it each step for each thing that moves through the surface, with its speed relative to the water. Waves spread behind it, with foam. They cover a square of about 96 m that follows the viewer, over sea and river alike.

Wakes are for show. `heightAt` leaves them out, so a boat never rides its own wake, and players with different views agree on the physics. `water.wakeAt(point)` reads them.

An object that should hold a river back belongs in your simulation, for example by raising its bed there. The drawn water follows.

## Looks

`setLook('realistic' | 'stylized')` starts from a named look. Pass an object to change parts of it, such as `{ deep: '#1b2a49', stylized: 0.4 }`. Set `horizon` and `zenith` to your own sky's colours, because the water reflects those two and not the scene.

## How it draws

The water is two ordinary meshes at the start of the transparent queue. One is a grid of real waves around the camera, reaching 1200 m at sea level and further from higher up. The other solves the rest of the surface for each pixel, along with the view from under water. Each frame copies the scene's colour and depth once, for refraction and absorption.

## Limits

- `logarithmicDepthBuffer` isn't supported. Use `reversedDepthBuffer`.
- Breakers don't curl over, and whitecaps on the open sea leave no lasting foam.
- Flowing water is one height per cell. It can't overhang, so a waterfall is a steep slope.
- Drops fall back to the height they left from, and don't collide with anything.
- Reflections show the sky colours only, not scene objects.
- The surface beyond the wave grid doesn't write depth, so transparent objects behind it still draw over it.
- On the WebGL 2 fallback, `readRenderTargetPixelsAsync` in three.js 0.187 leaves the wrong buffer bound, and later scene copies fail. `tools/lod-water/check.mjs` shows a reset.
- `body` can't be scaled.
