# triangular-engine/atmosphere

A physically based, lookup-table-driven planet atmosphere: sky colour, sunsets, aerial perspective, sun disc and limb glow, for planets from about 60 km to Earth-sized. It runs on `WebGPURenderer` (WebGPU, or its WebGL2 fallback) as TSL.

Status: **preview.** Try the lookup-table model at `/atmosphere-lab`. Plan 049 also covers the lightweight world lighting below.

## Moving daylight and scattering on three world shapes

`WorldAtmosphere` builds TSL expressions for a surface or sky in linear RGB. It uses Earth-like extinction, Rayleigh and forward Mie phase functions, and two representative scattering heights. A shared 128 × 32 RGBA8 table (16 KiB) stores the reference integrator's direct solar transmission and planetary shadow by local elevation and altitude. It builds once on first shader construction. Changing time, view, projection, density or unroll needs no rebake, ray march or extra render target. The application supplies geometry and the distance through air. For altitude-dependent physical profiles and multiple scattering use the lookup-table model described below.

| Shape | Geographic input to `elevation` | Example in the demo app |
| --- | --- | --- |
| `{ kind: 'sphere', declinationDeg: 18 }` | Original unit direction. At noon the sun is over longitude zero, toward +Z. Tilt it north with positive declination. | `/planet-showcase?seed=17&detail=world` → Atlas |
| `{ kind: 'cylinder', radiusM: 3200, bow: 0.55 }` | X along the axis, Z the original arc distance around the inner wall, in metres. One day wraps exactly once. | `/cylinder-coast` |
| `{ kind: 'plane', periodM: 120000, bow: 0.55 }` | X east, Z across the track, in metres. The pattern repeats every `periodM`. | `/plane-atmosphere` |

The cylinder and plane use a travelling wave with sinusoidal phase displacement across the track. `bow` is its amplitude in radians. Set it to zero for straight lines. This is a configurable game lighting model. It makes no assumptions about lamps or habitat windows. Use the original address even at full flattening. Moving the display cut changes the geometry only.

```ts
import { WorldAtmosphere } from 'triangular-engine/atmosphere';
import { cameraPosition, dot, length, normalize, positionWorld, uniform } from 'three/tsl';
import { Vector3 } from 'three';

const air = new WorldAtmosphere({ kind: 'plane', periodM: 120000 });
const localSun = uniform(new Vector3());
const ray = positionWorld.sub(cameraPosition);
const cosine = dot(normalize(ray), localSun);
const elevation = air.elevation(positionWorld);
// Build once with your own material, linear albedo node and sky material.
material.colorNode = air.scatter(air.illuminate(albedo, elevation), elevation, length(ray), cosine);
skyMaterial.colorNode = air.sky(localSun.y, normalize(ray).y, cosine);

// Before each render, supply your clock and absolute observer address.
air.setTime(hour, cycleEnabled);
air.sunAt(observer, localSun.value);
```

The initial mode is constant daylight. `setTime(hour, true)` uses a 24-hour day. Keep the hour unchanged to pause. `air.air.value = 0` removes surface scattering while keeping daylight. Hide the sky mesh separately. `density.value` scales the air column. For floating origins call `setOrigin(x,z)` with the absolute address of local zero and pass local positions to `elevation`. CPU calls `elevationAt` and `sunAt` take absolute coordinates. On the inside wall rotate the local sky vector into the displayed tangent frame.

For a bent globe use `spherePath(displayNormal, cameraToSurfaceM)`. For the sky, the optional final `scatter` argument takes an equivalent Earth altitude. Use `referenceHeight(altitudeM, radiusM)` to preserve the angular shadow of a miniature world. Density controls view extinction and the ground tint. It does not change the cached Earth reference or the sun's direction. Zero removes haze and tint. The solar clock still affects illumination.

For a finite habitat, clip each sightline in the displayed frame. This works from inside or outside either end, and through both lips of the unfolding wall.

