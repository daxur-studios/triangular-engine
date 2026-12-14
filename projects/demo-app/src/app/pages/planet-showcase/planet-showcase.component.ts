import { TestRunnerComponent, describeRendererGpu, type TestRunAdapter, type TestContext } from 'triangular-engine/testing';
import { morphSuites, type MorphCase } from './morph-tests';
import { Valley } from './valley';
import { ValleyFloor } from './valley-floor';
import { modes as detailModes, valleySite, type DetailMode } from './valley-layout';
import { BayClipmap } from './bay-clipmap';
import { findOutpost, type Outpost } from './outpost';
import { uniform } from 'three/tsl';
import { CloudShade } from './cloud-shade';
import { CLOUD_HEIGHT, CloudFlight, WEATHER_SCALE, WEATHER_DRIFT } from './cloud-flight';
import { CellBorders } from './borders';
import { Component, DestroyRef, computed, inject, isDevMode, signal, viewChild } from '@angular/core';
import { AmbientLight, DirectionalLight, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import { PlanetCloudsComponent } from 'triangular-engine/cloud-volumes';
import { PlanetAtmosphereComponent } from 'triangular-engine/atmosphere';
import { PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, TerrainPlanetMaterial } from 'triangular-engine/lod-surface';
import { cellPlanetFor, texelPoint, type BakedHeights, type BakeClient, type LodSelector, type Vec3 } from 'triangular-engine/lod-surface/core';
import { bakeInWorker } from '../lod-surface-lab/lod-height-bake-client';
import { createWaterLodSpikeSphereScene } from '../../water-lod-spike/core/create-water-lod-spike-sphere-scene';
import { waterLodSpikeSphereQuality } from '../../water-lod-spike/core/water-lod-spike-quality';
import { makeLimb } from './limb';
import { TownFloor } from './town-floor';
import { biomeMap } from './biomes';
import { inletLayers } from './ground';
import { RADIUS, shapeEarth } from './inlet';
import { BayForest, ForestFloor } from './forest';
import { ShelfWater } from './shelf-water';

import { Harbour, inTown } from './harbour';

const views = {
  Base: [0, 0, 0, 0, 0],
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

/** Prefer a sunlit lowland river with nearby open water. Fall back to dry land on arid seeds. */
function regionTarget({ side, texels, layout }: BakedHeights, rivers: Uint8Array, sun: Vec3): Vector3 | undefined {
  const point: Vec3 = [0, 0, 0];
  let best = -Infinity;
  let target: Vector3 | undefined;
  const margin = 16;
  for (let face = 0; face < 6; face++) {
    for (let y = margin; y < side - margin; y += 4) {
      for (let x = margin; x < side - margin; x += 4) {
        const i = (face * side + y) * side + x;
        const h = texels[i];
        if (h <= 0) continue;
        texelPoint(layout, face, x, y, point);
        const light = (point[0] * sun[0] + point[1] * sun[1] + point[2] * sun[2]) / RADIUS;
        if (light < 0.3) continue;
        const coast = Math.min(texels[i - margin], texels[i + margin],
          texels[i - side * margin], texels[i + side * margin]) <= 0;
        const score = light + rivers[i] / 255 + (coast ? 0.35 : 0) - Math.abs(h - 250) / 4000;
        if (score > best) {
          best = score;
          target = new Vector3(...point).setLength(RADIUS + h);
        }
      }
    }
  }
  return target;
}

@Component({
  selector: 'app-planet-showcase',
  imports: [TestRunnerComponent, EngineModule, PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, PlanetAtmosphereComponent, PlanetCloudsComponent],
  providers: [EngineService.provide({ showFPS: true, gpuTiming: true, preferredRenderer: 'webgpu',
    webGpuRendererParameters: { antialias: false, trackTimestamp: true, reversedDepthBuffer: true } })],
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <planet #body [morph]="morph()" [radius]="radius" [sunDirection]="sun" [world]="world" [bake]="bake">
        <planetTerrain #land [grade]="valley()?.grade ?? base()?.grade" [detailNoise]="0" />
        <planetSurfaceDetail [surface]="surfaces()[0]" [layers]="layers" />
        <planetAtmosphere [haze]="false" preset="earth" [surfaces]="surfaces()" />
        <planetClouds [layered]="layered()" [enabled]="clouds() && morph() < 1" [altitude]="cloudHeight" [scale]="weatherScale" [coverage]="0.395 * (1 - morph())" [softness]="0.21" [drift]="weatherDrift" />
      </planet>
      @if (mode() !== 'Off' && ready()) {
        <planetTerrain [radius]="radius" [planetMorph]="body.morphUniforms" [detailNoise]="0"
          [sunDirection]="sun" [cellPixels]="tier.cellPixels" [leafCap]="tier.leafCap" [horizonCull]="true"
          [heights]="rig()?.heights" [material]="rig()?.material ?? fresh" />
      }
      <ng-template portalTarget="overlay" lane="bottomStart">
        <section [attr.inert]="busy() ? true : null">
          @if (trial) {
            <strong>First valley</strong> · {{ valleyReady() ? (distance() >= 10000 ? (distance()/1000).toFixed(0) + ' km' : distance() + ' m') : ready() ? valley() ? 'Preparing terrain…' : 'No dry site found' : 'Finding dry land…' }}
            @if (valleyReady()) {
              <div>
                @for (m of details; track m) {
                  <button [attr.aria-pressed]="detail() === m" (click)="detail.set(m)">{{m}}</button>
                }
              </div>
              <div>
                <button (click)="flyValley()">Fly</button>
                <input aria-label="Distance" type="range" min="0" max="1" step="0.001" [value]="zoom()"
                  (input)="seek(+$any($event.target).value)" />
                <button (click)="seek(0)">Street</button>
                <button (click)="seek(0.26)">Village</button>
                <button (click)="seek(1)">High</button>
              </div>
            }
            <div>
              <button [disabled]="!valleyReady()" (click)="flyValley(true)">From orbit</button>
              <a href="?seed=3">Exit valley</a>
            </div>
          } @else {
          <strong>{{ generated ? 'Generated Earth' : 'Caldera Bay' }}</strong> · {{ ready() ? 'Seed ' + world.seed : 'Building shoreline…' }}
          <button [attr.aria-pressed]="rings()" (click)="rings.set(!rings())">Clipmap {{ activeRings() ? 'active' : rings() ? 'standby' : 'off' }}</button>
          @if (!generated && !testing && dev) { <a href="?testSuite=bay-morph&amp;testVersion=1">Tests</a> }
          <a href="?seed=3&amp;detail=valley">First valley</a>
          <div>World
            <button [attr.aria-pressed]="!generated" (click)="loadWorld()">Caldera Bay</button>
            @for (seed of seeds; track seed) {
              <button [attr.aria-pressed]="generated && world.seed === seed" (click)="loadWorld(seed)">Earth {{seed}}</button>
            }
          </div>
          <div>View @for (v of names; track v) {
            <button [attr.aria-pressed]="pose() === v" (click)="go(v)">{{v}}</button>
          }</div>
          @if (base()) {
            <button [attr.aria-pressed]="pose() === 'Base'" (click)="go('Base')">Base</button>
            <button [attr.aria-pressed]="graded()" (click)="toggleGrade()">Grade</button>
            <button [disabled]="!graded()" [attr.aria-pressed]="graded() && built()" (click)="toggleBuildings()">Buildings</button>
            <div><label>Pad height <input type="range" min="-24" max="24" step="0.5"
              [value]="offsetM()" [disabled]="!graded()" (input)="editPad(+$any($event.target).value)" />
              {{offsetM()}} m</label>
              <button (click)="editPad(0)">Reset height</button>
            </div>
          }
          @if (!generated) { <button [attr.aria-pressed]="town()" (click)="toggleTown()">Town</button> }
          <button [attr.aria-pressed]="clouds()" (click)="toggleSky()">Sky</button>
          <button [disabled]="!clouds() || morph() >= 0.2" [attr.aria-pressed]="layered()" (click)="layered.set(!layered())">Depth</button>
          <button [disabled]="!clouds() || morph() === 1" [attr.aria-pressed]="shadows()" (click)="toggleShadows()">Shadows</button>
          @if (!generated) { <button (click)="descend()">Descend</button> }
          <button [disabled]="!clouds() || morph() > 0" [attr.aria-pressed]="volume()" (click)="volume.set(!volume())">Volume</button>
          <button [attr.aria-pressed]="trees()" (click)="toggleForest()">{{ generated ? 'Canopy tint' : 'Forests' }}</button>
          <button [attr.aria-pressed]="grid()" (click)="toggleGrid()">Borders</button>
          <div><label>Globe <input type="range" min="0" max="1" step="0.01" [value]="morph()"
            (input)="flatten(+$any($event.target).value)" /> Map</label></div>
          <div>Water @for (w of modes; track w) {
            <button [attr.aria-pressed]="mode() === w" (click)="water(w)">{{w}}</button>
          }</div>
          }
        </section>
      </ng-template>
      @if (testing) {
        <ng-template portalTarget="rightSidebar" lane="content">
          <aside>
            <tri-test-runner [suites]="suites" [adapter]="adapter" [available]="testReady()"
              [allowAutoStart]="true" (progressChange)="busy.set(!!$event)" (completed)="result = $event" />
          </aside>
        </ng-template>
      }
    </scene>
  `,
  styles: `
    aside { max-height:90vh; overflow:auto } a { color:#86e6d6 }
    section { pointer-events:auto; color:#d2e7ec; font:13px system-ui; padding:14px; background:#071820de; border-radius:14px }
    strong { color:white; font-size:17px } div { margin-top:9px }
    button { cursor:pointer; margin-left:5px; border:0; padding:6px 9px; border-radius:7px; background:#23404d; color:white }
    button:hover, button[aria-pressed=true] { background:#86e6d6; color:#072836 }
  `,
})
export class PlanetShowcaseComponent {
  private readonly engine = inject(EngineService);
  readonly rings = signal(new URLSearchParams(location.search).get('terrain') === 'clipmap');
  readonly activeRings = signal(false);
  private normal?: LodSelector;
  private clip?: BayClipmap;

  // Without the stretch metric the body unbends the camera and disables globe-only
  // frustum tests during projection. The GPU still receives the real camera.
  private chooseTerrain(): void {
    const body = this.land()?.terrain();
    if (!body) return;
    if (body.selector !== this.clip && body.selector !== this.normal) {
      this.normal = body.selector;
      this.clip = undefined;
    }
    const active = this.rings() && body.settings.leafCap >= 4096;
    this.activeRings.set(active);
    if (active) {
      if (!this.clip) {
        this.clip = new BayClipmap(body.selector.settings, 2);
        this.clip.groundHeight = body.source.heightAt.bind(body.source);
      }
      if (body.selector !== this.clip) {
        body.setMorphMetric(false);
        body.selector = this.clip;
      }
    } else if (this.normal && body.selector !== this.normal) {
      body.selector = this.normal;
      body.setMorphMetric(true);
    }
  }

  private readonly land = viewChild<PlanetTerrainComponent>('land');
  readonly surfaces = computed(() => {
    const surface = this.land()?.surface();
    return surface instanceof TerrainPlanetMaterial ? [surface] : [];
  });
  readonly radius = RADIUS;
  private readonly seed = new URLSearchParams(location.search).get('seed');
  readonly generated = this.seed !== null && /^\d+$/.test(this.seed) && Number(this.seed) <= 0xffffffff;
  readonly world = this.generated ? { ...cellPlanetFor(RADIUS), seed: Number(this.seed) } : cellPlanetFor(RADIUS);
  readonly seeds = [...new Set([3, 17, 42, this.world.seed])];

  loadWorld(seed?: number): void {
    const url = new URL(location.href);
    if (seed === undefined) url.searchParams.delete('seed');
    else url.searchParams.set('seed', String(seed));
    location.assign(url);
  }
  readonly sun: Vec3 = [-0.6, -0.48, 0.64];
  readonly tier = waterLodSpikeSphereQuality('ultra');
  private readonly atlas = biomeMap(this.world);
  private readonly borders = new CellBorders(this.world, this.atlas.ids);
  private readonly sky = viewChild.required(PlanetCloudsComponent);
  readonly shadows = signal(true);
  private readonly shade = new CloudShade(() => this.sky().shell());
  readonly fresh = new ShelfWater(this.sun, this.borders, this.shade, !this.generated);
  private readonly bay = this.generated ? undefined : { floor: new ForestFloor(), paving: new TownFloor() };
  private readonly canopyEnabled = this.bay?.floor.enabled ?? uniform(1);
  private readonly pad = uniform(new Vector4(0, 0, 0, 0));
  readonly trial = this.generated && new URLSearchParams(location.search).get('detail') === 'valley';
  readonly valleyReady = signal(false);
  readonly valley = signal<Valley | undefined>(undefined);
  readonly details = detailModes;
  readonly detail = signal<DetailMode>('Auto');
  readonly zoom = signal(0.26);
  readonly distance = signal(0);
  private readonly floor = this.trial && !new URLSearchParams(location.search).has('bare') ? new ValleyFloor() : undefined;
  readonly layers = inletLayers(this.fresh, this.canopyEnabled, this.bay, this.atlas.map, this.generated && !this.trial ? this.pad : undefined, this.floor);
  readonly rig = signal<ReturnType<typeof createWaterLodSpikeSphereScene> | undefined>(undefined);
  readonly names: View[] = this.generated ? ['Globe', 'Cells', 'Region', 'Dusk'] : Object.keys(views).filter(v => v !== 'Base') as View[];
  readonly modes: Water[] = ['Off', 'Existing', 'Fresh'];
  readonly mode = signal<Water>('Fresh');
  readonly pose = signal<View>('Bay');
  readonly trees = signal(true);
  readonly clouds = signal(!this.trial);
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
    this.syncBase();
    this.syncShade();
    this.limb.visible = !amount && this.clouds();
    if (this.forest) this.forest.visible = !amount && this.trees();
    if (this.harbour) this.harbour.visible = !amount && this.town();
    if (!amount) return this.place(views[this.pose()]);
    const camera = this.engine.camera;
    this.place(views[this.pose()]);
    const start = camera.quaternion.clone();
    // Start the turn while the horizon is still wide enough to see from a low,
    // oblique preset. A linear retreat can leave the globe below the viewport.
    const zoom = amount * amount * (3 - 2 * amount);
    camera.position.lerp(new Vector3(0, 0, 3140000), zoom);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.quaternion.slerp(start, (1 - amount) ** 8);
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
    if (this.bay) this.bay.paving.enabled.value = this.town() ? 1 : 0;
    if (this.harbour) this.harbour.visible = this.town() && !this.morph();
  }

  private forest?: BayForest;

  toggleForest(): void {
    this.trees.update(on => !on);
    this.canopyEnabled.value = this.trees() ? 1 : 0;
    if (this.forest) this.forest.visible = this.trees() && !this.morph();
  }

  readonly ready = signal(false);
  readonly base = signal<Outpost | undefined>(undefined);
  readonly graded = signal(true);
  readonly built = signal(true);

  readonly offsetM = signal(0);

  editPad(offset: number): void {
    this.base()?.grade.control?.set(offset, this.graded());
    this.offsetM.set(offset);
    this.syncBase();
  }

  toggleGrade(): void {
    this.graded.update(on => !on);
    this.base()?.grade.control?.set(this.offsetM(), this.graded());
    this.syncBase();
  }

  toggleBuildings(): void {
    this.built.update(on => !on);
    this.syncBase();
  }

  private syncBase(): void {
    const base = this.base();
    if (!base) {
      this.pad.value.w = 0;
      return;
    }
    base.position.copy(base.upAxis).multiplyScalar(RADIUS + base.grade.heightM + this.offsetM());
    base.visible = this.graded() && this.built() && !this.morph();
    this.pad.value.set(...base.position.toArray(), this.graded() ? base.grade.radiusM : -150);
  }

  private region?: Vector3;
  readonly bake: BakeClient = async (...args) => {
    const started = performance.now();
    const result = await bakeInWorker(...args);
    const { terrain: baked, rivers } = shapeEarth(result.baked, !this.generated);
    if (!this.destroyRef.destroyed) {
      this.fresh.setFloor(baked, rivers);
      if (this.trial) {
        const search = performance.now();
        const site = valleySite(baked,rivers,this.sun);
        const found = performance.now();
        this.valley()?.release();
        const valley = site && new Valley(site,this.world.seed,this.sun,this.floor);
        this.valleyReady.set(false);
        this.valley.set(valley);
        if (valley) {
          Object.assign(valley.costs,{ worldMs: search-started, searchMs: found-search });
          valley.visible = false;
          this.engine.scene.add(valley);
          const renderer = this.engine.renderer;
          if (this.floor && 'initTexture' in renderer) {
            const start = performance.now();
            for (const tile of this.floor.tiles) renderer.initTexture(tile.map);
            valley.costs['submitMs'] = performance.now()-start;
          }
        }
      } else if (this.generated) {
        this.region = regionTarget(baked, rivers, this.sun);
        this.base()?.release();
        const base = this.region && findOutpost(baked, rivers, this.sun, this.region);
        this.base.set(base);
        base?.grade.control?.set(this.offsetM(), this.graded());
        if (base) this.engine.scene.add(base);
        this.syncBase();
        if (this.pose() === 'Region' || this.pose() === 'Base') this.flatten(this.morph());
      }
      if (this.bay) {
        this.forest?.release();
        this.harbour?.release();
        this.forest = new BayForest(baked, this.bay.floor, inTown);
        this.harbour = new Harbour(baked, this.bay.paving);
        this.harbour.visible = this.town() && !this.morph();
        this.harbour.updateDistance(this.engine.camera.position);
        this.engine.scene.add(this.harbour);
        this.forest.visible = this.trees() && !this.morph();
        this.forest.updateDistance(this.engine.camera.position);
        this.engine.scene.add(this.forest);
      }
      this.ready.set(true);
    }
    return { ...result, baked };
  };
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    if (this.testing) {
      // The bake marks ready before the first land upload. Let outstanding startup
      // timestamp queries drain before the runner switches materials and camera.
      let populatedFrames = 0;
      const renders = this.engine.renderComplete$.subscribe(() => {
        this.renderCount++;
        const canvas = this.engine.renderer.domElement;
        if (this.testReady()) return;
        if (this.ready() && this.land()?.terrain()?.stats.drawn && canvas.isConnected && canvas.clientWidth && canvas.clientHeight) {
          if (++populatedFrames >= 90) this.testReady.set(true);
        } else populatedFrames = 0;
      });
      const errors = this.engine.error$.subscribe(event => {
        if (!this.busy()) return;
        // Missing timestamps invalidate performance evidence, but the render
        // still completed. Keep checking the actual terrain and camera.
        if (event.phase === 'gpuTiming') this.timingError = String(event.error);
        else this.testError = String(event.error);
      });
      this.destroyRef.onDestroy(() => { renders.unsubscribe(); errors.unsubscribe(); });
    }
    const light = new DirectionalLight(0xfff3df, 3);
    light.position.set(...this.sun);
    this.engine.scene.add(this.limb, light, light.target, new AmbientLight(0xbad6ff, 0.68));
    if (this.trial) this.syncShade();
    this.go(this.generated ? 'Globe' : 'Bay');
    this.engine.scene.add(this.band.mesh);
    const frame = this.engine.beforeRender$.subscribe(() => {
      this.chooseTerrain();
      const valley = this.valley();
      if (valley && this.engine.camera instanceof PerspectiveCamera) {
        // The selector reports drawn leaves during async shader compilation too.
        const terrain = this.land()?.terrain();
        valley.visible = !!terrain?.object.visible && terrain.settings.grade === valley.grade;
        if (!valley.visible) return;
        if (!this.valleyReady()) {
          this.seek(this.zoom());
          this.valleyReady.set(true);
        }
        if (this.flightStart !== undefined) {
          const elapsed = performance.now()-this.flightStart;
          if (this.fromOrbit && elapsed < 6000) {
            const t = elapsed / 6000;
            this.valleyPose(1 + (1 + Math.cos(Math.PI*t)) / 2);
          } else {
            const t = Math.min(1,(elapsed-(this.fromOrbit ? 6000 : 0))/20000);
            this.valleyPose(0.5+0.5*Math.cos(2*Math.PI*t));
            if (t >= 1) this.flightStart = undefined;
          }
        }
        valley.update(this.engine.camera,this.engine.renderer.domElement.height,this.detail());
      }
      this.band.update(this.engine.camera.position, this.clouds() && this.volume() && !this.morph());
    });
    this.destroyRef.onDestroy(() => {
      frame.unsubscribe();
      this.base()?.release();
      this.valley()?.release();
      this.floor?.dispose();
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
      this.bay?.floor.map.dispose();
      this.bay?.paving.map.dispose();
      this.fresh.dispose();
    });
  }

  readonly dev = isDevMode();
  readonly testing = this.dev && !this.generated && new URLSearchParams(location.search).has('testSuite');
  readonly suites = morphSuites;
  readonly busy = signal(false);
  readonly testReady = signal(false);
  result?: unknown;
  private renderCount = 0;
  private testError = '';
  private timingError = '';

  private async rendered(context: TestContext): Promise<void> {
    const target = this.renderCount + 2;
    while (this.renderCount < target) {
      if (this.testError) throw Error(this.testError);
      await context.wait(10);
    }
  }

  private setLayers(state: Pick<MorphCase, 'rings' | 'trees' | 'town' | 'clouds' | 'grid'> & { water: Water }): void {
    this.rings.set(state.rings);
    this.water(state.water);
    if (state.trees !== this.trees()) this.toggleForest();
    if (state.town !== this.town()) this.toggleTown();
    if (state.clouds !== this.clouds()) this.toggleSky();
    if (state.grid !== this.grid()) this.toggleGrid();
  }

  readonly adapter: TestRunAdapter<MorphCase, {
    pose: View; amount: number; water: Water; rings: boolean; trees: boolean; town: boolean; clouds: boolean; grid: boolean;
  }> = {
    capture: () => ({
      pose: this.pose(), amount: this.morph(), water: this.mode(), rings: this.rings(),
      trees: this.trees(), town: this.town(), clouds: this.clouds(), grid: this.grid(),
    }),
    apply: ({ settings }) => {
      this.testError = '';
      this.timingError = '';
      if (settings.seed !== this.world.seed) throw Error('Unexpected world seed');
      this.setLayers(settings);
      this.go(settings.pose);
    },
    ready: async (context, { settings }) => {
      await this.rendered(context);
      // Exercise projection and pole-fan pipelines before the timing window.
      this.flatten(0.5);
      await this.rendered(context);
      this.flatten(0);
      await this.rendered(context);
      if (!this.land()?.terrain()?.stats.drawn || this.activeRings() !== settings.rings) throw Error('Terrain unavailable');
    },
    measure: async ({ settings, durationMs }, context) => {
      const body = this.land()!.terrain()!;
      const sampler = this.engine.fpsController.frameSampler;
      if (sampler.isActive) throw Error('Frame sampler in use');
      const samples: number[] = [];
      let wrongSelector = 0;
      let emptyFrames = 0;
      let firstEmptyMorph = -1;
      let peakLeaves = 0;
      let reachedMap = false;
      let returned = false;
      const start = performance.now();
      sampler.start();
      const frames = this.engine.renderComplete$.subscribe(() => {
        if (context.signal.aborted || returned) return;
        const stats = body.selector.stats;
        samples.push(body.selectionMs);
        if ((body.selector === this.clip) !== settings.rings) wrongSelector++;
        peakLeaves = Math.max(peakLeaves, stats.leaves);
        if (!stats.drawn) {
          if (!emptyFrames) firstEmptyMorph = body.surface.morphState.morph;
          emptyFrames++;
        }
        const amount = body.surface.morphState.morph;
        if (amount === 1) reachedMap = true;
        if (reachedMap && amount === 0) returned = true;
        const t = Math.min(1, (performance.now() - start) / durationMs);
        // Hold each endpoint long enough to render it even on slow frames.
        this.flatten(Math.min(1, 2.2 * Math.min(t, 1 - t)));
      });
      let summary;
      try {
        await context.wait(durationMs);
        await this.rendered(context);
        if (this.testError) throw Error(this.testError);
      } finally {
        frames.unsubscribe();
        summary = sampler.stop();
      }
      return {
        metrics: [{ name: 'landCpu', unit: 'ms', source: 'Land selection and upload per render', samples }],
        checks: [
          { name: 'Requested selector stayed active', passed: !wrongSelector && samples.length > 2 },
          { name: 'Land patches drawn every frame', passed: !emptyFrames },
          // Stock reserves extra entries for forced neighbour splits. Rings have a hard cap.
          { name: settings.rings ? 'Within clipmap leaf budget' : 'Within quadtree buffer capacity',
            passed: peakLeaves <= (settings.rings ? body.settings.leafCap : body.selector.leaves.length) },
          { name: 'Rendered the full map and returned to the globe', passed: reachedMap && returned },
        ],
        details: { wrongSelector, emptyFrames, firstEmptyMorph, peakLeaves, frames: summary.frames, wallMedianMs: summary.wallMedianMs, wallP95Ms: summary.wallP95Ms,
          gpuMedianMs: this.timingError ? null : summary.gpuMedianMs, gpuSamples: summary.gpuSamples, verdict: summary.verdict },
        validityIssues: [...summary.invalidReasons, ...(this.timingError ? [this.timingError] : [])],
        limitations: ['Atmosphere and ground material remain enabled. Clouds off. Inspect pole and seam appearance separately.'],
      };
    },
    restore: async (snapshot, context) => {
      if (this.destroyRef.destroyed) return;
      this.testError = '';
      this.setLayers(snapshot);
      this.pose.set(snapshot.pose);
      this.flatten(snapshot.amount);
      await this.rendered(context);
    },
    environment: () => {
      const canvas = this.engine.renderer.domElement;
      return { ...describeRendererGpu(this.engine.renderer as Parameters<typeof describeRendererGpu>[0]), canvas: canvas.width + 'x' + canvas.height, page: 'planet-showcase' };
    },
  };

  private flightStart?: number;

  private fromOrbit = false;

  flyValley(orbit = false): void {
    this.fromOrbit = orbit;
    this.flightStart = performance.now();
  }

  seek(t: number): void {
    this.flightStart = undefined;
    this.valleyPose(t);
  }

  private valleyPose(t: number): void {
    const camera = this.engine.camera, site = this.valley();
    if (!site || !(camera instanceof PerspectiveCamera)) return;
    this.zoom.set(Math.min(1,t));
    const distance = 36 * Math.pow(200,t);
    this.distance.set(Math.round(distance));
    const pitch = 0.43 + 0.82 * Math.sqrt(Math.min(t,1)) + Math.max(0,t-1)*0.28;
    const yaw = 0.27 + 1.35*t;
    const target = new Vector3(-7,5,-3).multiplyScalar(1-t).applyQuaternion(site.quaternion).add(site.position);
    camera.up.set(0,1,0).applyQuaternion(site.quaternion);
    camera.position.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(distance).applyQuaternion(site.quaternion).add(target);
    camera.lookAt(target);
    camera.near = Math.max(0.5,distance*0.01);
    camera.fov = 44;
    camera.updateProjectionMatrix();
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

  private place(view: readonly number[]): void {
    const [x, y, altitude, tx, ty] = view;
    const point = (a: number, b: number) => new Vector3(a, b, Math.sqrt(600 ** 2 - a ** 2 - b ** 2)).multiplyScalar(1000);
    const camera = this.engine.camera;
    camera.position.copy(point(x, y)).setLength(RADIUS + altitude * 1000);
    this.forest?.updateDistance(camera.position);
    this.harbour?.updateDistance(camera.position);
    const base = this.base();
    if (base && view === views.Base) {
      camera.up.copy(base.upAxis);
      const centre = base.upAxis.clone().multiplyScalar(RADIUS + base.grade.heightM);
      camera.position.set(102, 96, 144).applyQuaternion(base.quaternion).add(centre);
      camera.lookAt(centre);
    } else if (this.generated && view === views.Globe) {
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
    } else if (this.region && view === views.Region) {
      camera.up.copy(this.region).normalize();
      const south = new Vector3(0, -1, 0).projectOnPlane(camera.up).normalize();
      camera.position.copy(this.region).addScaledVector(south, 30000).setLength(RADIUS + altitude * 1000);
      camera.lookAt(this.region);
    } else {
      camera.up.copy(camera.position).normalize();
      camera.lookAt(point(tx, ty));
    }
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
