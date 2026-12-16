import { DestroyRef, effect, signal, untracked, type Signal } from '@angular/core';
import { Group, type Camera, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { EngineService } from 'triangular-engine';
import { LodTerrainBody, type LodTerrainSettings, type LodView, type MorphUniformsLike, type Vec3 } from 'triangular-engine/lod-surface/core';

/**
 * What the terrain components read each time an input changes: the body's settings plus its debug and lighting switches.
 * `morph`, when given (a sphere), is the shared morph uniform set the body reads every frame: the globe-to-map morph, with the
 * stretch metric that selects in the bent frame (Plan 059 G6e).
 */
export interface LodTerrainInputs {
  readonly settings: LodTerrainSettings;
  readonly sunDirection: Vec3 | readonly [number, number, number];
  readonly view: LodView;
  readonly lighting: boolean;
  readonly bounds: boolean;
  readonly wireframe: boolean;
  readonly morph?: MorphUniformsLike;
  readonly center?: Vec3 | readonly [number, number, number];
}

/** Same keys and `===` values, one level deep (so a rebuilt `domain` object with the same fields counts as equal). */
function shallowEqual(a: object, b: object): boolean {
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && left[key] === right[key]);
}

/**
 * True when two settings objects describe the same terrain. A component rebuilds its settings object whenever any input it reads
 * changes, including the sun direction and position that move every frame on an orbiting body; `configure` would then remake
 * the selector and throw away the whole tree each time.
 */
function sameSettings(a: LodTerrainSettings, b: LodTerrainSettings): boolean {
  return shallowEqual({ ...a, domain: undefined }, { ...b, domain: undefined }) && shallowEqual(a.domain, b.domain);
}

/** The terrain is shown after this long even if `compileAsync` has not answered; its first frame then pays the compile. */
const COMPILE_GUARD_MS = 60_000;

/** The part of `WebGPURenderer` used to warm a pipeline. */
interface CompilingRenderer {
  compileAsync?(object: Object3D, camera: Camera, targetScene: Scene): Promise<void>;
}

/** Per renderer, the compile in flight (and those queued behind it), see {@link serialCompile}. */
const compileTails = new WeakMap<object, Promise<void>>();

/**
 * Runs `run` (which must not reject) once the renderer's earlier compiles have finished; at once when it has none.
 * `WebGPURenderer.compileAsync` keeps its precompile state in a single slot, so two compiles that overlap (two terrains
 * rebuilt in the same frame, or one rebuilt while another still compiles) make the second `_finishPreCompile` throw and leave
 * the renderer's call depth raised: every later render is then treated as nested and nothing reaches the canvas. The
 * failure is only reported on `engine.error$`, so the scene just stops with no console error.
 */
function serialCompile(renderer: object, run: () => Promise<void>): void {
  const tail = compileTails.get(renderer);
  const next = tail ? tail.then(run) : run();
  compileTails.set(renderer, next);
  void next.then(() => {
    if (compileTails.get(renderer) === next) compileTails.delete(renderer);
  });
}

/** A batch borrows references for traversal only. The meshes stay under their real,
 * hidden terrain groups, with their transforms and render cache identities intact. */
interface WarmRequest {
  readonly engine: EngineService;
  readonly mesh: Object3D;
  current(): boolean;
  finish(failure?: { readonly error: unknown }): void;
}

const batches = new WeakMap<CompilingRenderer, WarmRequest[]>();

/**
 * Three has just one precompile state per renderer. Let it compile independent pipelines
 * in parallel INSIDE one call, never race two compileAsync calls. Collect requests from
 * the same beforeRender turn. Later batches wait until the renderer is free.
 */
function enqueueCompile(renderer: CompilingRenderer, request: WarmRequest): void {
  const pending = batches.get(renderer);
  if (pending) {
    pending.push(request);
    return;
  }
  const batch = [request];
  batches.set(renderer, batch);
  queueMicrotask(() => {
    batches.delete(renderer);
    serialCompile(renderer, async () => {
      for (const engine of new Set(batch.map(item => item.engine))) {
        const live = batch.filter(item => item.engine === engine && item.current());
        if (!live.length) continue;
        let root = live[0].mesh;
        if (live.length > 1) {
          root = new Group();
          root.matrixWorldAutoUpdate = false;
          // Group.add would reparent the meshes. This read-only view is never rendered.
          root.children.push(...live.map(item => item.mesh));
        }
        try {
          await renderer.compileAsync!(root, engine.camera, engine.scene);
          for (const item of live) item.finish();
        } catch (error) {
          for (const item of live) item.finish({ error });
        }
      }
    });
  });
}