```ts
import { HabitatAirVolume, WorldAtmosphere } from 'triangular-engine/atmosphere';
import { cameraPosition, dot, length, normalize, positionWorld } from 'three/tsl';

const air = new WorldAtmosphere({ kind: 'cylinder', radiusM: 3200 });
const volume = new HabitatAirVolume(3200, 16000); // radius, half length, optional air height
const delta = positionWorld.sub(cameraPosition);
const ray = normalize(delta);
const { path } = volume.segment(cameraPosition, ray, length(delta));
const sun = air.elevation(address); // original (x, height, station) in metres
const phase = dot(ray, air.wallSun(address, rotation)); // displayed station times curvature
material.colorNode = air.scatter(air.illuminate(albedo, sun), sun, path, phase);
// Once per frame, 0 for closed and 1 for flat.
volume.setUnroll(flat);
air.density.value = 1.5;
```

Use the same segment with a distant proxy for open sky, adding scattered light over space. The returned midpoint is the length-weighted mean distance for an approximate light sample. A ray can traverse two pieces of air, so this mean may lie between them. The cylinder and plane use the same Earth colour reference for artistic lighting. Only the sphere has a physical planetary shadow. Cloud interiors, cast shadows and terrain occlusion remain application responsibilities.

## Pieces

| Piece | What it is |
|---|---|
| `PhysicalAtmosphereProfile`, `createAtmospherePreset('earth' \| 'mars' \| 'none')` | The data: Rayleigh/Mie/absorber layers, phase asymmetry, sun, ground albedo. Lengths in metres, coefficients in 1/m. |
| `scaleAtmosphereProfile(profile, { radiusM, thickness?, hazeAtHorizon?, ... })` | Moves a profile to another planet radius so every equivalent viewpoint looks the same (lengths x k, coefficients / k), plus art knobs. |
| `bakeAtmosphereLuts(profile)` | CPU bake of the transmittance, multi-scatter and sky-irradiance tables (about 1-2 s). |
| `AtmosphereGpuModel` | Uploads the tables as textures and the profile as uniforms. `march(...)` builds the TSL for one view ray. `setProfile(...)` rebakes in place. |
| `AtmosphereBackdrop` | A full-screen mesh that draws the sky and an analytic ground sphere from the model. |
| `integrateRadiance`, `sunTransmittance`, ... | The float64 CPU reference the GPU path is tested against. |

Atmosphere tables are cached in memory and, where available, IndexedDB. To reuse persisted tables on startup, await `prewarmAtmosphereLuts([{ profile, options }])` before creating the atmosphere, using the exact profile and table options it will use. A miss bakes normally. Bump the LUT cache version when changing the bake maths.

## Minimal use

```ts
import { AtmosphereBackdrop, AtmosphereGpuModel, createAtmospherePreset } from 'triangular-engine/atmosphere';

const profile = createAtmospherePreset('earth', { radiusM: 600_000 });
if (profile.kind !== 'physical') throw new Error('expected a physical profile');

const model = new AtmosphereGpuModel(profile);
const backdrop = new AtmosphereBackdrop(model);
engine.scene.add(backdrop.mesh);

backdrop.setAltitude(2); // metres above the ground at the origin
model.setSunDirection(0.3, 0.05, 0.95); // local frame, y up
backdrop.exposure.value = 14; // radiance is relative to the sun, so exposure is large
```

The scene camera supplies only orientation and field of view. Keep it at the origin; the camera's altitude is `backdrop.altitude`, kept as a number because float32 positions lose metres at Earth scale. Use a `WebGPURenderer` (`preferredRenderer: 'webgpu'`).

## Cost

`march` is a fixed-count per-pixel loop (32 samples by default), the reference path. The sky-view table (below) replaces it for the sky inside the atmosphere. Neither has been timed on a real GPU yet (Plan 049, Phase 2c gate). Profile changes take one synchronous bake, about 1-2 s at the default sizes.

## Limits

- One absorber layer (ozone-like) per profile.
- Multiple scattering is Hillaire's isotropic approximation, not a full solution.
- No clouds, stars, ocean reflection or cell-planet integration yet.

## Sky-view table

`AtmosphereSkyViewLut` caches the sky for the camera's altitude and the sun's elevation in a small render target, so the sky is one texture fetch per pixel instead of a ray march. Pass it to the backdrop and call `backdrop.update(renderer)` once per frame, outside any render pass:

