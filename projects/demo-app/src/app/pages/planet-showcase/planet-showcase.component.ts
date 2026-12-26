import { TestRunnerComponent, describeRendererGpu, type TestRunAdapter, type TestContext } from 'triangular-engine/testing';
import { flightSuites, measureFlight, type Flight } from './inhabited-tests';
import { morphSuites, type MorphCase } from './morph-tests';
import { Inhabited, LandUse } from './inhabited';
import { parallelWorld } from './parallel-world';
import { readPlanet, savePlanet, worldKey } from './planet-cache';
import type { SettlementMap } from './settled-world';
import { RoadTrip } from './road-trip';
import { position } from './settlements';
import { miniatureScale } from './valley-layout';
import { Matrix4 } from 'three';
import { Valley } from './valley';
import { ValleyFloor } from './valley-floor';
import { modes as detailModes, valleySite, type DetailMode } from './valley-layout';
import { BayClipmap } from './bay-clipmap';
import { findOutpost, type Outpost } from './outpost';
import { uniform } from 'three/tsl';
import { CloudShade } from './cloud-shade';
import { CLOUD_HEIGHT, CloudFlight, WEATHER_SCALE, WEATHER_DRIFT } from './cloud-flight';
import { crossingCentre, frameAtlas, shareShoreline, wrapLongitude } from './world-atlas';
import { AtlasAir } from './atlas-air';
import { advanceHour, eveningHour, WorldSun } from './world-sun';
import { CellBorders } from './borders';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, isDevMode, signal, viewChild } from '@angular/core';
import { AmbientLight, DirectionalLight, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { EngineModule, EngineService } from 'triangular-engine';
import { PlanetCloudsComponent } from 'triangular-engine/cloud-volumes';
import { PlanetAtmosphereComponent } from 'triangular-engine/atmosphere';
import { PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, TerrainPlanetMaterial } from 'triangular-engine/lod-surface';
import { POLE_FAN_DEFAULT_RAYS, TERRAIN_DEFAULTS, cellPlanetWorld, cellPlanetFor, texelPoint, type BakedHeights, type BakeClient, type LodSelector, type Vec3 } from 'triangular-engine/lod-surface/core';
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
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-planet-showcase',
  imports: [TestRunnerComponent, EngineModule, PlanetComponent, PlanetSurfaceDetailComponent, PlanetTerrainComponent, PlanetAtmosphereComponent, PlanetCloudsComponent],
  providers: [EngineService.provide({ showFPS: true, gpuTiming: true, preferredRenderer: 'webgpu',
    syncChangeDetection: 'perFrame',
    webGpuRendererParameters: { antialias: false, trackTimestamp: true, reversedDepthBuffer: true } })],
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <planet #body [morph]="morph()" [projectionCentre]="centre()" [radius]="radius" [sunDirection]="sun" [world]="world" [bake]="bake">
        @if (preview() || body.heights()) {
          <planetTerrain #land [grade]="valley()?.grade ?? base()?.grade" [detailNoise]="0" [cellPixels]="atlasPixels()" />
        }
        <planetSurfaceDetail [surface]="surfaces()[0]" [layers]="layers" />
        @if (!populated) {
          <planetAtmosphere [haze]="false" preset="earth" [surfaces]="surfaces()"
            [sunDirection]="fresh.lightDirection.value" />
        }
        <planetClouds [layered]="layered()" [enabled]="clouds() && morph() < 1" [altitude]="cloudHeight" [scale]="weatherScale" [coverage]="0.395 * (1 - morph())" [softness]="0.21" [drift]="weatherDrift" />
      </planet>
      @if (mode() !== 'Off' && ready()) {
        <planetTerrain #sea [radius]="radius" [planetMorph]="body.morphUniforms" [detailNoise]="0"
          [sunDirection]="sun" [cellPixels]="atlasPixels()" [leafCap]="waterLeafCap" [horizonCull]="true"
          [heights]="$safeNavigationMigration(rig()?.heights)" [material]="rig()?.material ?? fresh" />
      }
      <ng-template portalTarget="overlay" lane="bottomStart">
        <section [attr.inert]="busy() ? true : null">
          @if (populated) {
            <strong>Earth {{ world.seed }}</strong>
            @if (population(); as worldMap) {
              · {{ worldMap.sites.length*2 }} towns · {{ worldMap.costs['links'] }} routes · {{ worldMap.costs['trees'] }} trees
              {{ worldMap.costs['cached'] ? '· cached' : '' }}
              @if (worldMap.sites.length) {
                <div>
                  <button (click)="moveSite(-1)">‹</button> Crossing {{ focus()+1 }}
                  <button (click)="moveSite(1)">›</button>
                  @if (centre()) {
                    <button (click)="seek(zoom())">Exit atlas</button>
                    <button (click)="animateMap(0)" [attr.aria-pressed]="morph()===0">Sphere</button>
                    <input type="range" aria-label="Projection" min="0" max="1" step="0.005" [value]="morph()"
                      (input)="scrubMap(+$any($event.target).value)" />
                    <button (click)="animateMap(1)" [attr.aria-pressed]="morph()===1">Flat map</button>
                  } @else {
                  <button (click)="trip=undefined; tourStart = now()">Fly</button>
                  @if (worldMap.layout.roads.length) {
                    <button (click)="travel()">Follow road</button>
                  }
                  <button (click)="seek(0)">Bridge</button>
                  <button (click)="seek(0.32)">Towns</button>
                  <button (click)="seek(0.68)">Region</button>
                  <button (click)="dusk()">Dusk</button>
                  <button (click)="seek(1)">Globe</button>
                  <button (click)="openAtlas()">Atlas</button>
                  }
                </div>
                @if (centre(); as origin) {
                  <div>
                    <label>Longitude <input aria-label="Longitude" type="range" min="-180" max="180" step="0.1"
                      [value]="origin.lonDeg" (input)="pan(+$any($event.target).value)" /></label>
                    <button (click)="rotateMap(120)">East 120°</button>
                    <button (click)="home()">Centre crossing</button>
                  </div>
                  <button (click)="magnification.set(magnification()===1 ? 5 : 1)">{{magnification()===1 ? 'Zoom in' : 'Fit map'}}</button>
                  <label>Zoom <input aria-label="Atlas zoom" type="range" min="1" max="8" step="0.05"
                    [value]="magnification()" (input)="magnification.set(+$any($event.target).value)" /></label>
                } @else {
                <input aria-label="Distance" type="range" min="0" max="1" step="0.001" [value]="zoom()"
                       (input)="seek(+$any($event.target).value)" />
                }
                <div class="sun">
                  <button [attr.aria-pressed]="atmosphere()" (click)="toggleAir()">Atmosphere</button>
                  @if (atmosphere()) {
                    <label>Scatter {{ strength().toFixed(1) }}×
                      <input type="range" aria-label="Scattering strength" min="0" max="3" step="0.1"
                        [value]="strength()" (input)="strength.set(+$any($event.target).value)" />
                    </label>
                  }
                  <button [attr.aria-pressed]="cycle()" (click)="toggleCycle()">Day / night</button>
                  @if (cycle()) {
                    <button (click)="toggleClock()">{{running() ? 'Pause' : 'Play'}}</button>
                    <label><input aria-label="Solar time" type="range" min="0" max="23.99" step="0.01"
                      [value]="hour()" (input)="setHour(+$any($event.target).value)" />
                      {{clock()}} UTC</label>
                  }
                </div>
                <div class="tiles">Tiles
                  @for (mode of tileModes; track mode) {
                    <button [attr.aria-pressed]="tiles()===mode" (click)="setTiles(mode)">{{mode}}</button>
                  }
                </div>
              } @else { <span>No suitable crossing</span> }
            } @else { Building terrain… }
            @for (seed of seeds; track seed) {
              <button [attr.aria-pressed]="world.seed===seed" (click)="loadWorld(seed)">{{seed}}</button>
            }
          } @else if (trial) {
            <strong>{{ connected ? 'River towns' : miniature ? 'Miniature' : 'First valley' }}</strong> · {{ valleyReady() ? miniature ? (zoom() === 1 ? 'Globe' : (1440000/distance()).toFixed(1) + '×') : (distance() >= 10000 ? (distance()/1000).toFixed(0) + ' km' : distance() + ' m') : ready() ? valley() ? 'Preparing terrain…' : 'No dry site found' : 'Finding dry land…' }}
            @if (valleyReady()) {
              <div>
                @for (m of details; track m) {
                  <button [attr.aria-pressed]="detail() === m" (click)="detail.set(m)">{{m}}</button>
                }
                @if (connected) { <button (click)="followRoad()">Follow road</button> }
              </div>
              <div>
                <button (click)="flyValley()">Fly</button>
                <input aria-label="Distance" type="range" min="0" max="1" step="0.001" [value]="zoom()"
                  (input)="seek(+$any($event.target).value)" />
                <button (click)="seek(0)">{{ connected ? 'Bridge' : 'Street' }}</button>
                <button (click)="seek(villageZoom)">{{ connected ? 'Towns' : 'Village' }}</button>
                @if (miniature) { <button (click)="seek(0.57)">Region</button> }
                <button (click)="seek(1)">{{ miniature ? 'Globe' : 'High' }}</button>
              </div>
            }
            <div>
              @if (!miniature) { <button [disabled]="!valleyReady()" (click)="flyValley(true)">From orbit</button> }
              <a [href]="'?seed=' + world.seed + '&detail=valley' + (miniature ? '&scale=real' : '')">{{ miniature ? 'Original scale' : 'Miniature' }}</a> ·
              <a href="?seed=3">Exit valley</a>
            </div>
          } @else {
          <strong>{{ generated ? 'Generated Earth' : 'Caldera Bay' }}</strong> · {{ ready() ? 'Seed ' + world.seed : 'Building shoreline…' }}
          <button [attr.aria-pressed]="rings()" (click)="rings.set(!rings())">Clipmap {{ activeRings() ? 'active' : rings() ? 'standby' : 'off' }}</button>
          @if (!generated && !testing && dev) { <a href="?testSuite=bay-morph&amp;testVersion=1">Tests</a> }
          <a href="?seed=3&amp;detail=valley">First valley</a> · <a href="?seed=3&amp;detail=world">Settlements</a>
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
            @if (populated) {
              <tri-test-runner [suites]="flights" [adapter]="flightAdapter" [available]="testReady()"
                [allowAutoStart]="true" (progressChange)="busy.set(!!$event)" (completed)="result = $event" />
            } @else {
              <tri-test-runner [suites]="suites" [adapter]="adapter" [available]="testReady()"
                [allowAutoStart]="true" (progressChange)="busy.set(!!$event)" (completed)="result = $event" />
            }
          </aside>
        </ng-template>
      }
    </scene>
  `,
  styles: `
    aside { max-height:90vh; overflow:auto } a { color:#86e6d6 }
    section { pointer-events:auto; color:#d2e7ec; font:13px system-ui; padding:14px; background:#071820de; border-radius:14px }
    .tiles { display:inline-block; margin:6px 12px 6px 0 }
    .sun { display:flex; flex-wrap:wrap; align-items:center; gap:4px; font-variant-numeric:tabular-nums }
    input { vertical-align:middle; accent-color:#86e6d6 }
    strong { color:white; font-size:17px } div { margin-top:9px }
    button { cursor:pointer; margin-left:5px; border:0; padding:6px 9px; border-radius:7px; background:#23404d; color:white }
    button:hover, button[aria-pressed=true] { background:#86e6d6; color:#072836 }
  `,
})
export class PlanetShowcaseComponent {
  private readonly engine = inject(EngineService);
  readonly rings = signal(new URLSearchParams(location.search).get('terrain') === 'clipmap');
  readonly activeRings = signal(false);
  private releaseShoreline?: () => void;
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
  private readonly sea = viewChild<PlanetTerrainComponent>('sea');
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
  readonly startup = { component: performance.now(), cellsMs: cellPlanetWorld(this.world).buildMs,
    cells: performance.now(), atlas: 0, bake: 0, readMs: 0, workerMs: 0, workerCellsMs: 0, heightsMs: 0,
    shapeMs: 0, ready: 0, rendered: 0, combined: 0 };
  private readonly atlas = (() => {
    const atlas = biomeMap(this.world);
    this.startup.atlas = performance.now();
    return atlas;
  })();
  readonly populated = this.generated && new URLSearchParams(location.search).get('detail')==='world';
  readonly waterLeafCap = this.populated ? TERRAIN_DEFAULTS.leafCap : this.tier.leafCap;
  private readonly borders = new CellBorders(this.world, this.atlas.ids, this.populated);
  private readonly sky = viewChild.required(PlanetCloudsComponent);
  readonly air = viewChild(PlanetAtmosphereComponent);
  readonly shadows = signal(true);
  private readonly shade = new CloudShade(() => this.sky().shell());
  readonly sunlight = this.populated ? new WorldSun() : undefined;
  private readonly halo = this.sunlight && new AtlasAir(this.sunlight);
  readonly fresh = new ShelfWater(this.sun, this.borders, this.shade, !this.generated, this.atlas.ice, this.sunlight);
  readonly atmosphere = signal(true);
  readonly strength = signal(1);
  readonly cycle = signal(false);
  readonly running = signal(false);
  readonly hour = signal(15);
  readonly clock = computed(() => {
    const minutes=Math.floor(this.hour()*60);
    return String(Math.floor(minutes/60)).padStart(2,'0') + ':' + String(minutes%60).padStart(2,'0');
  });
  private lastSunTick=0;

  toggleAir() { this.atmosphere.update(value=>!value); }

  toggleCycle() {
    this.cycle.update(value=>!value);
    this.running.set(this.cycle());
    this.lastSunTick=performance.now();
  }

  toggleClock() {
    this.running.update(value=>!value);
    this.lastSunTick=performance.now();
  }

  setHour(value:number) {
    this.running.set(false);
    this.hour.set(value);
  }
  private readonly bay = this.generated ? undefined : { floor: new ForestFloor(), paving: new TownFloor() };
  private readonly canopyEnabled = this.bay?.floor.enabled ?? uniform(1);
  private readonly pad = uniform(new Vector4(0, 0, 0, 0));
  // A cache hit used to compile a disposable flat surface before the real one.
  // Only show that preview during a long cold bake or in the other demos.
  private readonly serial = isDevMode() && new URLSearchParams(location.search).get('startup') === 'serial';
  readonly preview = signal(!this.populated || this.serial);
  private readonly generation = new AbortController();
  readonly population = signal<Inhabited|undefined>(undefined);
  readonly focus = signal(0);
  readonly now = () => performance.now();
  tourStart?:number;
  trip?:RoadTrip;
  private routeIndex=0;
  private readonly landUse = this.populated ? new LandUse() : undefined;
  private drainage?:{baked:BakedHeights;rivers:Uint8Array;worldMs:number};
  readonly trial = this.generated && new URLSearchParams(location.search).get('detail') === 'valley';
  readonly valleyReady = signal(false);
  readonly valley = signal<Valley | undefined>(undefined);
  readonly details = detailModes;
  readonly detail = signal<DetailMode>('Auto');
  readonly miniature = this.trial && new URLSearchParams(location.search).get('scale') !== 'real';
  readonly connected = this.miniature && this.world.seed===3 && new URLSearchParams(location.search).get('layout') !== 'single';
  readonly villageZoom = this.miniature ? 0.29 : 0.26;
  readonly zoom = signal(this.villageZoom);
  readonly distance = signal(0);
  private readonly floor = this.trial && !new URLSearchParams(location.search).has('bare') ? new ValleyFloor(this.miniature,this.connected) : undefined;
  readonly layers = inletLayers(this.fresh, this.canopyEnabled, this.bay, this.atlas.map, this.generated && !this.trial && !this.populated ? this.pad : undefined, this.floor,this.landUse);
  readonly rig = signal<ReturnType<typeof createWaterLodSpikeSphereScene> | undefined>(undefined);
  readonly names: View[] = this.generated ? ['Globe', 'Cells', 'Region', 'Dusk'] : Object.keys(views).filter(v => v !== 'Base') as View[];
  readonly modes: Water[] = ['Off', 'Existing', 'Fresh'];
  readonly mode = signal<Water>('Fresh');
  readonly pose = signal<View>('Bay');
  readonly trees = signal(true);
  readonly clouds = signal(!this.trial && !this.populated);
  readonly layered = signal(true);
  readonly cloudHeight = CLOUD_HEIGHT;
  readonly weatherScale = WEATHER_SCALE;
  readonly weatherDrift = WEATHER_DRIFT;
  readonly volume = signal(true);
  private readonly band = new CloudFlight(() => this.sky().shell(), new Vector3(...this.sun));
  private readonly limb = makeLimb(new Vector3(...this.sun),this.sunlight);

  readonly tileModes = ['Off','Voronoi','Hex'] as const;
  readonly tiles = signal<typeof this.tileModes[number]>('Off');
  readonly centre = signal<ReturnType<typeof crossingCentre> | null>(null);
  readonly magnification = signal(1);
  // The atlas paint and borders are per fragment. Limit the geometry work at
  // close zoom without swapping density when a pan or a fold starts or ends.
  readonly atlasPixels = computed(() => {
    const zoom = this.centre() ? this.magnification() : 1;
    return zoom >= 7 ? 8 : zoom >= 4 ? 6 : this.tier.cellPixels;
  });
  private animation?: { last:number; elapsed:number; duration:number; from:number; to:number; turn:boolean };

  setTiles(mode: typeof this.tileModes[number]) {
    if ((this.tiles()==='Hex') !== (mode==='Hex')) this.borders.useGrid(mode==='Hex');
    this.tiles.set(mode);
    this.borders.enabled.value = Number(mode!=='Off');
  }

  openAtlas() {
    this.trip = this.tourStart = this.animation = undefined;
    const site = this.population()!.sites[this.focus()];
    this.borders.marker.value.copy(site.origin).normalize();
    this.centre.set(crossingCentre(site.origin));
    this.magnification.set(1);
  }

  pan(lonDeg:number) {
    this.animation = undefined;
    this.centre.set({...this.centre()!,lonDeg});
  }

  home() {
    const target = crossingCentre(this.population()!.sites[this.focus()].origin);
    this.rotateMap(wrapLongitude(target.lonDeg-this.centre()!.lonDeg));
  }

  rotateMap(delta:number) {
    const from = this.centre()!.lonDeg;
    this.animation = {last:performance.now(),elapsed:0,duration:2600,from,to:from+delta,turn:true};
  }

  scrubMap(amount:number) {
    this.animation = undefined;
    this.morph.set(amount);
  }

  animateMap(to:number) {
    this.animation = {last:performance.now(),elapsed:0,duration:3600,from:this.morph(),to,turn:false};
  }

  // The camera always faces the projection centre. Select around its unbent
  // position at every zoom. Keep the same patches and fan policy through a stop.
  private atlasQuality(active:boolean) {
    const ground = this.land()?.terrain();
    const water = this.sea()?.terrain();
    const shared = ground && water && !this.rings() && !this.activeRings();
    if (!shared || ground.selector !== water.selector) {
      this.releaseShoreline?.();
      this.releaseShoreline = shared ? shareShoreline(ground,water) : undefined;
    }
    for (const layer of [ground,water]) {
      if (!layer) continue;
      layer.setMorphMetric(!shared && !active && !(layer===ground && this.activeRings()));
      layer.surface.setPoleFanRays(active ? 64 : POLE_FAN_DEFAULT_RAYS);
    }
  }

  private advanceAtlas() {
    const move = this.animation;
    if (move) {
      const now = performance.now();
      // A cold pipeline or suspended tab must not skip a section of the bend.
      move.elapsed += Math.min(now - move.last, 1000/30);
      move.last = now;
      const t = Math.min(1,move.elapsed/move.duration);
      const value = move.from+(move.to-move.from)*t*t*(3-2*t);
      if (move.turn) {
        this.centre.set({...this.centre()!,lonDeg:wrapLongitude(value)});
      }
      else this.morph.set(t===1 ? move.to : value);
      if (t===1) this.animation = undefined;
    }
  }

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
    const trace = this.startup;
    trace.bake = started;
    const count=48, density=1;
    const key=this.populated ? worldKey(args,this.world.seed,this.sun,count,density) : undefined;
    const cached = key ? await readPlanet(key) : undefined;
    const read = performance.now();
    trace.readMs = read-started;
    this.generation.signal.throwIfAborted();
    if (!cached) this.preview.set(true);
    const parallel = !this.serial && !cached && this.populated && args[2] && typeof Worker !== 'undefined'
      ? await parallelWorld(args[1],args[2],this.sun,count,density,this.generation.signal).catch(error => {
        this.generation.signal.throwIfAborted();
        console.warn('Parallel generation unavailable. Retrying with the standard baker.',error);
        return undefined;
      }) : undefined;
    const prepared = cached ?? parallel;
    const result=prepared?.terrain ?? await bakeInWorker(...args);
    const shaped = performance.now();
    trace.workerMs = shaped-read;
    trace.workerCellsMs = 'worldBuildMs' in result ? result.worldBuildMs ?? 0 : 0;
    trace.heightsMs = parallel?.costs.sampleMs ?? result.baked.bakeMsPerFace.reduce((a,b)=>a+b,0);
    const { terrain: baked, rivers } = prepared ? {terrain:result.baked,rivers:prepared.rivers}
      : shapeEarth(result.baked, !this.generated);
    trace.shapeMs = parallel?.costs.shapeMs ?? performance.now()-shaped;
    // A cache hit can beat WebGPU startup. Texture upload needs an initialized backend.
    const renderer=this.engine.renderer;
    if (this.populated && !this.destroyRef.destroyed && 'init' in renderer) await renderer.init();
    if (!this.destroyRef.destroyed) {
      this.fresh.setFloor(baked, rivers);
      if (this.populated) {
        this.drainage = {baked,rivers,worldMs:performance.now()-started};
        this.populate(count,density,prepared?.map);
        const map=this.population()!;
        if (parallel) Object.assign(map.costs,parallel.costs,{cached:0});
        const saving=performance.now();
        if (key && !cached) {
          map.costs['savedBytes']=await savePlanet(key,{...result,baked},rivers,map.layout);
          map.costs['saveMs']=performance.now()-saving;
        }
        map.costs['readyMs']=performance.now()-started;
      } else if (this.trial) {
        const search = performance.now();
        const site = valleySite(baked,rivers,this.sun,this.miniature);
        const found = performance.now();
        this.valley()?.release();
        const valley = site && new Valley(site,this.world.seed,this.sun,this.floor,this.miniature,
          this.connected ? {baked,rivers} : undefined);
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
      this.startup.ready = performance.now();
      this.ready.set(true);
    }
    return { ...result, baked };
  };
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => this.generation.abort());
    if (this.populated) {
      const sunlight=this.sunlight!;
      effect(() => {
        this.surfaces()[0]?.setLightingStage({id:'inhabitedSun',stage:sunlight.land});
      });
      effect(() => {
        for (const terrain of [this.land()?.terrain(),this.sea()?.terrain()]) {
          const cap = terrain?.surface.poleFanMesh?.material;
          const up = terrain?.surface.poleFanDirection;
          if (up && cap instanceof MeshBasicNodeMaterial) {
            cap.colorNode = sunlight.polarSurface(up, this.fresh, this.atlas.map);
            cap.needsUpdate = true;
          }
        }
      });
      const first = this.engine.renderComplete$.subscribe(() => {
        const land = this.land()?.terrain();
        if (!this.valleyReady() || !this.population()?.visible || !land?.object.visible ||
            land.settings.heights.id !== 'cell-planet' || !land.stats.drawn) return;
        if (!this.startup.rendered) this.startup.rendered = performance.now();
        const sea = this.sea()?.terrain();
        if (this.mode()==='Off' || (sea?.object.visible && sea.stats.drawn)) {
          this.startup.combined = performance.now();
          first.unsubscribe();
        }
      });
      this.destroyRef.onDestroy(() => first.unsubscribe());
    }
    if (this.testing) {
      // The bake marks ready before the first land upload. Let outstanding startup
      // timestamp queries drain before the runner switches materials and camera.
      let populatedFrames = 0;
      const renders = this.engine.renderComplete$.subscribe(() => {
        this.renderCount++;
        const canvas = this.engine.renderer.domElement;
        if (this.testReady()) return;
        if (this.ready() && (!this.populated || this.startup.combined) && this.land()?.terrain()?.stats.drawn && canvas.isConnected && canvas.clientWidth && canvas.clientHeight) {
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
    const worldSun = light.position.clone();
    const ambient = new AmbientLight(0xbad6ff, 0.68);
    this.engine.scene.add(this.limb, light, light.target, ambient);
    if (this.halo) this.engine.scene.add(this.halo.mesh);
    if (this.trial || this.populated) this.syncShade();
    this.go(this.generated ? 'Globe' : 'Bay');
    this.engine.scene.add(this.band.mesh);
    // Commit the planet inputs (shared by land and sea) before positioning
    // the camera. The terrain selectors consume that camera in beforeRender.
    const advance = this.engine.postTick$.subscribe(() => {
      this.advanceAtlas();
      if(this.running()) {
        const now=performance.now();
        this.hour.set(advanceHour(this.hour(),now-this.lastSunTick));
        this.lastSunTick=now;
      }
    });
    const aim = this.engine.lateUpdate$.subscribe(() => {
      const sun=this.sunlight;
      if (!sun || !this.halo) return;
      sun.setTime(this.hour(),this.cycle());
      if (!this.cycle()) sun.direction.value.copy(worldSun).normalize();
      light.position.copy(sun.direction.value);
      sun.density.value=this.strength();
      sun.air.value=Number(this.atmosphere());
      sun.bend.value=this.morph();
      const site=this.population()?.sites[this.focus()];
      const elevation=site ? sun.elevationAt(site.origin) : 1;
      const daylight=Math.max(0,Math.min(1,(elevation+0.12)*4));
      ambient.intensity=0.15+0.53*daylight;
      light.intensity=3*daylight;
      const centre = this.centre();
      this.limb.visible=!centre && this.atmosphere();
      this.halo.mesh.visible=false;
      // Rejoin after either terrain reconfigures, including zoom thresholds.
      this.atlasQuality(!!centre);
      if (centre && this.engine.camera instanceof PerspectiveCamera) {
        const map=frameAtlas(this.engine.camera, centre, this.morph(), this.magnification());
        sun.forward.value.fromArray(map.basis.forward);
        if (this.atmosphere()) this.halo.update(this.engine.camera,map);
      }
    });
    const frame = this.engine.beforeRender$.subscribe(() => {
      this.chooseTerrain();
      const population = this.population();
      if (this.ready() && population && this.engine.camera instanceof PerspectiveCamera) {
        const land = this.land()?.terrain();
        if (this.centre()) {
          // Keep the painted roads, fields, roofs and forests on the ground through the bend.
          population.visible = this.morph()===0 && !!land?.object.visible;
          if (population.visible) population.update(this.engine.camera,this.engine.renderer.domElement.height);
          return;
        }
        population.visible = !!land?.object.visible && land.settings.heights.id === 'cell-planet';
        if (!population.visible) return;
        if (!this.valleyReady()) {
          this.seek(0.68);
          this.valleyReady.set(true);
        }
        if (this.trip) {
          const t=Math.min(1,(performance.now()-this.trip.start)/14500);
          this.routePose(t);
          if (t===1) this.trip=undefined;
        } else if (this.tourStart!==undefined) {
          const t = Math.min(1,(performance.now()-this.tourStart)/18000);
          this.worldPose(0.5+0.5*Math.cos(2*Math.PI*t));
          if (t===1) this.tourStart=undefined;
        }
        population.update(this.engine.camera,this.engine.renderer.domElement.height);
      }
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
        if (this.roadStart !== undefined) {
          const t = Math.min(1,(performance.now()-this.roadStart)/14000);
          this.valleyPose(0,0.5-0.5*Math.cos(Math.PI*t));
          if (t>=1) this.roadStart = undefined;
        } else if (this.flightStart !== undefined) {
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
      advance.unsubscribe();
      aim.unsubscribe();
      frame.unsubscribe();
      this.base()?.release();
      this.valley()?.release();
      this.floor?.dispose();
      this.population()?.release();
      this.landUse?.map.dispose();
      this.landUse?.close.map.dispose();
      this.band.dispose();
      cancelAnimationFrame(this.flight);
      this.rig()?.dispose();
      this.forest?.release();
      this.harbour?.release();
      this.limb.removeFromParent();
      this.halo?.dispose();
      this.limb.geometry.dispose();
      this.limb.material.dispose();
      this.atlas.map.dispose();
      this.atlas.ice.dispose();
      this.borders.dispose();
      this.bay?.floor.map.dispose();
      this.bay?.paving.map.dispose();
      this.fresh.dispose();
    });
  }

  readonly dev = isDevMode();
  readonly testing = this.dev && (!this.generated || this.populated) && new URLSearchParams(location.search).has('testSuite');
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

  readonly flights = flightSuites(this.world.seed);
  readonly flightAdapter: TestRunAdapter<Flight, {
    rings:boolean; focus:number; zoom:number; camera:PerspectiveCamera;
  }> = {
    capture: () => {
      const camera=this.engine.camera;
      if (this.centre() || this.tiles()!=='Off') throw Error('Exit the atlas and switch tiles off before the flight test');
      if (this.cycle() || !this.atmosphere()) throw Error('Use fixed lighting and enable atmosphere for the flight test');
      if (!(camera instanceof PerspectiveCamera) || this.trip || this.tourStart!==undefined) throw Error('Stop the tour before testing');
      return {rings:this.rings(),focus:this.focus(),zoom:this.zoom(),camera:camera.clone()};
    },
    apply: ({settings}) => {
      this.testError=this.timingError='';
      if (settings.seed!==this.world.seed || this.clouds()!==settings.clouds || this.mode()!==settings.water ||
        !this.population()?.sites[settings.crossing]) throw Error('World does not match the requested flight');
      this.rings.set(settings.rings);
      if (this.focus()!==settings.crossing) this.moveSite(settings.crossing-this.focus());
      this.seek(1);
    },
    ready: async (context,{settings}) => {
      for (const t of [1,0.5,0,0.5,1]) {
        this.seek(t);
        await this.rendered(context);
      }
      if (!this.population()?.visible || this.activeRings()!==settings.rings) throw Error('Flight unavailable');
    },
    measure: ({settings},context) => {
      const body=this.land()!.terrain()!;
      return measureFlight({
        engine:this.engine, seek:t=>this.seek(t),
        selection:()=>body.selectionMs,
        visible:()=>!!body.stats.drawn && body.object.visible && !!this.sea()?.terrain()?.object.visible && !!this.population()?.visible &&
          this.activeRings()===settings.rings && !document.hidden,
        error:()=>this.testError, timingError:()=>this.timingError,
      },settings.frames,context);
    },
    restore: async (state,context) => {
      if (this.destroyRef.destroyed) return;
      this.testError='';
      this.rings.set(state.rings);
      if (this.focus()!==state.focus) this.moveSite(state.focus-this.focus());
      this.seek(state.zoom);
      if (this.engine.camera instanceof PerspectiveCamera) this.engine.camera.copy(state.camera,false);
      await this.rendered(context);
    },
    environment: () => ({...this.adapter.environment!(),seed:this.world.seed,cached:!!this.population()?.costs['cached']}),
  };

  private flightStart?: number;

  private fromOrbit = false;
  private roadStart?: number;

  followRoad(): void {
    this.flightStart = undefined;
    this.roadStart = performance.now();
  }

  flyValley(orbit = false): void {
    this.roadStart = undefined;
    this.fromOrbit = orbit;
    this.flightStart = performance.now();
  }

  populate(pairs:number,density:number,restored?:SettlementMap) {
    if (!this.drainage || !this.landUse) return;
    const {baked,rivers,worldMs} = this.drainage;
    this.population()?.release();
    this.trip=undefined;
    this.routeIndex=0;
    const map = new Inhabited(baked,rivers,this.world.seed,this.sun,this.landUse,pairs,density,restored,this.sunlight);
    map.costs['cached']=Number(!!restored);
    this.focus.set(0);
    this.population.set(map);
    map.visible = false;
    this.engine.scene.add(map);
    const renderer = this.engine.renderer;
    map.costs['worldMs'] = worldMs;
    if ('initTexture' in renderer) {
      const start = performance.now();
      renderer.initTexture(this.landUse.map);
      renderer.initTexture(this.landUse.close.map);
      map.costs['submitMs'] = performance.now()-start;
    }
  }

  travel() {
    const plan=this.population()!.layout;
    const sun=new Vector3(...this.sun);
    const score=(r:SettlementMap['roads'][number])=>Math.min(plan.sites[r.a].origin.dot(sun),plan.sites[r.b].origin.dot(sun));
    const routes=plan.roads.map((_,i)=>i).sort((a,b)=>score(plan.roads[b])-score(plan.roads[a]));
    this.tourStart=undefined;
    this.trip=new RoadTrip(plan,routes[this.routeIndex++%routes.length]);
    this.routePose(0);
    const to=this.trip.to;
    this.landUse!.prepare(plan.sites[to],to,this.world.seed,this.sun);
  }

  routePose(t:number) {
    if (!this.trip || !(this.engine.camera instanceof PerspectiveCamera)) return;
    const index=t<0.5?this.trip.from:this.trip.to;
    if (this.focus()!==index) {
      this.focus.set(index);
      this.landUse!.focus(this.population()!.sites[index],index,this.world.seed,this.sun);
    }
    this.zoom.set(0.19);
    this.trip.place(this.engine.camera,t);
  }

  moveSite(delta:number) {
    const count = this.population()?.sites.length;
    if (!count) return;
    this.focus.set((this.focus()+delta+count)%count);
    this.landUse!.focus(this.population()!.sites[this.focus()],this.focus(),this.world.seed,this.sun);
    if (this.centre()) this.openAtlas();
    else this.seek(this.zoom());
  }

  /** A grazing view across the curved shadow. Scrub the clock to move
   * the sunset without moving the camera or the selected crossing. */
  dusk() {
    const camera = this.engine.camera, site = this.population()?.sites[this.focus()];
    if (!site || !(camera instanceof PerspectiveCamera) || !this.sunlight) return;
    this.seek(0.32);
    const up = site.origin.clone().normalize(), altitude = 12500;
    this.cycle.set(true);
    this.setHour(eveningHour(up, altitude));
    this.sunlight.setTime(this.hour());
    const west = this.sunlight.direction.value.clone().projectOnPlane(up).normalize();
    camera.position.copy(up).multiplyScalar(RADIUS + altitude);
    camera.up.copy(up);
    camera.lookAt(camera.position.clone().add(west).addScaledVector(up, -0.24));
    camera.near = 50;
    camera.fov = 47;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private worldPose(t:number) {
    const site = this.population()?.sites[this.focus()], camera = this.engine.camera;
    if (!site || !(camera instanceof PerspectiveCamera)) return;
    this.zoom.set(t);
    const distance = 90*miniatureScale*Math.pow(1440000/(90*miniatureScale),t);
    const pitch = 0.56+0.94*t, yaw = 0.12+0.39*t+1.1*t**4;
    const up = site.origin.clone().normalize();
    const frame = new Matrix4().makeBasis(site.east,up,site.south);
    const target = position(site,site.features[0].x*(1-t),0).addScaledVector(up,5*miniatureScale*(1-t));
    camera.up.copy(up);
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .applyMatrix4(frame).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.near = distance*0.01;
    camera.fov = 44;
    camera.updateProjectionMatrix();
  }

  seek(t: number): void {
    if (this.populated) {
      if (this.centre()) {
        this.animation = undefined;
        this.centre.set(null);
        this.borders.marker.value.setScalar(0);
        this.morph.set(0);
      }
      this.tourStart = undefined;
      this.trip=undefined;
      this.worldPose(t);
      return;
    }
    this.flightStart = undefined;
    this.roadStart = undefined;
    this.valleyPose(t);
  }

  private valleyPose(t: number, road?:number): void {
    const camera = this.engine.camera, site = this.valley();
    if (!site || !(camera instanceof PerspectiveCamera)) return;
    this.zoom.set(Math.min(1,t));
    const distance = this.miniature ? 90*site.unit * Math.pow(1440000/(90*site.unit),t) : 36 * Math.pow(200,t);
    this.distance.set(Math.round(distance));
    let pitch = this.miniature ? 0.54 + 0.99*t : 0.43 + 0.82 * Math.sqrt(Math.min(t,1)) + Math.max(0,t-1)*0.28;
    let yaw = this.miniature ? 0.42 + 0.55*t + 2*t**4 : 0.27 + 1.35*t;
    const target = this.miniature ? new Vector3(-8,18,-3) : new Vector3(-7,5,-3);
    if (road!==undefined) {
      // Turn inwards at the ends to see both hall entrances.
      yaw = 0.52-road;
      pitch = 0.59 + 0.23*Math.sin(Math.PI*road);
      target.set(-65+138*road,10+5*Math.cos(Math.PI*road)**2,9-6*road);
    } else if (this.connected) {
      yaw = 0.14 + 0.32*t + 2.51*t**4;
      target.set(-15*(1-t)**5,6,8);
    }
    target.multiplyScalar(site.unit*Math.max(0,1-t)).applyQuaternion(site.quaternion).add(site.position);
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
