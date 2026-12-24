---
name: triangular-engine
description: Angular-first 3D engine powered by Three.js. Use this skill when creating, modifying, or debugging 3D scenes, physics simulations, GLTF loading, post-processing effects, or any code that uses the `triangular-engine` library.
---

# Triangular Engine Skill

This skill provides comprehensive guidance for working with the `triangular-engine` Angular library — an Angular-first 3D engine powered by Three.js with optional Rapier/Jolt physics.

**Use this skill whenever:**

- Creating or modifying 3D scenes in Angular
- Adding meshes, lights, cameras, materials, or geometry
- Setting up physics (Rapier or Jolt)
- Configuring post-processing effects
- Loading GLTF models or textures
- Debugging engine-related issues

---

## Public entry points

Use public package entry points in consumer apps; do not import internal source paths:

- Core: `triangular-engine`
- Rapier physics: `triangular-engine/rapier`
- Jolt physics: `triangular-engine/jolt`
- PMNDRS helpers: `triangular-engine/pmndrs`
- Post-processing: `triangular-engine/postprocessing`
- Image compression adapter: `triangular-engine/image-compression`
- TSL cell-planet surface material (WebGPURenderer): `triangular-engine/planet-material`
- LOD terrain for games (WebGPURenderer): `triangular-engine/lod-surface`
- Reusable browser test runner and contracts: `triangular-engine/testing`
- Reusable development progress viewer: `triangular-engine/development-map`

For repeatable game tests, camera paths, visual review, performance diagnostics and
one-click test URLs, use the [triangular-engine-testing skill](../triangular-engine-testing/SKILL.md).
It ships with the installed package at `skills/triangular-engine-testing/SKILL.md`.

### Where the detailed guides are

Read the guide for an entry before writing code against it. Paths below are relative to the
package root: `node_modules/triangular-engine/` in an installed app, `projects/triangular-engine/`
in this repository. Each entry's TSDoc also shows in IDE hovers.

| Need                                             | Read                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Install, first scene, Draco and assets           | `docs/getting-started.md`, `docs/assets-and-loading.md`              |
| Core concepts, components, selectors             | `docs/core-concepts.md`, `docs/components.md`, `docs/api/selectors.md` |
| Services and the frame loop                      | `docs/services.md`, `docs/entry-points.md`                           |
| Shadows, particles, audio                        | `docs/shadows.md`, `docs/particles.md`, `docs/audio.md`              |
| Which secondary entry to import                  | `docs/entry-points.md`                                               |
| Rapier physics                                   | `rapier/README.md`                                                   |
| Jolt physics                                     | `jolt/README.md`                                                     |
| PMNDRS billboard and sparkles                    | `pmndrs/README.md`                                                   |
| Planet atmosphere                                | `atmosphere/README.md`                                               |
| Planet surface material (`WebGPURenderer`)       | `planet-material/README.md`                                          |
| LOD terrain (`<planetTerrain>`, `<flatTerrain>`)    | `lod-surface/README.md`                                             |
| Cell planets: 3D globe ↔ 2.5D map                | `worldgen/render/README.md`; generation in `worldgen/README.md`      |
| Characters and facial animation                  | `characters/README.md`                                               |
| Procedural flora and craft parts                 | `procedural/README.md`                                               |
| CPU/GPU/worker data transport                    | `gpu-data-flow/README.md`                                            |
| Water, terrain, scatter                          | `water/README.md`, `terrain/README.md`, `scatter/README.md`          |
| Live cursors, signals, following other players   | `presence/README.md`                                                 |
| Browser test runner                              | `testing/README.md`, plus the `triangular-engine-testing` skill       |
| Share videos/stills in agent chats               | The `share-media-in-chat` skill (source: `../share-media-in-chat/SKILL.md`; installed: `skills/share-media-in-chat/SKILL.md`) |
| Development map viewer                           | `development-map/README.md`                                           |
| Agent tools: inspect a running scene, WebMCP     | `agent-tools/README.md`                                              |

---

## 1. Installation & Setup

### Install Dependencies

```bash
npm i triangular-engine three three-mesh-bvh dexie
```

Optional physics:

```bash
# Rapier (recommended)
npm i @dimforge/rapier3d-compat

# OR Jolt
npm i jolt-physics

# PMNDRS helpers (optional)
npm i @pmndrs/vanilla
```