```ts
const skyView = new AtmosphereSkyViewLut(model);
const backdrop = new AtmosphereBackdrop(model, { skyView });
engine.tick$.subscribe(() => backdrop.update(engine.renderer as WebGPURenderer));
```

The table is re-rendered only when the altitude or the sun's elevation moves past a tolerance (or the profile changes). It is used while the camera is inside the atmosphere; above it, only the pixels that cross the air are marched. `backdrop.skyViewEnabled.value = 0` switches back to the per-pixel march for comparison.

## From space

The table cannot serve a camera above the atmosphere, and there the planet's disc can fill much of the screen, so a per-pixel march is the most expensive case. The backdrop therefore marches the air at a fraction of the screen resolution (`spaceScale`, default 0.5, so a quarter of the pixels) into a small target and upsamples it; the ground, checker and sun disc stay full-resolution. It needs the camera to build the rays:

```ts
engine.tick$.subscribe(() => backdrop.update(engine.renderer as WebGPURenderer, engine.camera));
```

Without the camera argument, or with `backdrop.spaceLowResEnabled.value = 0` or `spaceScale: 0`, every pixel is marched. The pass only runs while the camera is above the top of the atmosphere.

## Several atmospheres in one scene

A backdrop is a full-screen opaque quad by default, so two of them wipe each other: the last one drawn replaces the first, and rays that miss its planet are black. For a planet with a moon, or a whole system, follow these rules (Plan 078):

- **One atmosphere owns the sky.** Leave `backdrop.ownsSky` true (the default) on exactly one: it keeps the full-screen opaque quad, the stars and the sun disc, from the ground to deep space. Set `ownsSky = false` on every other `PlanetAtmosphere` (or pass `backdrop: { ownsSky: false }`). Which one owns is the consumer's choice, for example the gravity primary or the one the camera is nearest to; change it at any time.
- **A non-owner draws only its own air, and only from space.** While the camera is outside its air, the backdrop covers the screen bounds of the atmosphere shell (the planet's radius plus the air's height, projected and clamped to the screen) and blends over what is already drawn with premultiplied alpha: rays that miss the planet stay transparent, and the air dims the owner's sky behind it by its mean transmittance. It draws no stars and no sun disc of its own. The from-space march (`spaceScale`, default 0.5) runs only inside those bounds, so a far atmosphere costs by the pixels it covers.
- **Inside a non-owner's air it is full-screen and opaque** (the camera's sky is its own), so make it the owner too when the camera enters it. Overlapping shells with the camera inside both are not supported.
- **Nearby is apparent size.** `backdrop.apparentAngularRadius` (radians; the half-angle of the cone that contains the shell, a quarter turn inside it) is updated each frame, and `backdrop.minAngularRadius` is the smallest a non-owner is still drawn at. The default, `DEFAULT_MIN_ANGULAR_RADIUS`, is 0.25 degrees: about 4.6 pixels of radius at a 50 degree field of view on a 1080 pixel frame, where Earth-like air (about 1% of the radius) is well under a pixel. Smaller than that the backdrop is skipped completely (no draw, no march; `backdrop.coverage` is `'culled'` and `mesh.visible` false), and it fades in over the next doubling, so crossing the threshold never pops. Override it per atmosphere with `backdrop: { minAngularRadius }` or by writing the property; 0 draws at any size. A consumer that swaps a far body's atmosphere for a lit point or star can use the same number.
- `backdrop.coverage` is `'full'`, `'bounded'` or `'culled'`, and `backdrop.screenBounds` is the clip-space rectangle. `PlanetAtmosphere.update` supplies the shell (`backdrop.setShell(centre, radius)`, world units, planet scale included); a bare `AtmosphereBackdrop` has no shell and always covers the full screen until you call it. The pure maths is exported from `atmosphere-backdrop-bounds` (`apparentAngularRadius`, `shellScreenBounds`, `angularRadiusFade`, `screenRectToPixels`).
- **Limits.** Sky bodies (`addSkyBody`) are discs at infinity that belong to the owner's atmosphere; do not add them to non-owners. A bounded draw dims what is behind it by one mean transmittance, not per colour channel. The bounds assume a symmetric perspective frustum (no view offset). Foreground haze on real planet-material surfaces is opt-in (see Sky objects below).

## Adding it to a game's planet

