# Services

## EngineService

Core rendering/control service.

The default renderer remains classic WebGL. When `preferredRenderer: 'webgpu'` is
requested, the engine creates Three.js `WebGPURenderer`, which chooses native WebGPU
or its WebGL2 backend; it does not silently switch to classic WebGL. An asynchronous
initialization failure emits `error$` with phase `renderer-init` and does not start
the render loop. Consumers should surface that error to the user.

Key properties:

- `scene`, `renderer`, optional `composer`/`renderPass`
- `camera$`, `switchCamera(camera)`
- `tick$`, `elapsedTime$`, `speedFactor$`
- `requestSingleRender()`, `startAnimationLoop()`, `stopLoop()`
- `beginStepping()`, `stepFrame(deltaMs)`, `endStepping()` — caller-driven frames for offline export, see [offline export](offline-export.md)
- `setFPSLimit(fps)`
- Input streams: `keydown$`, `mousemove$`, `mouseup$`, `mousewheel$`, `contextmenu$`

Provide per component where you host `<scene>`:

```ts
providers: [EngineService, provideEngineOptions({ showFPS: true })];
```

## PhysicsService

- Creates and steps Rapier `World`
- `beforeStep$`, `stepped$`
- `setSimulatePhysics(paused)`, `setDebugState(debug)`
- `meshToBodyMap`, `getRigidBodyById(id)`
- Debug mesh management

## LoaderService

- `loadAndCacheGltf(path, cachePath?, force?)`
- `loadAndCacheTexture(path)`
- Sets Draco path `/draco/` and uses GLTF DRACO loader
- Adds `userData.objectMap` using `buildGraph` for node lookup

## EngineSettingsService

- `settingsForm` with `debug`/`autoSave` etc.
- Methods: `setDebugMode(debug)`

## ScreenshotService

High-quality screenshot capture and progressive anti-aliased rendering.

Key features:
- Instant frame snapshots: `capture(options)`
- Direct file download: `captureAndDownload(options)` / `download(blob, fileName)`
- System clipboard copy: `copyToClipboard(blob)`
- Progressive sub-pixel accumulation (SSAA) across $N$ frames with `samples: 16`
- Offscreen resolution scaling: `multiplier: 2` or `resolution: { width, height }`
- Automatic CSS2D / CSS3D DOM overlay marker hiding (`hideOverlays: true`)
- Custom preparation and quality elevation hooks (`prepare: () => ...`)
- Optional Web Worker image compression via the `triangular-engine/image-compression` adapter (`compress: { maxSizeMB: 2, quality: 0.85 }`). Core screenshot capture does not require `browser-image-compression`; when compression is requested without an adapter, it returns the uncompressed capture with a warning.

To enable the built-in adapter, install `browser-image-compression` and provide it in the application injector:

```ts
import { provideBrowserImageCompression } from 'triangular-engine/image-compression';

providers: [provideBrowserImageCompression()]
```

## Quick reference


Provide per component where you host `<scene>`:

```ts
providers: EngineService.provide({ showFPS: true });
```

- EngineService: `scene`, `renderer`, `tick$`, `elapsedTime$`, `setFPSLimit`, input streams (`keydown$`, `mousemove$`, `mousewheel$`, etc.), `camera$`, `switchCamera(camera)`, `requestSingleRender()`
- PhysicsService: creates and steps Rapier `World`, `beforeStep$`, `stepped$`, `setSimulatePhysics()`, `setDebugState()`
- AudioService: audio channel buses (`master`, `music`, `sfx`, `ambient`, `voice`, `ui`), active listener management, autoplay policy unlocking, `playOneShot(src, options)`, `playPositionalOneShot(src, pos, options)`
- LoaderService: `loadAndCacheGltf(path, cachePath?, force?)`, `loadAndCacheTexture(path)`, `loadAndCacheAudio(path)`; sets Draco path to `/draco/`; builds `userData.objectMap` for GLTF lookup
- EngineSettingsService: reactive settings (e.g., debug, auto-save)