### Peer Dependencies (must be in your app)

| Package           | Version    |
| ----------------- | ---------- |
| `@angular/common` | `^20.3.3`  |
| `@angular/core`   | `^20.3.3`  |
| `three`           | `^0.187.0` |
| `dexie`           | `^4.2.1`   |

Optional image compression (for `ScreenshotService` post-capture compression):

```bash
npm i browser-image-compression
```

### Configure `angular.json` Assets

Add the following to your project's `angular.json` → `architect.build.options.assets`:

```json
{
  "glob": "**/*",
  "input": "node_modules/triangular-engine/assets",
  "output": "triangular-engine"
}
```

For DRACO-compressed GLTF models, also add:

```json
{
  "glob": "**/*",
  "input": "node_modules/three/examples/jsm/libs/draco/",
  "output": "draco/"
}
```

### Local Development with `npm link`

When working with a locally-built version of the library:

```bash
# In the triangular-engine workspace
npm run link

# In your app
npm link triangular-engine
```

**Critical:** You MUST set `"preserveSymlinks": true` in your app's `angular.json` → `architect.build.options` to avoid `NullInjectorError` issues (e.g. `_HighContrastModeDetector` token failures).

Also add to your app's `tsconfig.json`:

```json
{
  "compilerOptions": {
    "paths": {
      "triangular-engine": ["node_modules/triangular-engine"]
    }
  }
}
```

---

## 2. Core Pattern: Providing the Engine

Every component that hosts a `<scene>` **MUST** provide `EngineService`. Use the static helper:

```typescript
import { Component } from "@angular/core";
import { EngineModule, EngineService } from "triangular-engine";

@Component({
  selector: "app-my-scene",
  imports: [EngineModule],
  providers: EngineService.provide({ showFPS: true }),
  template: `
    <scene [showFps]="true">
      <!-- 3D content here -->
    </scene>
  `,
})
export class MySceneComponent {}
```

### Engine Options

```typescript
EngineService.provide({
  showFPS: true, // Show FPS counter
  transparent: true, // Transparent canvas background
  preferredRenderer: "webgl", // 'webgl' | 'webgpu'
});
```

Renderers ask for the high-performance GPU by default (`powerPreference: 'high-performance'`). A scene that should
use less passes `powerPreference: 'low-power'` in `webGLRendererParameters` / `webGpuRendererParameters`.

### Rules

- **One `<scene>` per component/viewport.** Do NOT nest multiple `<scene>` elements.
- Always import `EngineModule` — it re-exports all engine components.
- Provide `EngineService` at the component level, NOT at the root/module level.
- **Never set `display: block` (or `width`/`height: 100%`) on `<scene>` or on a full-screen page's `:host` when using `flex-page`.** `SceneComponent` carries `host: { class: 'flex-page' }` (`display: flex; flex: 1`) and self-sizes inside a flex parent. Overriding `:host` or `scene` with `display: block` fights `flex-page` and collapses the 3D scene to `0px`. If you need an anchor for overlay panels, use `:host { position: relative; }` only.

### Camera clipping and depth

- Preserve the engine's camera and controls defaults. Do not add `[near]`, `[far]`, or arbitrary large clip-plane values as generic 3D or z-fighting fixes.
- Omit those inputs unless the user explicitly requests a clipping change or diagnostics show that the existing defaults actually clip required geometry.
- If a change is justified, derive both planes from the real scene bounds and camera movement, explain the reason, and keep `far / near` as small as practical. `logarithmicDepthBuffer` does not make an unnecessarily large far plane harmless.

---

## 3. Component Selectors Reference

All components are standalone. Import `EngineModule` for convenience.

### Core Nodes

| Selector      | Description                                      |
| ------------- | ------------------------------------------------ |
| `scene`       | Scene host — contains the canvas and render loop |
| `group`       | Logical container (Three.js `Group`)             |
| `mesh`        | Renderable mesh                                  |
| `points`      | Point cloud                                      |
| `sprite`      | Screen-aligned sprite                            |
| `primitive`   | Low-level Three.js object wrapper                |
| `gridHelper`  | Grid visualization                               |
| `arrowHelper` | Arrow visualization                              |

### Camera & Controls