`<planetAtmosphere>` (or the `PlanetAtmosphere` class behind it) does all of the wiring below: it builds the model, the sky-view table, the sky behind the planet and the binding, puts the lighting and haze stages on your surfaces, and updates once per frame. The scene needs `preferredRenderer: 'webgpu'`.

```ts
import { PlanetAtmosphereComponent } from 'triangular-engine/atmosphere';
```

```html
<planetAtmosphere
  preset="earth"
  [radius]="600_000"
  [radiusUnits]="1"
  [planet]="planetGroup"
  [surfaces]="[surface, ocean.material]"
  [sunDirection]="sunBody"
  [morph]="surface.morph.uMorph"
/>
```

| Input | Meaning |
|---|---|
| `preset`, `profile` | `'earth'` (default) or `'mars'`, or a custom `PhysicalAtmosphereProfile` scaled to `radius` like a preset. |
| `radius` (required, or from a `<planet>`), `thickness` | Planet radius in metres; air height / radius (default: the preset's). Changing either, or the preset, rebakes the tables (about 1-2 s). |
| `radiusUnits` | The planet mesh's radius in world units. Default `radius` (one unit is a metre). |
| `planet` | The planet's root object; its transform is the body frame. Default: the scene, with the planet at its origin. |
| `surfaces`, `lighting`, `haze` | Surfaces to light (stage 4) and haze (stage 6): any `PlanetSurfaceMaterial`, planet or ocean. Removing one from the array restores its default stages. |
| `sunDirection` | Direction to the sun in the body frame (`Vector3` or `[x, y, z]`). Default: the `<planet>`'s, else `[0, 0, 1]`. |
| `morph` | Pass the material's `morph.uMorph` to share one value (read at start), or a number. Default: the `<planet>`'s morph uniform, else 0. |
| `exposure`, `enabled`, `sky` | Exposure (default 8); `enabled = false` skips the atmosphere on the surfaces without a recompile and hides the sky; `sky = false` hides only the sky. |
| `stars` | Star brightness, 0 (default) for none. See [Sky objects](#sky-objects). |

**Inside `<planet>`.** `<planetAtmosphere>` reads the `PLANET_CONTEXT` that the `<planet>` component (`triangular-engine/lod-surface`) provides, for any of `radius`, `sunDirection` and `morph` you leave out; an input you set always wins. The morph is the planet's shared `uMorph` uniform, passed when the atmosphere is built, so it follows the planet every frame. With neither an own nor a planet `radius`, `ngOnInit` throws. The sun is in the planet's body frame, which equals the scene frame while the planet sits at the origin with no `planet` transform, as `<planet>` assumes. This entry imports only the root token, not `lod-surface`.

```html
<planet [radius]="600_000" [sunDirection]="sun">
  <planetTerrain />
  <planetAtmosphere preset="earth" [surfaces]="[surface]" />
</planet>
```

The component's `atmosphere()` signal gives the `PlanetAtmosphere` for anything else (its `binding`, `model`, `backdrop`).

**Frame order.** The component updates in the engine's `beforeRender$`, after the camera controls settle in `lateUpdate$`, and reads its inputs at that moment. Write the morph and the planet's transform by `lateUpdate$`, and don't move the camera in `beforeRender$`.

Without Angular, or to call the update yourself:

```ts
const atmosphere = new PlanetAtmosphere({ preset: 'earth', radiusM: 600_000, radiusUnits: 1, planet, morph: surface.morph.uMorph });
atmosphere.withAtmosphere(surface).withAtmosphere(ocean.material); // { lighting?, haze? } per surface
scene.add(atmosphere.object); // a group: the sky and any sky bodies
atmosphere.sunDirection.set(x, y, z);
engine.beforeRender$.subscribe(() => atmosphere.update(renderer, engine.camera));
atmosphere.configure({ thickness: 0.05 }); // rebakes only when the air or the size changed
atmosphere.dispose(); // takes the stages off, removes the sky, frees the GPU resources
```

Surfaces are taken structurally (`IAtmosphereSurface`: `setLightingStage` and `setAtmosphereStage`), so this entry point does not import `triangular-engine/planet-material`. Other materials (`withAtmosphere(nodeMaterial)`) and haze on non-planet objects are not covered yet (Plan 049, Phase 4).

## Sky objects

Stars, moons and other bodies are seen through the same air as the sky behind them: the haze covers them near the horizon, the long path there reddens them, and a bright day sky hides them.

```ts
atmosphere.stars = 1; // or <planetAtmosphere [stars]="1">
atmosphere.starRotation.setFromAxisAngle(axis, angle); // the stars in the body frame; turn them with the sun for a day
const moon = atmosphere.addSkyBody({ direction: [0.9, 0.2, 0.3], angularRadiusDeg: 0.26, albedo: new Color(0.14, 0.14, 0.14) });
moon.direction.set(x, y, z); // body frame, like sunDirection; read in update()
atmosphere.removeSkyBody(moon);
```

- **Stars** are drawn by the backdrop, procedurally (`starField(dir, pixelAngle)`: cube-face cells, at most one star per cell, placed by an integer hash, three layers from a few bright to many faint). A star is a Gaussian about half a pixel wide at any field of view; a layer fades out once its cells are under 3-6 pixels across. They are display-referred (added after exposure), multiplied by the air's transmittance, and fade out as the sky behind them brightens (linear luminance 0.003 to 0.04, `STAR_FADE_LUMA_START`/`END`), so they show at night and in late twilight and never in the day. They are part of the sky: `sky = false` hides them. `starFieldAt(dir, pixelAngle)` is the CPU twin.
- **Sky bodies** (`AtmosphereSkyBody`, or `PlanetAtmosphere.addSkyBody`) are a disc at infinity, lit by the sun as a sphere (so they show phases), plus an optional `emission`. They are drawn after the sky and before the scene (render order -999, no depth test), so the planet and every scene object cover them. Their rim blends into the sky colour behind, so they stay opaque. A body does not light the air or the ground. With the sky off they stay, seen through no air.
- **Your own sky objects:** in a TSL material drawn after the backdrop, `backdrop.atmosphereSky(worldDir)` returns `{ inscatter, transmittance }` (display units, exposure applied), and `backdrop.skyObject(radiance, worldDir)` is `radiance x exposure x transmittance + inscatter`.
- **A real planet or moon behind another body's air:** add `foreground.foregroundPerspective()` as an overlay on its `PlanetSurfaceMaterial`, after its own atmosphere: `material.addAtmosphereOverlay({ id: 'foreground', stage: foreground.foregroundPerspective() })`. Remove it with `material.removeAtmosphereOverlay('foreground')` when the foreground changes or the material is destroyed. `foreground.update(renderer, camera)` must run each frame. The finite ray stops at the fragment, so foreground objects and rays missing the air stay clear. This is a per-fragment march; it assumes a spherical atmosphere and an unscaled planet root, and the caller must choose and order foreground atmospheres. It does not tint clouds or other materials.
- On the flat map (`morph > 0`) the sky's sun is moved to keep the sun angle under the camera; bodies and stars keep their true directions.

## On the planet material

`PlanetAtmosphereBinding` fills two stages of `PlanetSurfaceMaterial` (see the [planet material guide](../planet-material/README.md)): the lighting stage and the atmosphere stage. The sky and limb glow behind the globe stay with `AtmosphereBackdrop` (set `groundEnabled.value = 0`), which draws behind the mesh.

```ts
// aerialPerspective: true reads the haze from a froxel table (recommended); omit it for one march per fragment
const binding = new PlanetAtmosphereBinding(model, { radiusUnits: 1, aerialPerspective: true }); // radiusUnits: the globe's radius in mesh units
const material = new PlanetSurfaceMaterial({
  lighting: { id: 'atmosphere', stage: binding.lighting() },
  atmosphere: { id: 'atmosphere', stage: binding.perspective() },
});

binding.setSunBody(x, y, z); // sun direction in the planet's body frame
engine.beforeRender$.subscribe(() => { // after the camera controls have settled
  binding.sync(engine.camera, globe, backdrop); // camera altitude, body-frame camera, backdrop frame and sun
  binding.update(renderer); // re-renders the froxel table when the camera or the sun moved
  backdrop.update(renderer, engine.camera);
});
```

- `lighting()` relights the surface as `albedo x (sun transmittance x N.L x directShadow + sky irradiance) x sunVisibility x sun irradiance / pi x exposure`, using each point's own sun angle. It replaces the PBR result (other scene lights and normal maps do not reach it); the emissive stack is added back. `sunVisibility` (the material's occluders times `binding.sunVisibility`) is an eclipse: it darkens the direct and the sky light.
- `lighting({ normal, directShadow })` takes two optional per-pixel inputs, each `(context, input) => node`. `normal` (`vec3`, the body frame of `context.sphereNormal`) replaces the sphere normal in `N.L` only. `directShadow` (`float`, 0 shadowed to 1 lit) scales the direct term only, so a cast shadow keeps the sky light. The sun's transmittance and the sky irradiance keep the sphere normal's sun angle: a tilted canopy or roof gets the same sky light as the far form that stands in for it (no sky-view factor; for normals within 40 degrees of up that factor would be 0.88 or more). Without inputs the graph is unchanged. The same stage works on any TSL material that supplies the context:

  ```ts
  const lit = binding.lighting({
    normal: () => crownNormalBody, // vec3, body frame
    directShadow: () => shade, // float, 0..1
  })({ sphereNormal: radial, radialDirection: radial, cameraDistance }, { color, sunVisibility: float(1), surface: { albedo }, emissive: null });
  ```
- `perspective()` attenuates the colour along the camera-to-surface ray and adds that ray's in-scattering. With `aerialPerspective` it is one lookup in a froxel table (`AtmosphereAerialPerspectiveLut`: radiance and optical depth for a grid of screen positions and distances, re-rendered by `binding.update(renderer)` only when the camera, the sun or the profile moved); the fragment's real distance is used, so terrain height is included. Without it, one march per fragment on the sphere of the planet's radius (several times the cost on a planet that fills the screen). The table resolves the last texel of the planet's disc poorly, so the very rim can lose some haze. The mid-morph flat map is not modelled yet.
- The planet may sit anywhere and turn any way: the stages work in its body frame, and `sync` points the backdrop's local frame at the camera's radial direction. The mesh's size in metres is the profile's radius, so `radiusUnits` sets the scale; call `binding.refreshScale()` after `model.setProfile` changes the radius (or `refreshScale(radiusUnits)` when the mesh's size changes). `options.morph` takes the material's morph uniform instead of the binding owning one.
- `exposure` lives on the binding and is copied to the backdrop by `sync`, so the surface and the sky agree.

Try it at `/atmosphere-planet`.

<!-- doc-section section-id="sec_fa7da7a9cfe9" path="projects/triangular-engine/atmosphere" baseline-tokens="52449" -->
**Why this exists.** One atmosphere model has to look right from the ground to orbit on planets of any size, and stay cheap enough to run beside a streaming terrain. So the expensive part (transmittance, multi-scatter, sky irradiance) is baked once on the CPU into small tables, and the GPU only does lookups and a short march. A float64 CPU reference integrator is kept in the package so the GPU path is tested against known-good numbers rather than against itself.

**Constraints.** Lengths are metres and coefficients are 1/m; `scaleAtmosphereProfile` rescales a profile to another radius so equivalent viewpoints match. Rebaking (`setProfile`) costs 1-2 s, so treat it as setup, not per-frame work. The aerial-perspective table re-renders only when camera, sun or profile moves. Everything is TSL for `WebGPURenderer`; there is no classic-WebGL path.

**Public boundary.** `public-api.ts` exports the profile, presets, scaling, LUT bake, GPU model, backdrop, planet stages, aerial perspective, and `PlanetAtmosphere` with its `<planetAtmosphere>` component. The reference integrator is exported for tests and comparison, not for rendering.
<!-- /doc-section -->

### Flat map and the morph

Set `binding.morph.value` (0 globe, 1 flat map) each frame, with the planet material's morph. `perspective()` then blends the spherical haze with a flat slab of air over each surface point's own plane (`AtmosphereGpuModel.slab`), and `lighting()` already reads each point's own sun angle, so dusk crosses the map where it should. The backdrop (the sky behind a sphere) has no flat counterpart yet: hide it as the map unrolls. The slab ignores the ozone-like absorber and the fragment's own height.
