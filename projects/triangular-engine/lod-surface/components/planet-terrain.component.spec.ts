import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { PerspectiveCamera, Scene } from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { EngineService } from 'triangular-engine';
import {
  LodTerrainBody, StretchMetric, TERRAIN_DEFAULTS, createGroundSample, createHeightSource, projectionBasis, runBake, type BakeClient,
} from 'triangular-engine/lod-surface/core';
import { buildCellPlanetWorld } from 'triangular-engine/worldgen';
import { TerrainPlanetMaterial } from '../terrain-planet-material';
import { PlanetTerrainComponent } from './planet-terrain.component';
import { PlanetComponent, type PlanetWorld } from './planet.component';

/* eslint-disable @typescript-eslint/no-explicit-any */

describe('PlanetTerrainComponent', () => {
  let scene: Scene;
  let camera: PerspectiveCamera;
  let beforeRender$: Subject<void>;
  let engine: { scene: Scene; camera: PerspectiveCamera; renderer: any; beforeRender$: Subject<void> };
  const webGpu = { isWebGPURenderer: true, domElement: { height: 720 } };

  beforeEach(() => {
    scene = new Scene();
    camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1e9);
    camera.position.set(0, 0, 10_050);
    beforeRender$ = new Subject<void>();
    engine = { scene, camera, renderer: webGpu, beforeRender$ };
    TestBed.configureTestingModule({
      imports: [PlanetTerrainComponent],
      providers: [{ provide: EngineService, useValue: engine }],
    });
  });

  function create(radius = 10_000) {
    const fixture = TestBed.createComponent(PlanetTerrainComponent);
    fixture.componentRef.setInput('radius', radius);
    fixture.detectChanges();
    return fixture;
  }

  it('adds the terrain to the scene with the documented defaults, and removes it on destroy', () => {
    const fixture = create();
    const terrain = fixture.componentInstance.terrain()!;
    expect(terrain).toBeDefined();
    expect(scene.children).toContain(terrain.object);
    const { settings } = terrain.selector;
    expect(settings.domain).toEqual({ kind: 'sphere', sizeM: 10_000, warp: 'equal-angle' });
    expect(settings.leafCap).toBe(4096);
    expect(settings.leafCap).toBe(TERRAIN_DEFAULTS.leafCap);
    expect(settings.cellPixels).toBe(4);
    expect(settings.patchCells).toBe(16);
    expect(settings.hysteresis).toBe(0.15);
    expect(settings.cull).toBeTrue();
    expect(settings.mode).toBe('distance');
    // Flat heights plus the default detail noise: the selector's bound is the noise's, not zero and not the bumps'.
    expect(settings.heightBoundM).toBeGreaterThan(0);
    expect(terrain.settings.detailNoise).toBe(0.04);

    fixture.destroy();
    expect(scene.children).not.toContain(terrain.object);
    expect(() => beforeRender$.next()).not.toThrow();
  });

  it('passes its inputs to the selector and rebuilds the mesh only when the shader changes', () => {
    const fixture = create();
    const terrain = fixture.componentInstance.terrain()!;
    const firstMesh = terrain.surface.mesh;
    const bumps = createHeightSource('bumps', 'sphere');

    fixture.componentRef.setInput('leafCap', 512);
    fixture.componentRef.setInput('cellPixels', 8);
    fixture.componentRef.setInput('hysteresis', 0);
    fixture.componentRef.setInput('cull', false);
    fixture.componentRef.setInput('heights', bumps);
    fixture.componentRef.setInput('detailNoise', 0);
    fixture.detectChanges();
    const settings = terrain.selector.settings;
    expect(settings.leafCap).toBe(512);
    expect(settings.cellPixels).toBe(8);
    expect(settings.hysteresis).toBe(0);
    expect(settings.cull).toBeFalse();
    expect(settings.heightBoundM).toBe(bumps.boundM);

    // A different source, leaf cap and noise switch change the shader or its capacity, so the mesh was remade.
    expect(terrain.surface.mesh).not.toBe(firstMesh);
    expect(terrain.object.children).toEqual([terrain.surface.mesh]);

    const secondMesh = terrain.surface.mesh;
    fixture.componentRef.setInput('cellPixels', 6);
    fixture.componentRef.setInput('hysteresis', 0.3);
    fixture.detectChanges();
    expect(terrain.selector.settings.cellPixels).toBe(6);
    expect(terrain.selector.settings.hysteresis).toBe(0.3);
    expect(terrain.surface.mesh).toBe(secondMesh);

    fixture.componentRef.setInput('patchCells', 32);
    fixture.componentRef.setInput('radius', 600_000);
    fixture.componentRef.setInput('warp', 'none');
    fixture.detectChanges();
    expect(terrain.selector.settings.patchCells).toBe(32);
    expect(terrain.selector.settings.domain).toEqual({ kind: 'sphere', sizeM: 600_000, warp: 'none' });
    expect(terrain.surface.mesh).not.toBe(secondMesh);
    fixture.destroy();
  });

  it('keeps its selector, and so its tree, when only the sun or the position changes', () => {
    const fixture = create();
    fixture.detectChanges();
    const terrain = fixture.componentInstance.terrain()!;
    beforeRender$.next();
    const selector = terrain.selector;
    const mesh = terrain.surface.mesh;

    // A planet in orbit changes these every frame; none of them is a setting of the terrain.
    fixture.componentRef.setInput('sunDirection', [1, 0, 0]);
    fixture.componentRef.setInput('position', [5, 6, 7]);
    fixture.detectChanges();
    expect(terrain.selector).toBe(selector);
    expect(terrain.surface.mesh).toBe(mesh);

    // A real setting still remakes it.
    fixture.componentRef.setInput('leafCap', 300);
    fixture.detectChanges();
    expect(terrain.selector).not.toBe(selector);
    expect(terrain.selector.settings.leafCap).toBe(300);
    fixture.destroy();
  });

  it('selects from the active camera each frame and keeps the object at the camera', () => {
    const fixture = create();
    fixture.componentRef.setInput('leafCap', 256);
    fixture.detectChanges();
    const terrain = fixture.componentInstance.terrain()!;
    expect(terrain.object.visible).toBeFalse();

    beforeRender$.next();
    expect(terrain.object.visible).toBeTrue();
    expect(terrain.stats.leaves).toBeGreaterThan(6);
    expect(terrain.stats.drawn).toBeGreaterThan(0);
    expect(terrain.stats.drawn).toBeLessThanOrEqual(terrain.stats.leaves);
    expect(terrain.triangles).toBe(terrain.stats.drawn * 2 * 16 * 16);
    expect(terrain.object.position.toArray()).toEqual([0, 0, 10_050]);

    // The camera moved away from the planet: the tree is re-selected and the object follows.
    const before = terrain.stats.leaves;
    camera.position.set(0, 0, 40_000);
    beforeRender$.next();
    expect(terrain.object.position.z).toBe(40_000);
    expect(terrain.stats.leaves).not.toBe(before);
    fixture.destroy();
  });

  it('stays hidden and does nothing on a renderer that is not WebGPURenderer', () => {
    engine.renderer = { isWebGLRenderer: true };
    const fixture = create();
    const terrain = fixture.componentInstance.terrain()!;
    beforeRender$.next();
    expect(terrain.object.visible).toBeFalse();
    expect(terrain.stats.leaves).toBe(0);
    fixture.destroy();
  });

  it('uses a supplied material and leaves its disposal to the caller', async () => {
    const { MeshBasicNodeMaterial } = await import('three/webgpu');
    const material = new MeshBasicNodeMaterial();
    const dispose = spyOn(material, 'dispose').and.callThrough();
    const fixture = create();
    fixture.componentRef.setInput('material', material);
    fixture.detectChanges();
    const terrain = fixture.componentInstance.terrain()!;
    expect(terrain.surface.material).toBe(material);
    expect(material.positionNode).toBeTruthy();
    fixture.destroy();
    expect(dispose).not.toHaveBeenCalled();
  });
  it('draws with the planet material from the `material` input alone, with the cell colours and the sun input', () => {
    const material = new TerrainPlanetMaterial({ cellPlanet: buildCellPlanetWorld({ cellCount: 80, seed: 2 }), cellLookup: { atlasWidth: 64 } });
    const fixture = create();
    fixture.componentRef.setInput('material', material);
    fixture.componentRef.setInput('sunDirection', [0, 0, 2]);
    fixture.detectChanges();
    const terrain = fixture.componentInstance.terrain()!;
    expect(terrain.surface.material).toBe(material);
    // The mesh bound its nodes without any wiring by the caller: the stage-1 override is in force.
    expect(material.stageOverride?.id).toBe('lodTerrain');
    expect(material.stackKey).toContain('cellLookup');
    expect(material.dayNight.uSunDirection.value.z).toBeCloseTo(1, 6);
    expect(fixture.componentInstance.surface()).toBe(material);
    fixture.destroy();
    material.dispose();
  });

  describe('pipeline warm-up', () => {
    interface Pending { readonly mesh: unknown; readonly meshVisible: boolean; resolve(): void; reject(error: unknown): void }
    let pending: Pending[];
    let compileAsync: jasmine.Spy;
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve));

    beforeEach(() => {
      pending = [];
      compileAsync = jasmine.createSpy('compileAsync').and.callFake((mesh: { visible: boolean }) => new Promise<void>((resolve, reject) => {
        pending.push({ mesh, meshVisible: mesh.visible, resolve, reject });
      }));
      engine.renderer = { ...webGpu, compileAsync };
    });

    it('keeps the terrain hidden, still selecting, until compileAsync resolves, then shows it', async () => {
      const fixture = create();
      const terrain = fixture.componentInstance.terrain()!;
      beforeRender$.next();
      await flush();
      expect(compileAsync).toHaveBeenCalledTimes(1);
      const [batch, view, target] = compileAsync.calls.mostRecent().args;
      expect(view).toBe(camera);
      expect(target).toBe(scene);
      const [ground, fan] = batch.children;
      expect(ground).toBe(terrain.surface.mesh);
      expect(fan.material).toBe(terrain.surface.poleFanMesh!.material);
      expect(fan.visible).toBeTrue();
      expect(terrain.surface.poleFanMesh!.visible).toBeFalse();
      expect(terrain.object.children).toEqual([terrain.surface.mesh]);
      // The mesh is compiled, not its group: the group is hidden, which compileAsync would skip.
      expect(pending[0].meshVisible).toBeTrue();
      expect(terrain.object.visible).toBeFalse();
      expect(terrain.stats.drawn).toBeGreaterThan(0);

      beforeRender$.next();
      expect(compileAsync).toHaveBeenCalledTimes(1);
      expect(terrain.object.visible).toBeFalse();

      pending[0].resolve();
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeTrue();
      fixture.destroy();
    });

    it('re-hides and re-warms when a setting rebuilds the mesh, but not when it only updates it', async () => {
      const fixture = create();
      const terrain = fixture.componentInstance.terrain()!;
      beforeRender$.next();
      await flush();
      pending[0].resolve();
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeTrue();

      fixture.componentRef.setInput('cellPixels', 6);
      fixture.detectChanges();
      beforeRender$.next();
      expect(compileAsync).toHaveBeenCalledTimes(1);
      expect(terrain.object.visible).toBeTrue();

      const firstMesh = terrain.surface.mesh;
      fixture.componentRef.setInput('leafCap', 512);
      fixture.detectChanges();
      expect(terrain.surface.mesh).not.toBe(firstMesh);
      beforeRender$.next();
      expect(terrain.object.visible).toBeFalse();
      await flush();
      expect(compileAsync).toHaveBeenCalledTimes(2);
      expect(compileAsync.calls.mostRecent().args[0].children[0]).toBe(terrain.surface.mesh);

      pending[1].resolve();
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeTrue();
      fixture.destroy();
    });

    it('ignores the answer for a mesh that a rebuild has already replaced', async () => {
      const fixture = create();
      const terrain = fixture.componentInstance.terrain()!;
      beforeRender$.next();
      await flush();
      fixture.componentRef.setInput('leafCap', 512);
      fixture.detectChanges();
      beforeRender$.next();
      // The replacement waits for the first compile: the renderer cannot compile two things at once.
      expect(compileAsync).toHaveBeenCalledTimes(1);

      pending[0].resolve();
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeFalse();
      expect(compileAsync).toHaveBeenCalledTimes(2);

      pending[1].resolve();
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeTrue();
      fixture.destroy();
    });

    it('shows the terrain anyway when the compile fails, and reports it on error$', async () => {
      const errors: { phase: string; error: unknown }[] = [];
      const error$ = new Subject<{ phase: string; error: unknown }>();
      error$.subscribe((event) => errors.push(event));
      (engine as any).error$ = error$;
      const fixture = create();
      const terrain = fixture.componentInstance.terrain()!;
      beforeRender$.next();
      await flush();
      const failure = new Error('pipeline failed');
      pending[0].reject(failure);
      await flush();
      beforeRender$.next();
      expect(terrain.object.visible).toBeTrue();
      expect(errors).toEqual([{ phase: 'compile', error: failure }]);
      fixture.destroy();
    });

    it('does nothing when the answer arrives after the component is destroyed', async () => {
      const errors: unknown[] = [];
      const error$ = new Subject<{ phase: string; error: unknown }>();
      error$.subscribe((event) => errors.push(event));
      (engine as any).error$ = error$;
      const fixture = create();
      beforeRender$.next();
      await flush();
      fixture.destroy();
      pending[0].reject(new Error('too late'));
      await flush();
      expect(() => beforeRender$.next()).not.toThrow();
      expect(errors).toEqual([]);
      expect(compileAsync).toHaveBeenCalledTimes(1);
    });

    it('compiles same-frame surfaces together without moving them out of the scene', async () => {
      const fixtures = [create(), create()];
      const bodies = fixtures.map(f => f.componentInstance.terrain()!);
      const meshes = bodies.map(b => b.surface.mesh);
      const parents = meshes.map(m => m.parent);
      beforeRender$.next();
      await flush();
      expect(compileAsync).toHaveBeenCalledTimes(1);
      const [root, view, target] = compileAsync.calls.first().args;
      expect(root.visible).toBeTrue();
      expect(root.children.length).toBe(meshes.length);
      meshes.forEach((mesh,i) => expect(root.children[i].children[0]).toBe(mesh));
      expect(view).toBe(camera);
      expect(target).toBe(scene);
      meshes.forEach((mesh, i) => expect(mesh.parent).toBe(parents[i]));
      expect(bodies.every(b => !b.object.visible)).toBeTrue();
      pending[0].resolve();
      await flush();
      beforeRender$.next();
      expect(bodies.every(b => b.object.visible)).toBeTrue();
      fixtures.forEach(f => f.destroy());
    });

    it('drops a destroyed mesh before starting a batch', async () => {
      const land = create();
      const sea = create();
      beforeRender$.next();
      sea.destroy();
      await flush();
      expect(compileAsync).toHaveBeenCalledTimes(1);
      const [batch, view, target] = compileAsync.calls.first().args;
      expect(batch.children[0]).toBe(land.componentInstance.terrain()!.surface.mesh);
      expect(batch.children.length).toBe(2);
      expect(view).toBe(camera);
      expect(target).toBe(scene);
      pending[0].resolve();
      await flush();
      land.destroy();
    });

    it('does not warm and stays hidden on a renderer that is not WebGPURenderer', () => {
      engine.renderer = { isWebGLRenderer: true, compileAsync };
      const fixture = create();
      const terrain = fixture.componentInstance.terrain()!;
      beforeRender$.next();
      expect(compileAsync).not.toHaveBeenCalled();
      expect(terrain.object.visible).toBeFalse();
      fixture.destroy();
    });
  });

  it('answers groundAt with a sample once the terrain exists', () => {
    const fixture = TestBed.createComponent(PlanetTerrainComponent);
    expect(fixture.componentInstance.groundAt([0, 0, 10_005])).toBeUndefined();
    fixture.componentRef.setInput('radius', 10_000);
    fixture.componentRef.setInput('heights', createHeightSource('bumps', 'sphere'));
    fixture.detectChanges();
    const out = createGroundSample();
    const sample = fixture.componentInstance.groundAt([0, 0, 10_005], out)!;
    expect(sample).toBe(out);
    expect(sample.up).toEqual([0, 0, 1]);
    expect(sample.altitudeM).toBeCloseTo(5 - sample.heightM, 9);
    expect(sample.normal.every(Number.isFinite)).toBeTrue();
    fixture.destroy();
  });

  it('takes morph, projection and projection centre as its own without a planet, and selects in the bent frame above 0', () => {
    const fixture = TestBed.createComponent(PlanetTerrainComponent);
    fixture.componentRef.setInput('radius', 10_000);
    fixture.componentRef.setInput('morph', 0.5);
    fixture.componentRef.setInput('projection', 'equirectangular');
    fixture.componentRef.setInput('projectionCentre', { lonDeg: 30, latDeg: 10 });
    fixture.detectChanges();
    const terrain = fixture.componentInstance.terrain()!;
    beforeRender$.next();
    expect(terrain.settings.morph).toBeTrue();
    expect(terrain.settings.poleFan).toBeTrue();
    expect(terrain.surface.morphState.morph).toBe(0.5);
    const map = terrain.surface.morphState.map!;
    expect(map.projection).toBe('equirectangular');
    const basis = projectionBasis(30, 10);
    for (let k = 0; k < 3; k++) expect(map.basis.forward[k]).toBeCloseTo(basis.forward[k], 9);
    expect(terrain.selector.hook).toBeInstanceOf(StretchMetric);
    expect(terrain.object.children).toContain(terrain.surface.poleFanMesh!);

    // Clamped like `<planet>`'s morph, and the uniform set follows.
    fixture.componentRef.setInput('morph', 2);
    fixture.detectChanges();
    beforeRender$.next();
    expect(terrain.surface.morphState.morph).toBe(1);
    fixture.destroy();
  });

  it('at its default morph 0 has no stretch hook and no pole fan in the scene', () => {
    const fixture = create();
    const terrain = fixture.componentInstance.terrain()!;
    beforeRender$.next();
    expect(terrain.surface.morphState.morph).toBe(0);
    expect(terrain.selector.hook).toBeUndefined();
    expect(terrain.object.children).toEqual([terrain.surface.mesh]);
    fixture.destroy();
  });
});

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  imports: [PlanetComponent, PlanetTerrainComponent],
  template: `<planet [radius]="radius()" [sunDirection]="sun()" [morph]="morph()" [world]="world()" [bake]="bake">
    <planetTerrain [radius]="ownRadius()" [sunDirection]="ownSun()" [heights]="ownHeights()" [material]="ownMaterial()" />
  </planet>`,
})
class PlanetHostComponent {
  readonly radius = signal<number>(10_000);
  readonly sun = signal<readonly [number, number, number]>([0, 0, 2]);
  readonly morph = signal(0);
  readonly world = signal<PlanetWorld | undefined>(undefined);
  readonly ownRadius = signal<number | undefined>(undefined);
  readonly ownSun = signal<readonly [number, number, number] | undefined>(undefined);
  readonly ownHeights = signal<ReturnType<typeof createHeightSource> | undefined>(undefined);
  readonly ownMaterial = signal<NodeMaterial | undefined>(undefined);
  readonly bake: BakeClient = (source, layout, planet) => Promise.resolve({ ...runBake(source, layout, planet), roundTripMs: 0 });
}