| Selector        | Key Inputs                                                 |
| --------------- | ---------------------------------------------------------- |
| `camera`        | `position`, `lookAt`, `isActive`, `far`                    |
| `orthographicCamera` | Orthographic camera with `left`, `right`, `top`, `bottom`, `near`, `far` |
| `orbitControls` | `target`, `cameraPosition`, `isActive`, `follow`, `moveBy` |

### Geometry

| Selector          | Params                                                 |
| ----------------- | ------------------------------------------------------ |
| `boxGeometry`     | `[params]="[width, height, depth]"`                    |
| `sphereGeometry`  | `[params]="{ radius, widthSegments, heightSegments }"` |
| `planeGeometry`   | `[params]="[width, height]"`                           |
| `capsuleGeometry` | —                                                      |
| `bufferGeometry`  | Custom geometry with `bufferAttribute` children        |

### Materials

| Selector               | Key Inputs                                                             |
| ---------------------- | ---------------------------------------------------------------------- |
| `meshStandardMaterial` | `params` (color, emissive, roughness, metalness), `map` (texture path) |
| `meshNormalMaterial`   | —                                                                      |
| `meshBasicMaterial`    | `params`                                                               |
| `shaderMaterial`       | Custom GLSL shaders                                                    |
| `rawShaderMaterial`    | Custom raw GLSL shaders                                                |
| `pointsMaterial`       | For use with `<points>`                                                |
| `spriteMaterial`       | For use with `<sprite>`                                                |

### Lights

| Selector           | Key Inputs                                     |
| ------------------ | ---------------------------------------------- |
| `ambientLight`     | `intensity`, `color`                           |
| `directionalLight` | `position`, `castShadow`, `color`, `intensity` |
| `pointLight`       | `position`, `color`, `intensity`               |

### Post-Processing (WebGL only)

| Selector          | Key Inputs                        |
| ----------------- | --------------------------------- |
| `effect-composer` | Wraps pass components             |
| `unrealBloomPass` | `strength`, `radius`, `threshold` |
| `glitchPass`      | `goWild`                          |
| `smaaPass`        | —                                 |
| `outputPass`      | — (should be last)                |
| `shaderPass`      | Custom shader pass                |

### GLTF

| Selector | Key Inputs                           |
| -------- | ------------------------------------ |
| `gltf`   | `gltfPath`, `enableBVH`, `cachePath` |

### CSS Renderers

| Selector | Description                                  |
| -------- | -------------------------------------------- |
| `css2d`  | Overlay HTML in 3D (screen-aligned)          |
| `css3d`  | Overlay HTML in 3D (perspective-transformed) |

### Physics (Rapier)

| Selector             | Key Inputs                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `physics`            | `gravity`, `debug`, `paused`                                                                                         |
| `rigidBody`          | `rigidBodyType` (0=Dynamic, 1=Fixed, 2=KinematicPosition, 3=KinematicVelocity), `position`, `velocity`, `mass`, `id` |
| `cuboidCollider`     | `halfExtents`                                                                                                        |
| `ballCollider`       | `radius`                                                                                                             |
| `capsuleCollider`    | —                                                                                                                    |
| `cylinderCollider`   | —                                                                                                                    |
| `coneCollider`       | —                                                                                                                    |
| `fixedJoint`         | `anchor1`, `frame1`, `anchor2`, `frame2`                                                                             |
| `sphericalJoint`     | `anchor1`, `anchor2`                                                                                                 |
| `springJoint`        | `anchor1`, `anchor2`, `axis`, `stiffness`, `damping`, `target`                                                       |
| `instancedRigidBody` | `maxCount`                                                                                                           |

### Physics (Jolt)

| Selector              | Key Inputs                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `joltPhysics`        | `gravity`, `debug`                                                                        |
| `joltRigidBody`     | `motionType` (0=Static, 1=Kinematic, 2=Dynamic), `position`, `rotation`, `velocity`, `id` |
| `joltBoxShape`      | `params` `[w, h, d]`                                                                      |
| `joltSphereShape`   | `radius`                                                                                  |
| `joltCapsuleShape`  | `params` `[halfHeight, radius]`                                                           |
| `joltCylinderShape` | `params` `[halfHeight, radius]`                                                           |
| `joltHullShape`     | Convex hull from points                                                                   |
| `joltMeshShape`     | Triangle mesh (static only)                                                               |

