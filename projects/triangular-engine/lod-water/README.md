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

`body` places that frame in the scene by position and rotation. Everything is drawn relative to the camera, so an Earth-sized planet and a floating origin both work.

## Waves and physics

`water.heightAt(point)` gives the height above sea level at a point of the body frame. It is the surface you see near the camera, so buoyancy and boats can use it. `Swell` is the same function without a renderer, for a server or a worker. Height depends only on place, time and wave height, so there is nothing to synchronise except those.

`waveHeightM` is the significant wave height. `SEA_STATES` names three: calm (0.35 m), swell (1.6 m) and storm (5 m). Change it gradually for weather. Whitecaps follow from how steep the crests are.

## Looks

`setLook('realistic' | 'stylized')` starts from a named look. Pass an object to change parts of it, such as `{ deep: '#1b2a49', stylized: 0.4 }`. Set `horizon` and `zenith` to your own sky's colours, because the water reflects those two and not the scene.

## How it draws

The water is two ordinary meshes at the start of the transparent queue. One is a grid of real waves around the camera, reaching 1200 m at sea level and further from higher up. The other solves the rest of the surface for each pixel, along with the view from under water. Each frame copies the scene's colour and depth once, for refraction and absorption.

## Limits

- `logarithmicDepthBuffer` isn't supported. Use `reversedDepthBuffer`.
- Shorelines, breaking waves on beaches, wakes and splashes aren't included yet.
- Reflections show the sky colours only, not scene objects.
- The surface beyond the wave grid doesn't write depth, so transparent objects behind it still draw over it.
- On the WebGL 2 fallback, `readRenderTargetPixelsAsync` in three.js 0.187 leaves the wrong buffer bound, and later scene copies fail. `tools/lod-water/check.mjs` shows a reset.
- `body` can't be scaled.
