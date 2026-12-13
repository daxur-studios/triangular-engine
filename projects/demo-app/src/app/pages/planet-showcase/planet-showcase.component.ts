import { CloudShade } from './cloud-shade';
import { CLOUD_HEIGHT, CloudFlight, WEATHER_SCALE, WEATHER_DRIFT } from './cloud-flight';
import { CellBorders } from './borders';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { AmbientLight, DirectionalLight, PerspectiveCamera, Vector3 } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import { PlanetCloudsComponent } from 'triangular-engine/cloud-volumes';
import { PlanetAtmosphereComponent } from 'triangular-engine/atmosphere';
import { PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, TerrainPlanetMaterial } from 'triangular-engine/lod-surface';
import { cellPlanetFor, type BakeClient, type Vec3 } from 'triangular-engine/lod-surface/core';
import { bakeInWorker } from '../lod-surface-lab/lod-height-bake-client';
import { createWaterLodSpikeSphereScene } from '../../water-lod-spike/core/create-water-lod-spike-sphere-scene';
import { waterLodSpikeSphereQuality } from '../../water-lod-spike/core/water-lod-spike-quality';
import { makeLimb } from './limb';
import { TownFloor } from './town-floor';
import { biomeMap } from './biomes';
import { inletLayers } from './ground';
import { RADIUS, shapeBay } from './inlet';
import { BayForest, ForestFloor } from './forest';
import { ShelfWater } from './shelf-water';

import { Harbour, inTown } from './harbour';

const views = {
  Above: [8, -31, 17, -10, 17],
  Inside: [8, -31, 11.5, -10, 17],
  Below: [8, -31, 6, -10, 17],
  Dusk: [335, 125, 74, 374, 51],
  Region: [-3, -10, 27, -4, 19],
  Bridge: [-12, 17, 4, -12, 26],
  Village: [-22, 16, 5, -25, 22],
  Port: [18, -3, 6, 13, 8],
  Quay: [10, 3, 1.7, 13, 8],
  Valley: [-54, -330, 24, -44, -298],
  Cells: [-305, -265, 340, -270, -105],
  Globe: [0, -200, 1120, 0, 0],
  Bay: [0, -117, 158, 0, -8],
  Crater: [-36, 25, 40, -53, 58],
  Fork: [0, 15, 18, -13, 41],
  Mouth: [17, -42, 27, -10, 17],
  Shore: [-6, 4, 1.4, -11, 11],
} as const;
type View = keyof typeof views;
type Water = 'Off' | 'Existing' | 'Fresh';