### Features & UI

| Selector             | Description                  |
| -------------------- | ---------------------------- |
| `skyBox`             | Sky environment              |
| `ocean`              | Ocean surface                |
| `performanceMonitor` | FPS/performance overlay      |
| `sceneTree`          | Optional Material viewer (`triangular-engine/scene-tree`) |
| `engine-ui`          | UI shell with portal areas   |
| `engine-stats`       | Stats overlay                |
| `portalOutlet`       | Portal outlet from `@daxur-studios/portal-layout` |
| `[portalTarget]`     | Dynamic portal registration from `@daxur-studios/portal-layout` |
| `[raycast]`          | Raycast directive            |

Scene Tree is not included in core `EngineModule`. Import its component from `triangular-engine/scene-tree` for direct use, or add that entry's `provideSceneTree()` beside the scene's engine provider and set `userInterface.showSceneTree` to enable the built-in panel.

---

## 4. Common Object3D Inputs

All 3D node components extend `Object3DComponent` and accept:

| Input           | Type                  | Description                  |
| --------------- | --------------------- | ---------------------------- |
| `position`      | `[x, y, z]`           | World/local position         |
| `rotation`      | `[x, y, z]`           | Euler rotation (radians)     |
| `scale`         | `number \| [x, y, z]` | Uniform or per-axis scale    |
| `name`          | `string`              | Name for the Three.js object |
| `castShadow`    | `boolean`             | Whether to cast shadows      |
| `receiveShadow` | `boolean`             | Whether to receive shadows   |

---

## 5. Services

### EngineService

Core rendering and control service. Inject it in components that host `<scene>`.

```typescript
private readonly engineService = inject(EngineService);
```

**Key APIs:**

- `scene` — The Three.js `Scene` instance
- `renderer` — The `WebGLRenderer` or `WebGPURenderer`
- `camera$` — `BehaviorSubject<Camera>` for the active camera
- `tick$` — `BehaviorSubject<number>` emitting delta time each frame
- `postTick$` — after every `tick$` subscriber; late simulation work (a signal written here still lands this frame with `syncChangeDetection: 'perFrame'`)
- `lateUpdate$` — after `postTick$` and the change-detection sync; `orbitControls`' `follow` and a `directionalLight`'s `shadowFollow` read the followed object here
- `beforeRender$` — after `lateUpdate$`, immediately before the render; for camera-relative systems that need the settled camera
- `lastSyncMs` — how long the last per-frame change-detection sync took
- `framePhase` — where the loop is in the frame (`'tick'`, `'postTick'`, `'sync'`, `'lateUpdate'`, `'beforeRender'`, `'render'`, `'lateCheck'`, `'idle'`)
- `elapsedTime$` — `BehaviorSubject<number>` total elapsed time
- `setSpeedFactor(timeSpeed)` — Scale engine time progression, including `0` to pause simulation time
- `switchCamera(camera)` — Switch active camera
- `requestSingleRender()` — Trigger a single render frame
- `setFPSLimit(fps)` — Limit rendering FPS
- `composer` — `EffectComposer | undefined` for post-processing
- Input streams: `keydown$`, `keyup$`, `mousemove$`, `mouseup$`, `mousedown$`, `click$`, `wheel$`, `contextmenu$`

### PhysicsService

Rapier physics world management.

- `world$`, `beforeStep$`, `stepped$`
- `getRigidBodyById(id)` — Look up a rigid body by its string ID
- `setSimulatePhysics(paused)` — Pause/resume physics
- `setDebugState(debug)` — Toggle debug visualization

### LoaderService

Asset loading with caching.

- `loadAndCacheGltf(path, cachePath?, force?)` — Load and cache GLTF
- `loadAndCacheTexture(path)` — Load and cache texture
- Sets Draco decoder path to `/draco/`

### ScreenshotService

Service for capturing screenshots, progressive anti-aliased renderings (`Blob`), and thumbnails, with optional image compression, file download, and clipboard copy.

```typescript
import { ScreenshotService } from 'triangular-engine';
// Optional compression adapter in app.config.ts:
import { provideBrowserImageCompression } from 'triangular-engine/image-compression';
```