/** `<planetTerrain>` inside `<planet>`. */
describe('PlanetTerrainComponent inside <planet>', () => {
  const world: PlanetWorld = { seed: 3, cellCount: 60, heightScaleM: 200, bakeK: 4 };
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve));
  let error$: Subject<{ phase: string; error: unknown }>;
  let errors: { phase: string; error: unknown }[];
  let camera: PerspectiveCamera;
  let beforeRender$: Subject<void>;

  beforeEach(() => {
    error$ = new Subject();
    errors = [];
    error$.subscribe((event) => errors.push(event));
    camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1e9);
    camera.position.set(0, 0, 10_050);
    beforeRender$ = new Subject<void>();
    const engine = {
      scene: new Scene(),
      camera,
      renderer: { isWebGPURenderer: true, domElement: { height: 720 } },
      beforeRender$,
      error$,
    };
    TestBed.configureTestingModule({
      imports: [PlanetHostComponent],
      providers: [{ provide: EngineService, useValue: engine }],
    });
  });

  function create() {
    const fixture = TestBed.createComponent(PlanetHostComponent);
    fixture.detectChanges();
    const component = fixture.debugElement.query(By.directive(PlanetTerrainComponent)).componentInstance as PlanetTerrainComponent;
    return { fixture, host: fixture.componentInstance, component };
  }

  it('takes the radius from the planet, and an own radius wins', () => {
    const { fixture, host, component } = create();
    expect(component.terrain()!.settings.domain).toEqual({ kind: 'sphere', sizeM: 10_000, warp: 'equal-angle' });

    host.radius.set(12_000);
    fixture.detectChanges();
    expect(component.terrain()!.settings.domain.sizeM).toBe(12_000);

    host.ownRadius.set(5_000);
    fixture.detectChanges();
    expect(component.terrain()!.settings.domain.sizeM).toBe(5_000);
    host.radius.set(14_000);
    fixture.detectChanges();
    expect(component.terrain()!.settings.domain.sizeM).toBe(5_000);
    expect(errors).toEqual([]);
    fixture.destroy();
  });

  it('takes the sun from the planet (normalised), and an own sun wins', () => {
    const { fixture, host, component } = create();
    const sun = () => (component.terrain() as unknown as { sun: number[] }).sun;
    expect(sun()).toEqual([0, 0, 1]);
    host.sun.set([0, 3, 0]);
    fixture.detectChanges();
    expect(sun()).toEqual([0, 1, 0]);
    host.ownSun.set([1, 0, 0]);
    fixture.detectChanges();
    expect(sun()).toEqual([1, 0, 0]);
    host.ownSun.set(undefined);
    fixture.detectChanges();
    expect(sun()).toEqual([0, 1, 0]);
    fixture.destroy();
  });

  it('keeps its own heights over the planet baked ones', async () => {
    const { fixture, host, component } = create();
    host.world.set(world);
    fixture.detectChanges();
    for (let i = 0; i < 100 && component.terrain()!.settings.heights.id !== 'cell-planet'; i += 1) {
      await flush();
      fixture.detectChanges();
    }
    expect(component.terrain()!.settings.heights.id).toBe('cell-planet');

    const bumps = createHeightSource('bumps', 'sphere');
    host.ownHeights.set(bumps);
    fixture.detectChanges();
    expect(component.terrain()!.settings.heights).toBe(bumps);
    fixture.destroy();
  });

  it('shows nothing and reports once (phase config) when no radius comes from either', () => {
    TestBed.resetTestingModule();
    const engine = { scene: new Scene(), camera: new PerspectiveCamera(), renderer: null, beforeRender$: new Subject<void>(), error$ };
    TestBed.configureTestingModule({ imports: [PlanetTerrainComponent], providers: [{ provide: EngineService, useValue: engine }] });
    const fixture = TestBed.createComponent(PlanetTerrainComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.terrain()).toBeUndefined();
    expect(engine.scene.children.length).toBe(0);
    expect(errors.length).toBe(1);
    expect(errors[0].phase).toBe('config');
    expect(String(errors[0].error)).toContain('radius');

    fixture.componentRef.setInput('leafCap', 512);
    fixture.detectChanges();
    expect(errors.length).toBe(1);

    fixture.componentRef.setInput('radius', 10_000);
    fixture.detectChanges();
    expect(fixture.componentInstance.terrain()).toBeDefined();
    expect(errors.length).toBe(1);
    fixture.destroy();
  });

  it('bends into the map while the planet morphs: the body has the morph and pole fan, a stretch hook, bent culling, and nothing is reported', () => {
    const { fixture, host, component } = create();
    host.morph.set(0.5);
    fixture.detectChanges();
    const terrain = component.terrain()!;
    beforeRender$.next();
    expect(errors).toEqual([]);
    expect(terrain.settings.domain.kind).toBe('sphere');
    expect(terrain.settings.morph).toBeTrue();
    expect(terrain.settings.poleFan).toBeTrue();
    expect(terrain.surface.morphState.morph).toBe(0.5);
    expect(terrain.selector.hook).toBeInstanceOf(StretchMetric);
    expect((terrain as unknown as { morphCulling: string }).morphCulling).toBe('bent-bounds');
    expect(terrain.object.children).toContain(terrain.surface.poleFanMesh!);
    expect(terrain.stats.drawn).toBeGreaterThan(0);

    const selector = terrain.selector;
    fixture.destroy();
    expect(selector.hook).toBeUndefined();
    expect(errors).toEqual([]);
  });

  it('at morph 0 reports nothing, installs no hook and draws the same leaves as a body without the morph', () => {
    const { fixture, component } = create();
    const terrain = component.terrain()!;
    beforeRender$.next();
    expect(errors).toEqual([]);
    expect(terrain.surface.morphState.morph).toBe(0);
    expect(terrain.selector.hook).toBeUndefined();
    expect(terrain.object.children).toEqual([terrain.surface.mesh]);

    const reference = new LodTerrainBody({ ...terrain.settings, morph: false, poleFan: false });
    reference.update(camera, 720);
    expect(terrain.stats.leaves).toBe(reference.stats.leaves);
    expect(terrain.stats.drawn).toBe(reference.stats.drawn);
    reference.dispose();
    fixture.destroy();
  });

  it('lets go of the stretch hook and the pole fan when the planet\'s morph returns to 0', () => {
    const { fixture, host, component } = create();
    host.morph.set(0.5);
    fixture.detectChanges();
    const terrain = component.terrain()!;
    beforeRender$.next();
    expect(terrain.selector.hook).toBeInstanceOf(StretchMetric);
    host.morph.set(0);
    fixture.detectChanges();
    beforeRender$.next();
    expect(terrain.selector.hook).toBeUndefined();
    expect(terrain.object.children).toEqual([terrain.surface.mesh]);
    expect(errors).toEqual([]);
    fixture.destroy();
  });

  describe('with a world', () => {
    async function bakeLanded(fixture: { detectChanges(): void }, component: PlanetTerrainComponent) {
      for (let i = 0; i < 100 && component.terrain()!.settings.heights.id !== 'cell-planet'; i += 1) {
        await flush();
        fixture.detectChanges();
      }
    }

    it('is flat until the planet bake lands, then draws the baked heights with a planet material it owns', async () => {
      const { fixture, host, component } = create();
      host.world.set(world);
      fixture.detectChanges();
      const terrain = component.terrain()!;
      expect(terrain.settings.heights.id).toBe('flat');
      const material = terrain.surface.material as TerrainPlanetMaterial;
      expect(material).toBeInstanceOf(TerrainPlanetMaterial);
      expect(material.cells).toBeDefined();
      const firstMesh = terrain.surface.mesh;

      await bakeLanded(fixture, component);
      expect(terrain.settings.heights.id).toBe('cell-planet');
      expect(terrain.surface.mesh).not.toBe(firstMesh);
      // The same material is kept across the rebuild.
      expect(terrain.surface.material).toBe(material);
      expect(material.dayNight.uSunDirection.value.z).toBeCloseTo(1, 6);

      const dispose = spyOn(material, 'dispose').and.callThrough();
      fixture.destroy();
      expect(dispose).toHaveBeenCalledTimes(1);
    });

    it('makes a new material when the world changes and disposes the old one', () => {
      const { fixture, host, component } = create();
      host.world.set(world);
      fixture.detectChanges();
      const first = component.terrain()!.surface.material as TerrainPlanetMaterial;
      const disposeFirst = spyOn(first, 'dispose').and.callThrough();

      host.world.set({ ...world, seed: 4 });
      fixture.detectChanges();
      const second = component.terrain()!.surface.material as TerrainPlanetMaterial;
      expect(second).toBeInstanceOf(TerrainPlanetMaterial);
      expect(second).not.toBe(first);
      expect(disposeFirst).toHaveBeenCalledTimes(1);

      const disposeSecond = spyOn(second, 'dispose').and.callThrough();
      fixture.destroy();
      expect(disposeSecond).toHaveBeenCalledTimes(1);
      expect(disposeFirst).toHaveBeenCalledTimes(1);
    });

    it('uses an own material instead, never disposes it, and releases the one it made', async () => {
      const { MeshBasicNodeMaterial } = await import('three/webgpu');
      const { fixture, host, component } = create();
      host.world.set(world);
      fixture.detectChanges();
      const owned = component.terrain()!.surface.material as TerrainPlanetMaterial;
      const disposeOwned = spyOn(owned, 'dispose').and.callThrough();

      const own = new MeshBasicNodeMaterial();
      const disposeOwn = spyOn(own, 'dispose').and.callThrough();
      host.ownMaterial.set(own);
      fixture.detectChanges();
      expect(component.terrain()!.surface.material).toBe(own);
      expect(disposeOwned).toHaveBeenCalledTimes(1);

      fixture.destroy();
      expect(disposeOwn).not.toHaveBeenCalled();
      expect(disposeOwned).toHaveBeenCalledTimes(1);
    });

    it('gives the material it makes the planet\'s morph uniforms', () => {
      const { fixture, host, component } = create();
      host.world.set(world);
      fixture.detectChanges();
      const planet = fixture.debugElement.query(By.directive(PlanetComponent)).componentInstance as PlanetComponent;
      const material = component.surface() as TerrainPlanetMaterial;
      expect((material as unknown as { sharedMorph: unknown }).sharedMorph).toBe(planet.morphUniforms);
      fixture.destroy();
    });

    it('creates no material without a world', () => {
      const { fixture, component } = create();
      expect(component.terrain()!.surface.material).not.toBeInstanceOf(TerrainPlanetMaterial);
      fixture.destroy();
    });

    it('exposes the material it draws as `surface`: undefined without one, the owned one with a world, an own one when set', async () => {
      const { MeshBasicNodeMaterial } = await import('three/webgpu');
      const { fixture, host, component } = create();
      expect(component.surface()).toBeUndefined();

      host.world.set(world);
      fixture.detectChanges();
      const owned = component.surface() as TerrainPlanetMaterial;
      expect(owned).toBeInstanceOf(TerrainPlanetMaterial);
      // It is the material the mesh draws, and it stays the same across the rebuild the baked heights cause.
      expect(owned).toBe(component.terrain()!.surface.material as TerrainPlanetMaterial);
      host.world.set({ ...world, seed: 4 });
      fixture.detectChanges();
      const replaced = component.surface();
      expect(replaced).toBeInstanceOf(TerrainPlanetMaterial);
      expect(replaced).not.toBe(owned);
      expect(replaced).toBe(component.terrain()!.surface.material);

      const own = new MeshBasicNodeMaterial();
      host.ownMaterial.set(own);
      fixture.detectChanges();
      expect(component.surface()).toBe(own);
      host.ownMaterial.set(undefined);
      fixture.detectChanges();
      expect(component.surface()).toBeInstanceOf(TerrainPlanetMaterial);
      fixture.destroy();
    });
  });
});