/**
 * Shared wiring of `<planetTerrain>` and `<flatTerrain>`; call it from a field initializer or constructor (it uses
 * `effect`). The body is made on the first run of the effect, when the required inputs are set, and added to the engine
 * scene. `read` may return `undefined` while the inputs are not enough to build the terrain (`<planetTerrain>` with no radius
 * from itself or a `<planet>`): nothing is built or changed then, and the effect runs again when what `read` used changes. Every frame, in `beforeRender$` (after camera controls have settled in `lateUpdate$`), it selects from the
 * active camera. On a renderer that is not `WebGPURenderer` the terrain stays hidden and does nothing.
 *
 * Each surface mesh (the first, and every one {@link LodTerrainBody.configure} makes after a setting changes its shader)
 * is first compiled with `renderer.compileAsync`, and the terrain stays hidden, still selecting, until that finishes. A new
 * material then costs a few hidden frames instead of one long first frame. A compile that fails or takes over a minute is
 * reported on `engine.error$` (phase `compile`) and the terrain is shown anyway.
 */
export function attachLodTerrain(engine: EngineService, destroyRef: DestroyRef, read: () => LodTerrainInputs | undefined): Signal<LodTerrainBody | undefined> {
  const terrain = signal<LodTerrainBody | undefined>(undefined);
  let body: LodTerrainBody | undefined;
  /** The surface mesh whose pipeline is built (or could not be: it is shown regardless). */
  let warmed: Object3D | undefined;
  /** The surface mesh whose `compileAsync` is pending; a rebuild replaces it, and the older answer is then ignored. */
  let warming: Object3D | undefined;
  let guard: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;

  effect(() => {
    const inputs = read();
    if (!inputs) return;
    untracked(() => {
      if (body) {
        if (!sameSettings(body.settings, inputs.settings)) body.configure(inputs.settings);
      } else {
        body = new LodTerrainBody(inputs.settings);
        body.object.visible = false;
        engine.scene.add(body.object);
        terrain.set(body);
      }
      body.setView(inputs.view);
      body.setLighting(inputs.lighting);
      body.setBounds(inputs.bounds);
      body.setWireframe(inputs.wireframe);
      body.setSun([inputs.sunDirection[0], inputs.sunDirection[1], inputs.sunDirection[2]]);
      if (inputs.center) body.setCenter(inputs.center);
      if (inputs.morph) {
        body.setMorph(inputs.morph);
        body.setMorphMetric(true);
      }
    });
  });

  const report = (error: unknown): void => {
    if (engine.error$) engine.error$.next({ phase: 'compile', error });
    else console.warn('[triangular-engine] LOD terrain pipeline compile failed:', error);
  };

  /**
   * Starts compiling `mesh`'s pipeline. The mesh itself is passed, not the body's group: the group is hidden and
   * `compileAsync` skips a hidden root, while the mesh stays visible inside it. It has no frustum culling, so it is
   * collected even before its first selection has set an instance count.
   */
  const warm = (renderer: CompilingRenderer, mesh: Object3D): void => {
    if (typeof renderer.compileAsync !== 'function') {
      warmed = mesh;
      return;
    }
    warming = mesh;
    clearTimeout(guard);
    const finish = (failure?: { readonly error: unknown }): void => {
      if (destroyed || warming !== mesh) return;
      clearTimeout(guard);
      warming = undefined;
      warmed = mesh;
      if (failure) report(failure.error);
    };
    guard = setTimeout(() => finish({ error: new Error(`Pipeline compilation did not finish in ${COMPILE_GUARD_MS / 1000} s`) }), COMPILE_GUARD_MS);
    // At morph zero the pole fan is hidden and detached. Compile its pipeline
    // in the same batch so the first bend doesn't block on a new shader.
    const fan = body?.surface.poleFanMesh;
    let root = mesh;
    if (fan) {
      const preview = fan.clone(false);
      preview.visible = true;
      root = new Group();
      root.matrixWorldAutoUpdate = false;
      root.children.push(mesh, preview);
    }
    enqueueCompile(renderer, { engine, mesh: root, current: () => !destroyed && warming === mesh, finish });
  };

  const frame = engine.beforeRender$.subscribe(() => {
    if (!body) return;
    const renderer = engine.renderer as unknown as WebGPURenderer | null | undefined;
    const webgpu = renderer?.isWebGPURenderer === true;
    const mesh = body.surface.mesh;
    if (webgpu && warmed !== mesh && warming !== mesh) warm(renderer as unknown as CompilingRenderer, mesh);
    body.object.visible = webgpu && warmed === mesh;
    const camera = engine.camera as PerspectiveCamera;
    if (!webgpu || !camera.isPerspectiveCamera) return;
    body.update(camera, renderer?.domElement?.height || 1080);
  });

  destroyRef.onDestroy(() => {
    destroyed = true;
    clearTimeout(guard);
    frame.unsubscribe();
    body?.dispose();
    body = undefined;
    terrain.set(undefined);
  });
  return terrain.asReadonly();
}