```typescript
private readonly screenshotService = inject(ScreenshotService);

// Capture screenshot as a Blob
const blob = await this.screenshotService.capture({
  format: 'image/webp', // 'image/webp' | 'image/png' | 'image/jpeg'
  quality: 0.85,
  samples: 1, // 1 = instant single pass; 8..32 = progressive sub-pixel SSAA
  multiplier: 1, // Resolution scale (e.g. 2 for 2x resolution)
  resolution: { width: 480, height: 270 }, // Optional explicit resolution override
  hideOverlays: true, // Auto-hide CSS2D/CSS3D overlays during capture
  compress: {
    maxSizeMB: 0.1,
    maxWidthOrHeight: 480,
    quality: 0.85,
    fileType: 'image/webp',
    useWebWorker: true,
  },
});

// Capture and trigger immediate browser download
await this.screenshotService.captureAndDownload({ fileName: 'my-scene.webp' });

// Copy to system clipboard
await this.screenshotService.copyToClipboard(blob);
```

**Key APIs:**

- `capture(options?)` — Promise resolving to captured `Blob`. Forces `engine.render(..., force: true)` before reading the canvas buffer so captures are never empty/black.
- `captureAndDownload(options?)` — Captures and triggers immediate browser file download.
- `copyToClipboard(blob)` — Writes image blob to clipboard via Clipboard API.
- `download(blob, fileName?)` — Triggers file download for an existing blob.

### AudioService & Audio Components

Triangular Engine includes a Three.js-powered 3D spatial audio system and multi-bus mixer (`master`, `music`, `sfx`, `ambient`, `voice`, `ui`). See `docs/audio.md` for full documentation.

```typescript
import { AudioService } from 'triangular-engine';

private readonly audioService = inject(AudioService);

// 2D One-shot UI / sting playback
await this.audioService.playOneShot('assets/audio/click.mp3', { bus: 'ui', volume: 0.5 });

// 3D Positional One-shot in world space (accepts AudioBuffer or file path)
await this.audioService.playPositionalOneShot(bufferOrSrc, [x, y, z], {
  bus: 'sfx',
  refDistance: 5,
  maxDistance: 50,
  rolloffFactor: 1.2,
  volume: 0.8,
});
```

**Declarative Audio Components:**

- `<audioListener>`: Virtual microphone/ears in the scene. Auto-attaches to active camera by default (`[attachToActiveCamera]="true"`).
- `<positionalAudio>`: 3D spatialized audio source attached to any 3D entity (`[src]`, `[buffer]`, `[refDistance]`, `[maxDistance]`, `[rolloffFactor]`, `[distanceModel]`, `bus="sfx"`).
- `<ambientAudio>`: Non-positional 2D global background music or ambience (`[src]`, `[buffer]`, `[loop]`, `bus="music"`).

---

## 6. Code Examples

### Minimal Scene

```typescript
@Component({
  selector: "app-demo",
  imports: [EngineModule],
  providers: EngineService.provide({ showFPS: true }),
  template: `
    <scene [showFps]="true">
      <camera [position]="[4, 3, 6]" [lookAt]="[0, 0, 0]" />
      <directionalLight [position]="[3, 5, 2]" />
      <mesh>
        <boxGeometry [params]="[2, 2, 2]" />
        <meshStandardMaterial />
      </mesh>
    </scene>
  `,
})
export class DemoComponent {}
```

### Mesh with Material

```html
<mesh [position]="[0, 1, 0]" [castShadow]="true">
  <boxGeometry [params]="[1, 1, 1]" />
  <meshStandardMaterial [params]="{ color: '#88c' }" />
</mesh>
```

### Texture Loading

```html
<meshStandardMaterial [map]="'assets/textures/wood.jpg'" />
```

### GLTF Model

```html
<gltf [gltfPath]="'assets/models/scene.glb'" [enableBVH]="true" />
```

### Post-Processing

```html
<scene [showFps]="true">
  <camera [position]="[0, 0, 6]" [lookAt]="[0, 0, 0]" />
  <!-- scene content -->

  <effect-composer>
    <unrealBloomPass [strength]="1.2" [radius]="0.4" [threshold]="0.85" />
    <glitchPass [goWild]="false" />
    <smaaPass />
    <outputPass />
  </effect-composer>
</scene>
```