@Component({
  selector: 'app-planet-showcase',
  imports: [EngineModule, PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, PlanetAtmosphereComponent, PlanetCloudsComponent],
  providers: [EngineService.provide({ showFPS: true, gpuTiming: true, preferredRenderer: 'webgpu',
    webGpuRendererParameters: { antialias: false, trackTimestamp: true, reversedDepthBuffer: true } })],
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <planet #body [morph]="morph()" [radius]="radius" [sunDirection]="sun" [world]="world" [bake]="bake">
        <planetTerrain #land [detailNoise]="0" />
        <planetSurfaceDetail [surface]="surfaces()[0]" [layers]="layers" />
        <planetAtmosphere [haze]="false" preset="earth" [surfaces]="surfaces()" />
        <planetClouds [layered]="layered()" [enabled]="clouds() && morph() < 1" [altitude]="cloudHeight" [scale]="weatherScale" [coverage]="0.415 * (1 - morph())" [softness]="0.30" [drift]="weatherDrift" />
      </planet>
      @if (mode() !== 'Off' && ready()) {
        <planetTerrain [radius]="radius" [planetMorph]="body.morphUniforms" [detailNoise]="0"
          [sunDirection]="sun" [cellPixels]="tier.cellPixels" [leafCap]="tier.leafCap" [horizonCull]="true"
          [heights]="rig()?.heights" [material]="rig()?.material ?? fresh" />
      }
      <ng-template portalTarget="overlay" lane="bottomStart">
        <section>
          <strong>Caldera Bay</strong> · {{ ready() ? 'Seed ' + world.seed : 'Building shoreline…' }}
          <div>View @for (v of names; track v) {
            <button [attr.aria-pressed]="pose() === v" (click)="go(v)">{{v}}</button>
          }</div>
          <button [attr.aria-pressed]="town()" (click)="toggleTown()">Town</button>
          <button [attr.aria-pressed]="clouds()" (click)="toggleSky()">Sky</button>
          <button [disabled]="!clouds() || morph() >= 0.2" [attr.aria-pressed]="layered()" (click)="layered.set(!layered())">Depth</button>
          <button [disabled]="!clouds() || morph() === 1" [attr.aria-pressed]="shadows()" (click)="toggleShadows()">Shadows</button>
          <button (click)="descend()">Descend</button>
          <button [disabled]="!clouds() || morph() > 0" [attr.aria-pressed]="volume()" (click)="volume.set(!volume())">Volume</button>
          <button [attr.aria-pressed]="trees()" (click)="toggleForest()">Forests</button>
          <button [attr.aria-pressed]="grid()" (click)="toggleGrid()">Borders</button>
          <div><label>Globe <input type="range" min="0" max="1" step="0.01" [value]="morph()"
            (input)="flatten(+$any($event.target).value)" /> Map</label></div>
          <div>Water @for (w of modes; track w) {
            <button [attr.aria-pressed]="mode() === w" (click)="water(w)">{{w}}</button>
          }</div>
        </section>
      </ng-template>
    </scene>
  `,
  styles: `
    section { pointer-events:auto; color:#d2e7ec; font:13px system-ui; padding:14px; background:#071820de; border-radius:14px }
    strong { color:white; font-size:17px } div { margin-top:9px }
    button { cursor:pointer; margin-left:5px; border:0; padding:6px 9px; border-radius:7px; background:#23404d; color:white }
    button:hover, button[aria-pressed=true] { background:#86e6d6; color:#072836 }
  `,
})
export class PlanetShowcaseComponent {
  private readonly engine = inject(EngineService);
  private readonly land = viewChild<PlanetTerrainComponent>('land');
  readonly surfaces = computed(() => {
    const surface = this.land()?.surface();
    return surface instanceof TerrainPlanetMaterial ? [surface] : [];
  });
  readonly radius = RADIUS;
  readonly world = cellPlanetFor(RADIUS);
  readonly sun: Vec3 = [-0.6, -0.48, 0.64];
  readonly tier = waterLodSpikeSphereQuality('ultra');
  private readonly atlas = biomeMap(this.world);
  private readonly borders = new CellBorders(this.world, this.atlas.ids);
  private readonly sky = viewChild.required(PlanetCloudsComponent);
  readonly shadows = signal(true);
  private readonly shade = new CloudShade(() => this.sky().shell());
  readonly fresh = new ShelfWater(this.sun, this.borders, this.shade);
  private readonly floor = new ForestFloor();
  private readonly paving = new TownFloor();
  readonly layers = inletLayers(this.fresh, this.floor, this.paving, this.atlas.map);
  readonly rig = signal<ReturnType<typeof createWaterLodSpikeSphereScene> | undefined>(undefined);
  readonly names = Object.keys(views) as View[];
  readonly modes: Water[] = ['Off', 'Existing', 'Fresh'];
  readonly mode = signal<Water>('Fresh');
  readonly pose = signal<View>('Bay');
  readonly trees = signal(true);
  readonly clouds = signal(true);
  readonly layered = signal(true);
  readonly cloudHeight = CLOUD_HEIGHT;
  readonly weatherScale = WEATHER_SCALE;
  readonly weatherDrift = WEATHER_DRIFT;
  readonly volume = signal(true);
  private readonly band = new CloudFlight(() => this.sky().shell(), new Vector3(...this.sun));
  private readonly limb = makeLimb(new Vector3(...this.sun));

  readonly grid = signal(false);
  readonly morph = signal(0);

  toggleGrid(): void {
    this.grid.update(on => !on);
    this.borders.enabled.value = Number(this.grid());
  }

  /** Keep globe-only props out of the map until their projected representations are ready. */
  flatten(amount: number): void {
    cancelAnimationFrame(this.flight);
    this.morph.set(amount);
    this.syncShade();
    this.limb.visible = !amount && this.clouds();
    if (this.forest) this.forest.visible = !amount && this.trees();
    if (this.harbour) this.harbour.visible = !amount && this.town();
    if (!amount) return this.place(views[this.pose()]);
    const camera = this.engine.camera;
    this.place(views[this.pose()]);
    const start = camera.quaternion.clone();
    const zoom = 1 - (1 - amount) ** 4;
    camera.position.lerp(new Vector3(0, 0, 3140000), zoom);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.quaternion.slerp(start, 1 - zoom);
    if (camera instanceof PerspectiveCamera) {
      camera.far = 6000000;
      camera.updateProjectionMatrix();
    }
  }

  toggleShadows(): void {
    this.shadows.update(on => !on);
    this.syncShade();
  }

  private syncShade(): void {
    this.shade.strength.value = this.clouds() && this.shadows() ? 1 - this.morph() : 0;
  }

  toggleSky(): void {
    this.clouds.update(on => !on);
    this.syncShade();
    this.limb.visible = this.clouds() && !this.morph();
  }

  readonly town = signal(true);
  private harbour?: Harbour;

  toggleTown(): void {
    this.town.update(on => !on);
    this.paving.enabled.value = this.town() ? 1 : 0;
    if (this.harbour) this.harbour.visible = this.town() && !this.morph();
  }

  private forest?: BayForest;

  toggleForest(): void {
    this.trees.update(on => !on);
    this.floor.enabled.value = this.trees() ? 1 : 0;
    if (this.forest) this.forest.visible = this.trees() && !this.morph();
  }

  readonly ready = signal(false);
  readonly bake: BakeClient = async (...args) => {
    const result = await bakeInWorker(...args);
    const { terrain: baked, rivers } = shapeBay(result.baked);
    if (!this.destroyRef.destroyed) {
      this.fresh.setFloor(baked, rivers);
      this.forest?.release();
      this.harbour?.release();
      this.forest = new BayForest(baked, this.floor, inTown);
      this.harbour = new Harbour(baked, this.paving);
      this.harbour.visible = this.town() && !this.morph();
      this.harbour.updateDistance(this.engine.camera.position);
      this.engine.scene.add(this.harbour);
      this.forest.visible = this.trees() && !this.morph();
      this.forest.updateDistance(this.engine.camera.position);
      this.engine.scene.add(this.forest);
      this.ready.set(true);
    }
    return { ...result, baked };
  };
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const light = new DirectionalLight(0xfff3df, 3);
    light.position.set(...this.sun);
    this.engine.scene.add(this.limb, light, light.target, new AmbientLight(0xbad6ff, 0.68));
    this.go('Bay');
    this.engine.scene.add(this.band.mesh);
    const frame = this.engine.beforeRender$.subscribe(() =>
      this.band.update(this.engine.camera.position, this.clouds() && this.volume() && !this.morph()));
    this.destroyRef.onDestroy(() => {
      frame.unsubscribe();
      this.band.dispose();
      cancelAnimationFrame(this.flight);
      this.rig()?.dispose();
      this.forest?.release();
      this.harbour?.release();
      this.limb.removeFromParent();
      this.limb.geometry.dispose();
      this.limb.material.dispose();
      this.atlas.map.dispose();
      this.borders.dispose();
      this.floor.map.dispose();
      this.paving.map.dispose();
      this.fresh.dispose();
    });
  }

  private flight = 0;

  /** Fixed-duration camera moves. Clicking a preset also cancels playback. */
  descend(): void {
    cancelAnimationFrame(this.flight);
    if (this.morph()) this.flatten(0);
    const route: View[] = ['Globe', 'Bay', 'Mouth', 'Above', 'Below', 'Shore'];
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = Math.max(0, now - start) / 6000;
      if (elapsed >= route.length - 1) return this.go('Shore');
      const i = Math.floor(elapsed);
      const t = elapsed - i;
      const blend = t * t * (3 - 2 * t);
      const from = views[route[i]], to = views[route[i + 1]];
      this.pose.set(route[i]);
      this.place(from.map((v, j) => v + (to[j] - v) * blend));
      this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  go(view: View): void {
    cancelAnimationFrame(this.flight);
    this.pose.set(view);
    this.flatten(0);
  }

  private place([x, y, altitude, tx, ty]: readonly number[]): void {
    const point = (a: number, b: number) => new Vector3(a, b, Math.sqrt(600 ** 2 - a ** 2 - b ** 2)).multiplyScalar(1000);
    const camera = this.engine.camera;
    camera.position.copy(point(x, y)).setLength(RADIUS + altitude * 1000);
    this.forest?.updateDistance(camera.position);
    this.harbour?.updateDistance(camera.position);
    camera.up.copy(camera.position).normalize();
    camera.lookAt(point(tx, ty));
    if (camera instanceof PerspectiveCamera) {
      camera.near = 5;
      camera.far = 3000000;
      camera.fov = 48;
      camera.updateProjectionMatrix();
    }
  }

  water(mode: Water): void {
    if (mode === this.mode()) return;
    this.rig()?.dispose();
    this.rig.set(undefined);
    if (mode === 'Existing') {
      const scene = this.engine.scene;
      const before = new Set(scene.children);
      const rig = createWaterLodSpikeSphereScene(this.engine, this.sun, () => undefined);
      for (const child of [...scene.children]) if (!before.has(child)) scene.remove(child);
      rig.setQuality('ultra');
      rig.setShore(false);
      rig.setFoam(false);
      rig.setDepthColour(false);
      this.rig.set(rig);
    }
    this.mode.set(mode);
  }
}