> **Note:** `outputPass` should always be the **last** pass. Post-processing requires `preferredRenderer: 'webgl'`.

### Physics Scene (Rapier)

```html
<scene [showFps]="true">
  <camera [position]="[4, 3, 6]" [lookAt]="[0, 0, 0]" />
  <directionalLight [position]="[3, 5, 2]" />

  <physics [gravity]="[0, -9.81, 0]" [debug]="false">
    <!-- Ground (Fixed) -->
    <rigidBody [rigidBodyType]="1">
      <cuboidCollider [halfExtents]="[50, 0.5, 50]" />
      <mesh [position]="[0, -0.5, 0]">
        <boxGeometry [params]="[100, 1, 100]" />
        <meshStandardMaterial [params]="{ color: '#666' }" />
      </mesh>
    </rigidBody>

    <!-- Falling Ball (Dynamic) -->
    <rigidBody [rigidBodyType]="0" [position]="[0, 4, 0]">
      <ballCollider [radius]="0.5" />
      <mesh>
        <sphereGeometry [params]="{ radius: 0.5, widthSegments: 32, heightSegments: 16 }" />
        <meshNormalMaterial />
      </mesh>
    </rigidBody>
  </physics>
</scene>
```

### Physics Scene (Jolt)

```html
<scene [showFps]="true">
  <camera [position]="[4, 3, 6]" [lookAt]="[0, 0, 0]" />
  <directionalLight [position]="[3, 5, 2]" />

  <joltPhysics [gravity]="[0, -9.81, 0]" [debug]="false" [paused]="false">
    <!-- Ground (Static) -->
    <joltRigidBody [position]="[0, -0.5, 0]" [motionType]="0">
      <joltBoxShape [params]="[100, 1, 100]" />
      <mesh>
        <boxGeometry [params]="[100, 1, 100]" />
        <meshStandardMaterial [params]="{ color: '#666' }" />
      </mesh>
    </joltRigidBody>

    <!-- Falling Ball (Dynamic) -->
    <joltRigidBody [position]="[0, 4, 0]" [motionType]="2">
      <joltSphereShape [radius]="0.5" />
      <mesh>
        <sphereGeometry [params]="{ radius: 0.5, widthSegments: 32, heightSegments: 16 }" />
        <meshNormalMaterial />
      </mesh>
    </joltRigidBody>
  </joltPhysics>
</scene>
```


### Animation via Tick

```typescript
export class AnimatedSceneComponent implements OnInit {
  private readonly engineService = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly rotation = signal<[number, number, number]>([0, 0, 0]);

  ngOnInit(): void {
    this.engineService.elapsedTime$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const t = this.engineService.elapsedTime$.value;
      this.rotation.set([t * 0.3, t * 0.5, 0]);
    });
  }
}
```

### Orbit Controls

```html
<scene [showFps]="true">
  <orbitControls [cameraPosition]="[0, 5, 10]" [target]="[0, 0, 0]" [isActive]="true" />
  <!-- scene content -->
</scene>
```

### Engine Portal Layout (Viewport HUD and Controls)

For UI that floats over or is anchored to a `<scene>` viewport, use the current
Triangular Engine portal API. The scene provides `engine-ui` outlets; register
each independently positioned block with `portalTarget` so multiple controls
sharing a corner are stacked and ordered by the same layout system. Do not use
local absolute/fixed positioning for competing viewport controls or HUD.

```html
<scene [showFps]="true">
  <!-- 3D content -->
</scene>

<ng-template portalTarget="overlay" lane="topStart">
  <button (click)="openInventory()">Inventory</button>
</ng-template>

<ng-template portalTarget="overlay" lane="topEnd" [order]="10">
  <button (click)="openSettings()">Settings</button>
</ng-template>
```

- **Areas**: `toolbarTop`, `toolbarBottom`, `leftSidebar`, `rightSidebar`,
  `main`, `overlay`, `modal`, and `notification`.
- **Overlay lanes**: `topStart`, `topEnd`, `topCenter`, `center`, `bottomStart`,
  `bottomEnd`, and `bottomCenter`. Each lane flex-stacks its entries with a gap;
  use the same lane when items must share its space instead of creating
  overlapping local overlays.
- **Order**: entries in one area/lane are sorted by ascending numeric `order`
  (default `0`). The built-in FPS panel is `overlay/topEnd` order `0`; assign a
  higher order to app controls that should sit below it.
- **Other layouts**: toolbars and sidebars use the `content` lane. Use regular
  page layout for controls outside the scene viewport; reserve absolute
  positioning for decoration that cannot collide with portal content.

See `docs/core-concepts.md`, “Portal Layout (Dynamic UI Overlay System)”, for
the consumer API. Use `portalTarget`/`portalOutlet`; legacy `enginePortal` names
do not match the current selectors.

---

## 7. Troubleshooting

### `NullInjectorError: No provider for _EngineService`

**Cause:** Missing `EngineService.provide(...)` in the component hosting `<scene>`.

**Fix:** Add `providers: EngineService.provide({ ... })` to your `@Component`.

### Injection errors when using `npm link` (e.g. `_HighContrastModeDetector`)

**Cause:** Symlink resolution creates duplicate Angular instances.

**Fix:**

1. Set `"preserveSymlinks": true` in `angular.json` → build options
2. Add `"paths": { "triangular-engine": ["node_modules/triangular-engine"] }` to `tsconfig.json`

### Post-processing not working

**Cause:** Post-processing (`EffectComposer`) requires WebGL renderer.

**Fix:** Ensure `preferredRenderer: 'webgl'` in your engine options (this is the default).

### GLTF Draco decode failure

**Cause:** Draco decoder files not served.

**Fix:** Add the Draco asset glob to `angular.json` (see Setup section above).

---

## 8. Performance Tips

- Use `instancedRigidBody` or `InstancedMesh` for many similar objects
- Enable `enableBVH` on GLTF for faster raycasting on complex meshes
- Use `setFPSLimit()` to cap frame rate when full 60fps isn't needed
- Use `renderOnlyWhenThisIsTriggered` on `<scene>` for on-demand rendering (e.g., configurators)
- Prefer `meshBasicMaterial` for unlit objects — cheaper than `meshStandardMaterial`

---

## 9. Architecture Notes

- All engine components are **standalone** Angular components/directives
- The object graph uses Angular DI: children auto-attach to their parent `Object3DComponent`
- `EngineModule` is a convenience NgModule that re-exports all engine components
- `EngineService` is provided per-component (NOT singleton) — each `<scene>` gets its own engine instance
- Physics runs on the engine tick — `PhysicsService.update()` is called each frame
- Camera switching is handled via `EngineService.switchCamera()` or the `isActive` / `switchCameraTrigger` inputs on camera/orbit components

### Frame order

One animation frame runs, in order:

1. `EngineService.tick$`. Physics steps inside it: for each fixed step, `<joltPhysics>` emits `JoltPhysicsService.tick$` and calls `Step` once per substep, then emits its `postTick$`; after the last fixed step it copies every dynamic body's pose onto its `Object3D`.
2. `EngineService.postTick$`: late simulation work. Subscribers run in subscription order, so a host component's constructor subscription runs before its template children's.
3. The change-detection sync: with `EngineService.provide({ syncChangeDetection: 'perFrame' })` the engine runs `ApplicationRef.tick()` here, so template bindings and `effect()`s (Object3D `position`/`quaternion` inputs among them) apply in this frame.
4. `EngineService.lateUpdate$`: `orbitControls` follow and `directionalLight` `shadowFollow` read the followed object's world position here.
5. `EngineService.beforeRender$`, then the render, then `renderComplete$`.

**The rule for app code:** write scene state (signals that place or turn objects) in `tick$` or `postTick$`. Read other objects' positions to follow them in `lateUpdate$`. Read the settled camera in `beforeRender$` (or `renderComplete$` for DOM overlays). Never rely on subscription order between two subscribers of the same phase.

In dev mode with `'perFrame'`, the engine runs one more change-detection pass after each render and logs `[TriangularEngine] "<name>" <input> was written after this frame's change-detection sync` when it moves an Object3D component's `position`, `rotation`, `quaternion`, `scale` or `visible`. That warning means a scene signal was written in `lateUpdate$`, `beforeRender$` or `renderComplete$` and drawn a frame late: move the write into `tick$`/`postTick$`, or set the Object3D directly where the value is computed. Turn it off with `warnLateSceneWrites: false`.

Without `'perFrame'` (the default, `'manual'`), Angular change detection, and with it every template binding and `effect()`, runs after the frame is drawn. An `Object3D` placed through an input or effect is then one frame behind a Jolt body. That is usually invisible, but anything that moves both kinds in one step (a floating-origin rebase, high time warp) must run `ApplicationRef.tick()` in `postTick$` before the follows read positions, or push the position to `OrbitControlsComponent.updateFollowPosition()`. Large worlds with a floating origin or time warp should use `'perFrame'`.

---

## 10. Framework-free Sublibraries

Beyond the Angular component layer above, `triangular-engine` also ships pure, framework-free sublibraries (deterministic, no Angular/Three.js coupling in their core logic), each with its own `public-api.ts`:

| Sublibrary   | Import                        | Purpose                                                                                                                                              |
| ------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scatter`    | `triangular-engine/scatter`    | Deterministic ground-scatter placement (trees, grass, rocks, clutter): species/placement rules, distance fade, view-cone/horizon culling, static exclusion zones, dynamic removal overlay, streaming service — plus Three.js instancing and Jolt collider adapters |
| `terrain`    | `triangular-engine/terrain`    | Shape-agnostic terrain surface sampling (plane/sphere/cylinder domains)                                                                             |
| `procedural` | `triangular-engine/procedural` | Procedural mesh/skeleton generation (craft parts, ground-cover clumps, etc.)                                                                        |
| `spline`     | `triangular-engine/spline`     | Core curve math (early phase; no surface binding yet)                                                                                               |
| `trail`      | `triangular-engine/trail`      | Ground-mark decal geometry (scorch, tire tracks, footprints)                                                                                        |

### Planet surface material (`triangular-engine/planet-material`)

A TSL node material for the cell-planet surface. It needs `WebGPURenderer` (`preferredRenderer: 'webgpu'`). Stages, layer authoring, stock layers, the shader cache key and the TSL traps are in `planet-material/README.md`. The atmosphere on that surface is in `atmosphere/README.md`. The classic-WebGL cell-planet path stays in `worldgen/render/README.md`.

Each sublibrary's `public-api.ts` is the source of truth for its surface, and its TSDoc is what IDE hovers show.

---

## 11. Agent Conventions

- **Import from entry points only.** Take each feature from its secondary entry (see the guide table in the entry points section). Do not reach into another entry's internals.
- **One engine provider per scene.** Provide `EngineService` in the component that owns `<scene>`: `providers: EngineService.provide({ showFPS: true })`, and set `<scene [showFps]="true">`. Create exactly one `<scene>` per viewport. Switch cameras with `isActive` on a `<camera>` or `<orbitControls>`.
- **Selectors.** When generating templates, use the selectors in §3. `docs/api/selectors.md` lists the deterministic set.
- **Frame and input.** Write scene state in `tick$` or `postTick$` (§9). For gameplay input, bind actions with `EngineInputService.bind(action, ...keys)` and read `actions$`. The raw streams on `EngineService` (`keydown$`, `mousemove$`, …) are for low-level integrations.
- **Physics.** Drive bodies by id with `PhysicsService.getRigidBodyById(id)`. To drag a dynamic body, set it to `KinematicPositionBased` while dragging and restore it afterwards. For many similar objects, use `instancedRigidBody` (Rapier) or `instancedMesh`.
- **Assets.** Prefer `LoaderService.loadAndCacheGltf` and `loadAndCacheTexture`. Draco decoders are served from `/draco/` (§1).
- **Profiling.** `docs/entry-points.md` (Profiling) covers `engine-stats`, `telemetry.register` and the **Copy for Agent** report.
- **Characters.** Drive facial performances through `FacialAnimationController` from `triangular-engine/characters`; see `characters/README.md`.
- **Browser tests.** For a game's repeatable tests, follow the `triangular-engine-testing` skill and `testing/README.md`.
- **Looking at a running scene.** If the page calls `injectEngineAgentTools()` from `triangular-engine/agent-tools`, read the scene through its tools before guessing from screenshots: `scene_inspect`, `engine_telemetry`, `camera_get`, `scene_screenshot` (over WebMCP, or in dev mode `await window.__triangularAgentTools.call('scene_inspect')`). See `agent-tools/README.md`.
