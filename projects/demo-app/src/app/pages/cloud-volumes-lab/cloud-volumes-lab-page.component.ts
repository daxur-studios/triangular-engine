import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject, isDevMode, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { uniform } from 'three/tsl';
import { Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, SphereGeometry, TorusKnotGeometry, Vector3 } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { SliderComponent } from '@daxur-studios/ui';
import { TestRunnerComponent, describeRendererGpu, type TestContext, type TestObservation, type TestProgress, type TestRunAdapter, type TestScenario } from 'triangular-engine/testing';
import { CLOUD_TEST_DEFAULTS, CLOUD_TEST_HISTORY, type CloudTestSettings } from './cloud-tests';
import {
  AtmosphereBackdrop,
  AtmosphereGpuModel,
  AtmosphereSkyViewLut,
  PlanetAtmosphereBinding,
  bakeAtmosphereLuts,
  createAtmospherePreset,
  sampleIrradianceLut,
  sunTransmittanceFromLut,
  type PhysicalAtmosphereProfile,
} from 'triangular-engine/atmosphere';
import { CloudVolume, CloudVolumeAtmosphereLighting, CloudVolumeBakeScheduler, CloudVolumeScreenPass } from 'triangular-engine/cloud-volumes';
import { GpuTimer } from './gpu-timer';
import { CloudNoiseShell } from './cloud-noise-shell';
import { placeOnBentPlanet } from './bent-volume-pose';
import { CLOUD_SHELL_LAB } from './cloud-noise-shell-density';
import { installCloudReplayProbe } from './cloud-replay-probe';

/**
 * Plan 051 Phases 0-1: the cloud-volumes test bench on a plain sphere planet (no atmosphere yet).
 *
 * One 128^3 noise CloudVolume floats above the planet. The page reads GPU milliseconds from timestamp queries
 * (never frame rate: a monitor cap hides headroom), with the clouds on or off, at five camera presets.
 * `?forceWebGL` runs the same renderer on its WebGL2 fallback. Drag to look, W A S D Q E to fly (Shift = fast).
 */
const query = new URLSearchParams(globalThis.location?.search ?? '');
const FORCE_WEBGL = query.has('forceWebGL') || query.get('backend') === 'webgl2';
const REPLAY_PROBE = isDevMode() && query.get('cloudReplay') === 'u0';

const PLANET_RADIUS = 2000;
const VOLUME_CENTER = new Vector3(0, PLANET_RADIUS + 250, 0);
const VOLUME_SIZE = new Vector3(600, 200, 600);

type CloudMode = 'mesh' | 'pass' | 'pass-full' | 'proxy';

interface CameraPreset {
  readonly label: string;
  /** Offset from the volume centre. */
  readonly offset?: readonly [number, number, number];
  /** Look-at point, offset from the volume centre. */
  readonly target?: readonly [number, number, number];
  /** Alternative to offset/target: a point on the great circle the extra volumes sit on, looking along it. */
  readonly arc?: { readonly s: number; readonly altitude: number; readonly pitchDeg: number };
}

const PRESETS: readonly CameraPreset[] = [
  { label: 'outside', offset: [0, 120, 1300], target: [0, 0, 0] },
  { label: 'edge', offset: [0, 0, 330], target: [0, 0, 0] },
  { label: 'inside', offset: [60, 0, 40], target: [-120, 10, -300] },
  { label: 'above', offset: [0, 450, 60], target: [0, 0, 0] },
  { label: 'below', offset: [0, -170, 0], target: [0, 100, 0] },
  // Arc length s in metres along the great circle through the main volume; looking ahead along it.
  { label: 'horizon', arc: { s: -1500, altitude: 200, pitchDeg: -3 } },
  { label: 'ground', arc: { s: -450, altitude: 45, pitchDeg: 1 } },
  // Whole-planet views for the 90 / 180 volume cover (offsets are from the main volume; the planet centre is 2250 m below it).
  { label: 'globe orbit', offset: [0, 1500, 6000], target: [0, -2250, 0] },
  { label: 'globe mid', offset: [0, 1400, 2200], target: [0, -300, -600] },
];
/** Volumes in the whole-planet cover: about one 600 m volume per 600 m of cloud-altitude surface (a 2 km planet). */
const GLOBE_CANDIDATES = 180;
/** A smooth hash-free 3D value in [-1, 1] over the unit sphere, for the coverage ranking. */
function coverageNoise(d: Vector3): number {
  return Math.sin(d.x * 3.1 + 1.3) * Math.sin(d.y * 2.7 + 2.1) + Math.sin(d.z * 3.4 + 0.7) * Math.cos(d.x * 2.2 - d.y * 1.9);
}
const UP = new Vector3(0, 1, 0);
/** Position and heading on the great circle (the y-z plane) at arc length `s` metres from the main volume. */
function arcPose(s: number, altitude: number): { position: Vector3; pitch: number } {
  const a = s / (PLANET_RADIUS + 250);
  const r = PLANET_RADIUS + altitude;
  return { position: new Vector3(0, Math.cos(a) * r, Math.sin(a) * r), pitch: -a };
}

interface Recording {
  readonly preset: string;
  readonly clouds: string;
  readonly backend: string;
  readonly render: string;
  readonly compute: string;
}

interface CloudTestSnapshot {
  settings: CloudTestSettings;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  cameraMode: 'fly' | 'orbit';
  orbitYaw: number;
  orbitPitch: number;
  orbitRadius: number;
  spinAngle: number;
  speed: number;
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  selector: 'app-cloud-volumes-lab-page',
  imports: [EngineModule, RouterLink, ReactiveFormsModule, SliderComponent, TestRunnerComponent],
  providers: EngineService.provide({
    showFPS: true,
    preferredRenderer: 'webgpu',
    webGpuRendererParameters: {
      forceWebGL: FORCE_WEBGL,
      antialias: false,
      trackTimestamp: true,
    },
  }),
  host: {
    class: 'flex-page',
    '(pointermove)': 'onPointerMove($event)',
  },
  template: `
    <scene />

    <aside class="panel ui-theme-hud" (pointermove)="$event.stopPropagation()">
      <a routerLink="/">← Examples</a>
      <h2>Cloud volumes lab · Plan 051</h2>
      <p class="gpu">
        GPU render {{ renderMs() }}<br />
        GPU compute {{ computeMs() }}
      </p>
      <p class="note">
        {{ backendLabel }} · density bakes {{ densityBakes() }} · light bakes {{ lightBakes() }} · camera
        {{ presetLabel() }} · clouds {{ cloudsOn() ? 'on' : 'off' }}
      </p>

      <tri-test-runner
        [suites]="testHistory" [adapter]="testAdapter" [available]="runnerReady()"
        [externalBusy]="matrixStatus() !== '' && !runnerBusy()" [allowAutoStart]="allowTestAutoStart"
        (progressChange)="onTestProgress($event)" />
      <p class="note">Keep visible/focused for timing. GPU readings include bake passes; results are diagnostic until profile/baseline validation.</p>
      @if (matrixText()) {
        <textarea class="out" readonly rows="9" [value]="matrixText()"></textarea>
        <p class="row"><button (click)="copyMatrix()">{{ copied() ? 'copied to clipboard' : 'copy results' }}</button></p>
      }
      <fieldset class="scene-controls" [disabled]="runnerBusy()">
      <details>
        <summary>Older test runs</summary>
        <p class="row">
          <button (click)="runQuick()" [disabled]="matrixStatus() !== ''">
            {{ matrixStatus() || 'A. Quick re-test: 1/4/12 volumes, all draw modes (about 2 min)' }}
          </button>
        </p>
        <p class="row">
          <button (click)="runFlyby()" [disabled]="matrixStatus() !== ''">B. Fly-by test (2 x 20 s, current setup)</button>
        </p>
        <p class="row">
          <button (click)="runIsolate()" [disabled]="matrixStatus() !== ''">
            {{ matrixStatus() || 'C. Isolating run: hidden vs visible volumes (about 1 min)' }}
          </button>
        </p>
        <p class="row">
          <button (click)="runMatrix()" [disabled]="matrixStatus() !== ''">
            {{ matrixStatus() || 'D. All camera scenarios, current setup (about 1-2 min)' }}
          </button>
        </p>
        <p class="row">
          <button (click)="runAll()" [disabled]="matrixStatus() !== ''">
            {{ matrixStatus() || 'E. Run everything, for closing a phase (about 15 min)' }}
          </button>
        </p>
      </details>

      <p class="row">
        <button (click)="setBrightPhase(!brightPhase())" [class.active]="brightPhase()">
          bright from every angle (phase floor): {{ brightPhase() ? 'on' : 'off' }}
        </button>
      </p>

      <details open>
        <summary>2 · Scene setup</summary>
        <p class="label">Camera</p>
        <p class="row">
          <button (click)="setCameraMode('fly')" [class.active]="cameraMode() === 'fly'">fly (WASD)</button>
          <button (click)="setCameraMode('orbit')" [class.active]="cameraMode() === 'orbit'">orbit the cloud</button>
        </p>
        <p class="label">Camera preset</p>
        <p class="row">
          @for (preset of presets; track preset.label) {
            <button (click)="applyPreset(preset)" [class.active]="presetLabel() === preset.label">
              {{ preset.label }}
            </button>
          }
        </p>
        <p class="label">Volumes</p>
        <p class="row">
          @for (n of volumeCounts; track n) {
            <button (click)="setVolumeCount(n)" [class.active]="volumeCount() === n">{{ n }}</button>
          }
          @for (n of globeCounts; track n) {
            <button (click)="setVolumeCount(n)" [class.active]="volumeCount() === n">{{ n }} cover</button>
          }
        </p>
        <p class="label">Planet cover (3D noise shell, no volumes)</p>
        <p class="row">
          <button (click)="setNoiseShell(true)" [class.active]="noiseShellOn()">noise shell on</button>
          <button (click)="setNoiseShell(false)" [class.active]="!noiseShellOn()">off</button>
        </p>
        <p class="label">Source (Phase 5)</p>
        <p class="row">
          @for (k of sourceKinds; track k) {
            <button (click)="setSource(k)" [class.active]="sourceKind() === k">{{ k }}</button>
          }
        </p>
        <p class="label">Noise motion (rebakes the density about every {{ noiseRefresh }} s)</p>
        <p class="row">
          @for (d of driftSpeeds; track d) {
            <button (click)="setDrift(d)" [class.active]="noiseDrift() === d">{{ d === 0 ? 'still' : d + '/s' }}</button>
          }
        </p>
        <p class="label">Clouds drawn as</p>
        <p class="row">
          <button (click)="setCloudMode('mesh')" [class.active]="cloudMode() === 'mesh'">box mesh (old, loses clouds)</button>
          <button (click)="setCloudMode('pass')" [class.active]="cloudMode() === 'pass'">screen pass x0.5</button>
          <button (click)="setCloudMode('pass-full')" [class.active]="cloudMode() === 'pass-full'">screen pass x1</button>
          <button (click)="setCloudMode('proxy')" [class.active]="cloudMode() === 'proxy'">box proxies x0.5</button>
        </p>
        <p class="label">Clouds</p>
        <p class="row">
          <button (click)="setClouds(true)" [class.active]="cloudsOn()">on</button>
          <button (click)="setClouds(false)" [class.active]="!cloudsOn()">off</button>
        </p>
      </details>

      <details>
        <summary>3 · Sun and look</summary>
        <label
          >sun elevation {{ sunElevation().toFixed(1) }}°
          <input type="range" min="-30" max="90" step="0.1" [value]="sunElevation()" (input)="setSunElevation($event)" />
        </label>
        <label
          >sun azimuth {{ sunAzimuth().toFixed(0) }}°
          <input type="range" min="-180" max="180" step="1" [value]="sunAzimuth()" (input)="setSunAzimuth($event)" />
        </label>
        <p class="row">
          <button (click)="toggleSunAnimation()" [class.active]="animateSun()">
            {{ animateSun() ? 'stop sun' : 'animate sun' }}
          </button>
        </p>
        <p class="row">
          <button (click)="setAtmosphereLighting(!atmosphereLighting())" [class.active]="atmosphereLighting()">
            atmosphere lighting: {{ atmosphereLighting() ? 'on' : 'off' }}
          </button>
          <button (click)="setSkyBackdrop(!skyBackdrop())" [class.active]="skyBackdrop()">
            sky backdrop: {{ skyBackdrop() ? 'on' : 'off' }}
          </button>
          <button (click)="setCloudHaze(!cloudHaze())" [class.active]="cloudHaze()">
            cloud haze: {{ cloudHaze() ? 'on' : 'off' }}
          </button>
        </p>
        <p class="row">
          <button (click)="setEnhancedLighting(!enhancedLighting())" [class.active]="enhancedLighting()">
            enhanced scattering + godrays: {{ enhancedLighting() ? 'on' : 'off' }}
          </button>
          <button (click)="applyBacklitSunset()">backlit sunset</button>
        </p>
        @if (enhancedLighting()) {
          <label
            >multi-scattering {{ multiScatter().toFixed(2) }}
            <input type="range" min="0" max="2" step="0.05" [value]="multiScatter()" (input)="setMultiScatter($event)" />
          </label>
          <label
            >godrays {{ godrayStrength().toFixed(2) }}
            <input type="range" min="0" max="2.5" step="0.05" [value]="godrayStrength()" (input)="setGodrayStrength($event)" />
          </label>
          <label
            >near fly-through fade {{ nearFade().toFixed(2) }}
            <input type="range" min="0" max="1" step="0.05" [value]="nearFade()" (input)="setNearFade($event)" />
          </label>
        }
        <p class="row">
          planet spin
          @for (w of warps; track w) {
            <button (click)="setSpinWarp(w)" [class.active]="spinWarp() === w">{{ w === 0 ? 'still' : w + 'x' }}</button>
          }
        </p>
        <label
          >extinction {{ extinction().toFixed(3) }} /m
          <input type="range" min="0.005" max="0.08" step="0.001" [value]="extinction()" (input)="setExtinction($event)" />
        </label>
        <label
          >fly speed {{ speed().toFixed(0) }} m/s
          <input type="range" min="10" max="600" step="10" [value]="speed()" (input)="speed.set(num($event))" />
        </label>
      </details>

      <details [open]="runnerBusy()">
        <summary>4 · Quality and bake budget</summary>
        <p class="label" data-testid="march-steps-state">March steps {{ steps() }}</p>
        <ui--slider label="March steps" [min]="8" [max]="128" [step]="8" [formControl]="stepsControl" />
        <p class="row">
          render scale
          <button (click)="setScale(1)" [class.active]="renderScale() === 1">1x</button>
          <button (click)="setScale(0.5)" [class.active]="renderScale() === 0.5">0.5x</button>
        </p>
        <p class="row">
          <button (click)="cycleBakeBudget()" [class.active]="bakeBudget() > 0">
            bake budget: {{ bakeBudget() === 0 ? 'all at once' : bakeBudget() + ' bands/frame' }}
          </button>
        </p>
      </details>

      <details>
        <summary>5 · Debug switches</summary>
        <p class="row">
          <button (click)="toggleRebake()" [class.active]="rebakeEveryFrame()">
            light rebake every frame: {{ rebakeEveryFrame() ? 'on' : 'off' }}
          </button>
          <button (click)="toggleJitter()" [class.active]="!jitterOn()">jitter off</button>
          <button (click)="toggleFetch()" [class.active]="!fetchOn()">no fetch</button>
          <button (click)="toggleHidden()" [class.active]="hiddenOn()">volumes hidden: {{ hiddenOn() ? 'on' : 'off' }}</button>
        </p>
        <p class="row">
          <button (click)="switchBackend(false)" [disabled]="!forceWebGL">WebGPU</button>
          <button (click)="switchBackend(true)" [disabled]="forceWebGL">forceWebGL</button>
        </p>
      </details>

      <details>
        <summary>6 · Manual readings</summary>
        <p class="row">
          <button (click)="record()">record this reading</button>
          <button (click)="recordings.set([])">clear</button>
        </p>
        @if (recordings().length) {
          <table class="rec">
            <tr><th>camera</th><th>clouds</th><th>backend</th><th>render</th><th>compute</th></tr>
            @for (r of recordings(); track $index) {
              <tr><td>{{ r.preset }}</td><td>{{ r.clouds }}</td><td>{{ r.backend }}</td><td>{{ r.render }}</td><td>{{ r.compute }}</td></tr>
            }
          </table>
        }
      </details>
      <p class="note">drag = look · W A S D = move · Q E = down/up · Shift = fast</p>
      </fieldset>
    </aside>
  `,
  styles: `
    .scene-controls { border: 0; padding: 0; margin: 0; min-width: 0; }
    :host {
      position: relative;
    }
    .panel {
      position: absolute;
      top: 1rem;
      left: 1rem;
      background: rgba(10, 14, 20, 0.85);
      color: #eee;
      padding: 1rem;
      border-radius: 8px;
      max-width: 360px;
      max-height: calc(100vh - 2rem);
      overflow-y: auto;
      font: 13px/1.4 system-ui;
      z-index: 20;
    }
    .panel input[type='range'] {
      width: 100%;
    }
    .panel h2 {
      margin: 0.3rem 0;
      font-size: 15px;
    }
    .panel label {
      display: block;
    }
    .row {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      margin: 0.3rem 0;
    }
    .label {
      margin: 0.5rem 0 0;
      opacity: 0.7;
    }
    .note {
      opacity: 0.6;
      margin: 0.5rem 0 0;
    }
    .gpu {
      margin: 0.6rem 0 0;
      font: 600 14px/1.5 ui-monospace, monospace;
    }
    .rec {
      width: 100%;
      font-size: 12px;
      border-collapse: collapse;
    }
    .rec td,
    .rec th {
      padding: 1px 4px;
      text-align: left;
    }
    .out {
      width: 100%;
      font: 11px/1.3 ui-monospace, monospace;
      background: #05080c;
      color: #cfe;
    }
    details {
      margin-top: 0.6rem;
      border-top: 1px solid rgba(255, 255, 255, 0.15);
      padding-top: 0.3rem;
    }
    summary {
      cursor: pointer;
      font-weight: 600;
    }
    button.big {
      width: 100%;
      padding: 0.7rem;
      background: #2a6;
      color: #fff;
      font-weight: 700;
      font-size: 14px;
    }
    button.primary {
      background: #2a6;
      color: #fff;
      font-weight: 600;
    }
    button.active {
      outline: 2px solid #6cf;
    }
  `,
})
export class CloudVolumesLabPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly testHistory = CLOUD_TEST_HISTORY;
  readonly runnerReady = signal(false);
  readonly runnerBusy = signal(false);
  readonly allowTestAutoStart = isDevMode() && !REPLAY_PROBE;
  readonly stepsControl = new FormControl(64, { nonNullable: true });
  private stepsWereDisabled = false;
  private pageDisposed = false;
  private renderedFrames = 0;
  private testEngineError = '';

  /** The reusable runner owns lifecycle; these callbacks keep all cloud/rendering knowledge in the lab. */
  readonly testAdapter: TestRunAdapter<CloudTestSettings, CloudTestSnapshot> = {
    capture: () => {
      this.testEngineError = '';
      this.keys.clear();
      return {
        settings: this.readTestSettings(), position: this.position.toArray() as [number, number, number],
        yaw: this.yaw, pitch: this.pitch, cameraMode: this.cameraMode(),
        orbitYaw: this.orbitYaw, orbitPitch: this.orbitPitch, orbitRadius: this.orbitRadius,
        spinAngle: this.spinAngle, speed: this.speed(),
      };
    },
    apply: (scenario) => this.applyTestSettings(scenario.settings),
    ready: (context) => this.waitForTestRender(context),
    measure: (scenario, context) => this.measureTestScenario(scenario, context),
    thumbnail: async (_scenario, context) => (context.repetition > 1 ? undefined : [await this.captureThumbnail(context.signal)]),
    restore: async (snapshot, context) => {
      if (this.pageDisposed) return;
      this.flyby = undefined;
      this.applyTestSettings(snapshot.settings);
      this.spinAngle = snapshot.spinAngle;
      this.applySpin();
      this.position.fromArray(snapshot.position);
      this.yaw = snapshot.yaw;
      this.pitch = snapshot.pitch;
      this.setCameraMode(snapshot.cameraMode);
      this.orbitYaw = snapshot.orbitYaw;
      this.orbitPitch = snapshot.orbitPitch;
      this.orbitRadius = snapshot.orbitRadius;
      this.speed.set(snapshot.speed);
      this.applySun();
      await this.waitForTestRender(context, false);
    },
    environment: () => ({
      backend: this.backendLabel,
      requestedBackend: FORCE_WEBGL ? 'WebGL2' : 'WebGPU',
      gpuTimingSource: 'Three.js batched whole-render timestamps; includes light/density bake passes',
      densityResolution: 128,
      uiArtifact: 'daxur-studios-ui-0.0.1-41ceb06e0f3e.tgz',
      rendererAntialias: false,
      fpsTraversal: 'scene traversal suspended during measurement through the existing FrameSampler',
      // The adapter, so a suite's `expectedGpuVendor` can be checked, and the size the cost was paid at.
      ...describeRendererGpu(this.engine.renderer as any),
      'canvas.drawingBufferWidth': (this.engine.renderer as any)?.domElement?.width ?? 0,
      'canvas.drawingBufferHeight': (this.engine.renderer as any)?.domElement?.height ?? 0,
      devicePixelRatio: globalThis.devicePixelRatio ?? 1,
    }),
  };

  readonly forceWebGL = FORCE_WEBGL;
  /** The backend the renderer actually runs on: a failed WebGPU device falls back to WebGL2 without any other sign. */
  get backendLabel(): string {
    const backend: any = (this.engine.renderer as any)?.backend;
    if (!backend) return FORCE_WEBGL ? 'forceWebGL' : 'WebGPU';
    const actual = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    return !FORCE_WEBGL && actual !== 'WebGPU' ? 'WebGL2 (WebGPU FELL BACK)' : actual;
  }
  readonly presets = PRESETS;
  readonly volumeCounts = [1, 4, 12];
  /** Whole-planet cover sizes (Plan 051 Phase 6 stress test), kept out of the legacy matrix loops. */
  readonly globeCounts = [90, 180];

  readonly presetLabel = signal('outside');
  readonly cloudsOn = signal(true);
  readonly noiseShellOn = signal(false);
  private noiseShell?: CloudNoiseShell;
  readonly rebakeEveryFrame = signal(false);
  /** Atlas bands rebaked per frame across volumes; 0 finishes every bake in the frame it is queued (step 5 off). */
  readonly bakeBudget = signal(1);
  /** Time warp of the planet's spin (0 = still). The planet turns once per 6 h at 1x; the sun stays fixed in space. */
  readonly spinWarp = signal(0);
  readonly warps = [0, 1, 1000, 100000];
  private spinAngle = 0;
  private readonly basePoses = new Map<CloudVolume, { position: Vector3; quaternion: Quaternion }>();
  /** Each volume's pose on the globe after the spin: the pose its light is computed from (Plan 051 §The morph). */
  private readonly globePoses = new Map<CloudVolume, { position: Vector3; quaternion: Quaternion }>();
  /** Each volume's rotation from its globe frame to its bent frame; its sun is turned by it. Absent at morph 0. */
  private readonly morphTurns = new Map<CloudVolume, Quaternion>();
  /** The planet's morph, 0 (globe) to 1 (flat map). The volumes sit rigidly on the bent ground; the lab's sphere does not bend. */
  readonly morph = signal(0);
  /** CPU ms spent placing the volumes on the bent ground, one reading per placement while a morph sweep runs. */
  private placementSamples: number[] | undefined;
  private morphSweep: { startMs: number; durationMs: number } | undefined;
  private readonly bakeScheduler = new CloudVolumeBakeScheduler();
  /** Sun colour and sky ambient of every volume from the Earth atmosphere (Plan 051 Phase 3); off = the fixed white sun. */
  readonly atmosphereLighting = signal(true);
  /** `fly`: W A S D and drag to look. `orbit`: drag to orbit the main volume, wheel to zoom. */
  readonly cameraMode = signal<'fly' | 'orbit'>('fly');
  private orbitYaw = 0;
  private orbitPitch = 0;
  private orbitRadius = 600;
  private readonly sunWorld = new Vector3(0, 1, 0);
  private lighting: CloudVolumeAtmosphereLighting | undefined;
  /** The sky and limb glow behind the planet (Plan 051 Phase 3b); built on first use so the cost tests stay unchanged. */
  readonly skyBackdrop = signal(false);
  private sky: { model: AtmosphereGpuModel; skyView: AtmosphereSkyViewLut; backdrop: AtmosphereBackdrop; binding: PlanetAtmosphereBinding } | undefined;
  /** Aerial perspective on the clouds (Plan 051 Phase 3b): the froxel table, looked up once per cloud pixel. */
  readonly cloudHaze = signal(false);
  readonly enhancedLighting = signal(true);
  readonly multiScatter = signal(1);
  readonly godrayStrength = signal(1.1);
  readonly nearFade = signal(1);
  readonly brightPhase = signal(true);
  private readonly hazeStrength = uniform(1);
  private skyProfile: PhysicalAtmosphereProfile | undefined;
  readonly sunElevation = signal(35);
  readonly sunAzimuth = signal(40);
  readonly animateSun = signal(false);
  readonly extinction = signal(0.02);
  readonly speed = signal(120);
  readonly steps = signal(64);
  readonly renderScale = signal(1);
  readonly jitterOn = signal(true);
  readonly fetchOn = signal(true);
  readonly hiddenOn = signal(false);
  readonly cloudMode = signal<CloudMode>('mesh');
  private startModeApplied = false;
  readonly volumeCount = signal(1);
  readonly driftSpeeds = [0, 0.1, 0.3, 1] as const;
  readonly noiseDrift = signal<number>(0);
  readonly noiseRefresh = 0.5;
  readonly sourceKinds = ['noise', 'torus knot'] as const;
  readonly sourceKind = signal<(typeof this.sourceKinds)[number]>('noise');
  readonly matrixStatus = signal('');
  readonly matrixText = signal('');
  readonly copied = signal(false);
  readonly renderMs = signal('n/a');
  readonly computeMs = signal('n/a');
  readonly densityBakes = signal(0);
  readonly lightBakes = signal(0);
  readonly recordings = signal<readonly Recording[]>([]);

  private readonly volume = new CloudVolume({ size: VOLUME_SIZE, densitySize: 128 });
  private readonly planet: Mesh;
  private readonly sun = new DirectionalLight(0xffffff, 3);
  private readonly hemi = new HemisphereLight(0x8fb4ff, 0x203040, 0.6);
  private readonly timer = new GpuTimer(10, 12);
  private readonly keys = new Set<string>();
  private readonly position = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly move = new Vector3();
  private readonly extras: CloudVolume[] = [];
  /** The whole-planet cover (Plan 051 Phase 6 stress test): noise volumes on a Fibonacci spiral, ranked by coverage noise. */
  private readonly globe: CloudVolume[] = [];
  private flyby: { t0: number; duration: number; samples: number[]; done: () => void } | undefined;
  private screenPass: CloudVolumeScreenPass | undefined;
  private screenPipeline: ReturnType<CloudVolumeScreenPass['asEngineRenderPipeline']> | undefined;
  private readonly passVolumes: CloudVolume[] = [];
  private yaw = 0;
  private pitch = 0;

  constructor() {
    this.applyBrightPhase();
    const stepsChanged = this.stepsControl.valueChanges.subscribe((value) => this.applySteps(value));
    const testErrors = this.engine.error$.subscribe((event) => {
      if (this.runnerBusy()) this.testEngineError = `${event.phase}: ${String(event.error)}`;
    });
    this.planet = new Mesh(
      new SphereGeometry(PLANET_RADIUS, 128, 64),
      new MeshStandardMaterial({ color: new Color(0x4a7a52), roughness: 1 }),
    );
    this.volume.mesh.position.copy(VOLUME_CENTER);
    this.rememberPose(this.volume);
    const profile = createAtmospherePreset('earth', { radiusM: PLANET_RADIUS, thickness: 0.3 });
    if (profile.kind === 'physical') {
      this.skyProfile = profile;
      const luts = bakeAtmosphereLuts(profile);
      this.lighting = new CloudVolumeAtmosphereLighting({
        planetRadiusM: profile.planetRadiusM,
        sunTransmittance: (point, sun) => sunTransmittanceFromLut(luts, point, sun),
        skyIrradiance: (altitude, muSun) => sampleIrradianceLut(luts, altitude, muSun),
      });
    }
    this.engine.scene.add(this.planet, this.volume.mesh, this.sun, this.hemi);
    this.applyEnhancedLighting();
    this.applySun();

    const camera = this.engine.camera;
    if (camera instanceof PerspectiveCamera) {
      camera.fov = 70;
      camera.near = 1;
      camera.far = 20000;
      camera.updateProjectionMatrix();
    }
    this.applyPreset(PRESETS[0]);

    const tick = this.engine.tick$.subscribe((delta) => {
      if (this.animateSun()) {
        this.sunElevation.update((e) => (e + delta * 6 > 90 ? -30 : e + delta * 6));
        this.applySun();
      }
      if (this.spinWarp() > 0) {
        this.spinAngle = (this.spinAngle + delta * this.spinWarp() * ((Math.PI * 2) / 21600)) % (Math.PI * 2);
        this.applySpin();
        this.applySun();
      }
      if (this.morphSweep) {
        const t = (performance.now() - this.morphSweep.startMs) / this.morphSweep.durationMs;
        this.morph.set(Math.min(1, Math.max(0, t)));
        this.applySpin();
        this.applySun();
      }
      this.stepFlyby();
      this.updateCamera(delta);
      // A held clock during a test run, so a rerun draws the same clouds.
      this.noiseShell?.update(this.engine.camera.position, this.sunWorld, this.runnerBusy() ? 0 : performance.now() / 1000);
      this.applyAtmosphereLighting();
      const renderer: any = this.engine.renderer;
      if (!renderer?.initialized) return;
      if (!this.startModeApplied) {
        this.startModeApplied = true;
        // Box proxies are the default; the box mesh depth-tests its far faces against the planet and loses clouds.
        if (!REPLAY_PROBE) this.setCloudMode('proxy');
      }
      for (const volume of this.activeVolumes()) volume.advanceNoise(delta);
      if (this.bakeBudget() > 0) {
        this.bakeScheduler.bandsPerFrame = this.bakeBudget();
        this.bakeScheduler.update(renderer, this.activeVolumes());
      } else {
        for (const volume of this.activeVolumes()) volume.update(renderer);
      }
      this.densityBakes.set(this.volume.densityBakes);
      this.lightBakes.set(this.volume.lightBakes);
    });
    // Read the timestamps after the frame's main render, so the sample covers the bakes and the march of one frame.
    const rendered = this.engine.renderComplete$.subscribe(() => {
      this.renderedFrames++;
      if (!REPLAY_PROBE) this.runnerReady.set(true);
      if (REPLAY_PROBE) return; // The isolated probe owns timestamp readback on this opt-in page.
      const renderer: any = this.engine.renderer;
      this.timer.tick(renderer, () => {
        const last = this.timer.render.last;
        if (this.flyby && last !== undefined) this.flyby.samples.push(last);
        this.renderMs.set(this.format(this.timer.render));
        this.computeMs.set(this.format(this.timer.compute));
      });
    });
    // The sky reads the camera, so it syncs after the lab has moved it.
    const beforeRender = this.engine.beforeRender$.subscribe(() => this.syncSky());
    const disposeReplay = REPLAY_PROBE ? installCloudReplayProbe(this.engine, {
      configure: (mode) => {
        this.keys.clear();
        this.flyby = undefined;
        this.setCameraMode('fly');
        this.setVolumeCount(1);
        this.applySteps(24);
        this.bakeBudget.set(0);
        this.sunElevation.set(25);
        this.animateSun.set(true);
        this.setSpinWarp(5);
        this.setClouds(true);
        this.setCloudMode(mode);
      },
      move: (fraction) => {
        // Follow the existing great-circle flyby; turn while inside the main volume.
        const pose = arcPose(-1200 + 2400 * fraction, 250);
        this.position.copy(pose.position);
        this.yaw = 0.5 * Math.sin(Math.PI * fraction) ** 8;
        this.pitch = pose.pitch;
      },
      state: () => ({
        sunElevation: this.sunElevation(), spinAngle: this.spinAngle,
        volumes: this.activeVolumes().map((volume) => ({
          position: volume.mesh.position.toArray(), quaternion: volume.mesh.quaternion.toArray(),
          densityBakes: volume.densityBakes, lightBakes: volume.lightBakes,
          pendingBake: volume.hasPendingBake,
          cameraInside: (() => {
            const local = volume.mesh.worldToLocal(this.engine.camera.position.clone());
            // CloudVolume's unit box is scaled by its dimensions on the mesh.
            return Math.abs(local.x) < 0.5 && Math.abs(local.y) < 0.5 && Math.abs(local.z) < 0.5;
          })(),
        })),
      }),
      clouds: (visible) => { if (visible !== this.cloudsOn()) this.setClouds(visible); },
      steps: (count) => this.applySteps(count),
    }) : undefined;
    this.destroyRef.onDestroy(() => {
      this.pageDisposed = true;
      this.noiseShell?.dispose();
      this.runnerReady.set(false);
      stepsChanged.unsubscribe();
      testErrors.unsubscribe();
      disposeReplay?.();
      beforeRender.unsubscribe();
      this.disposeSky();
      tick.unsubscribe();
      rendered.unsubscribe();
      this.applyScale(1);
      this.setCloudMode('mesh');
      for (const volume of this.allVolumes()) this.engine.scene.remove(volume.mesh);
      this.engine.scene.remove(this.planet, this.sun, this.hemi);
      this.planet.geometry.dispose();
      (this.planet.material as MeshStandardMaterial).dispose();
      for (const volume of this.allVolumes()) volume.dispose();
    });
  }

  private format(reading: { last: number | undefined; average: number | undefined }): string {
    if (reading.average === undefined || reading.last === undefined) return 'n/a (no timestamp query)';
    return `${reading.average.toFixed(2)} ms avg (last ${reading.last.toFixed(2)})`;
  }

  onTestProgress(progress: TestProgress | null): void {
    if (progress && !this.runnerBusy()) {
      this.stepsWereDisabled = this.stepsControl.disabled;
      this.stepsControl.disable({ emitEvent: false });
    } else if (!progress && !this.stepsWereDisabled) {
      this.stepsControl.enable({ emitEvent: false });
    }
    this.runnerBusy.set(progress !== null);
    this.matrixStatus.set(progress ? `${progress.phase} ${progress.completed}/${progress.total}: ${progress.label ?? ''}` : '');
  }

  private readTestSettings(): CloudTestSettings {
    return {
      ...CLOUD_TEST_DEFAULTS,
      preset: this.presetLabel(), volumes: this.volumeCount(), mode: this.cloudMode(),
      scale: this.renderScale(), steps: this.steps(), animateSun: this.animateSun(), bakeBudget: this.bakeBudget(),
      rebakeEveryFrame: this.rebakeEveryFrame(), spinWarp: this.spinWarp(), spinAngle: this.spinAngle, clouds: this.cloudsOn(),
      atmosphereLighting: this.atmosphereLighting(), haze: this.cloudHaze(),
      sunElevation: this.sunElevation(), sunAzimuth: this.sunAzimuth(), extinction: this.extinction(),
      jitter: this.jitterOn(), fetch: this.fetchOn(), hidden: this.hiddenOn(), skyBackdrop: this.skyBackdrop(),
      noiseShell: this.noiseShellOn(), morph: this.morph(),
    };
  }

  private applyTestSettings(settings: CloudTestSettings): void {
    if (this.pageDisposed) throw new Error('Cloud lab disposed');
    const preset = PRESETS.find((item) => item.label === settings.preset);
    if (!preset) throw new Error(`Unknown camera preset: ${settings.preset}`);
    this.keys.clear();
    this.setCameraMode('fly');
    this.setVolumeCount(settings.volumes);
    this.setCloudMode(settings.mode);
    this.applyScale(settings.scale);
    this.applySteps(settings.steps);
    this.animateSun.set(settings.animateSun);
    this.bakeBudget.set(settings.bakeBudget);
    this.rebakeEveryFrame.set(settings.rebakeEveryFrame);
    this.setSpinWarp(settings.spinWarp);
    this.spinAngle = settings.spinAngle;
    this.morph.set(settings.morph);
    this.applySpin();
    this.sunElevation.set(settings.sunElevation);
    this.sunAzimuth.set(settings.sunAzimuth);
    this.applySun();
    const changedDensity = this.extinction() !== settings.extinction;
    this.extinction.set(settings.extinction);
    this.jitterOn.set(settings.jitter);
    this.fetchOn.set(settings.fetch);
    this.setHidden(settings.hidden);
    for (const volume of this.allVolumes()) {
      volume.alwaysRebakeLight = settings.rebakeEveryFrame;
      volume.uExtinction.value = settings.extinction;
      volume.uJitter.value = settings.jitter ? 1 : 0;
      volume.setFetchEnabled(settings.fetch);
      if (changedDensity) volume.invalidateDensity();
    }
    this.setAtmosphereLighting(settings.atmosphereLighting);
    this.setCloudHaze(settings.haze);
    this.setSkyBackdrop(settings.skyBackdrop);
    // The shell switches the volumes off when it comes on, so the scenario's own clouds setting goes second.
    this.setNoiseShell(settings.noiseShell);
    this.setClouds(settings.clouds);
    this.applyPreset(preset);
  }

  /** Readiness counts actual completed renders and initial density/light bakes; moving-light cases never await permanent queue drain. */
  private async waitForTestRender(context: TestContext, includeBakes = true): Promise<void> {
    const start = this.renderedFrames;
    while (true) {
      if (this.pageDisposed) throw new Error('Cloud lab disposed');
      if (includeBakes && this.testEngineError) throw new Error(this.testEngineError);
      const volumes = this.activeVolumes();
      const initialBakes = !includeBakes || !this.cloudsOn() || volumes.every((volume) => volume.densityBakes > 0 && volume.lightBakes > 0);
      const stableLight = !includeBakes || !this.cloudsOn() || this.animateSun() || this.spinWarp() > 0 || this.rebakeEveryFrame() || volumes.every((volume) => !volume.hasPendingBake);
      if (this.renderedFrames >= start + 2 && initialBakes && stableLight) return;
      await context.wait(16);
    }
  }

  private async measureTestScenario(scenario: TestScenario<CloudTestSettings>, context: TestContext): Promise<TestObservation> {
    const sampler = this.engine.fpsController.frameSampler;
    if (sampler.isActive) throw new Error('Another frame sampling window is already active');
    sampler.start();
    const samples: number[] = [];
    this.timer.reset();
    const stop = this.timer.observeRender((sample) => samples.push(sample));
    const before = this.renderedFrames;
    try {
      const sweeping = scenario.settings.kind === 'morph-sweep';
      const volumes = this.activeVolumes();
      const lightBakesBefore = volumes.reduce((sum, volume) => sum + volume.lightBakes, 0);
      if (sweeping) {
        this.placementSamples = [];
        this.morphSweep = { startMs: performance.now(), durationMs: scenario.durationMs };
      }
      if (scenario.settings.kind === 'flyby') await this.flybyOnce(scenario.durationMs / 1000, context.signal);
      else await context.wait(scenario.durationMs);
      const placement = this.placementSamples ?? [];
      this.morphSweep = undefined;
      this.placementSamples = undefined;
      const lightBakes = volumes.reduce((sum, volume) => sum + volume.lightBakes, 0) - lightBakesBefore;
      if (this.testEngineError) throw new Error(this.testEngineError);
      const frames = sampler.stop();
      return {
        metrics: [{
          name: 'gpuWholeRender', unit: 'ms', source: 'Three.js batched GPU timestamp reading, requested every 10 rendered frames; includes bake passes',
          samples, unavailableReason: samples.length ? undefined : 'No GPU timestamp reading in this window/backend',
        }, {
          name: 'morphPlacementCpu', unit: 'ms', optional: true,
          source: 'performance.now() around placing every volume on the bent ground, once per frame of a morph sweep',
          samples: placement, unavailableReason: placement.length ? undefined : 'Only a morph sweep places volumes while timing',
        }],
        checks: [
          ...(sweeping && this.cloudsOn() ? [{
            name: 'The morph queued no light bake', passed: lightBakes === 0,
            detail: `${lightBakes} light bakes over ${volumes.length} volumes`,
          }] : []),
          { name: 'Completed renders during action', passed: this.renderedFrames > before },
          { name: 'Requested renderer backend', passed: FORCE_WEBGL ? this.backendLabel === 'WebGL2' : this.backendLabel === 'WebGPU', detail: this.backendLabel },
        ],
        details: { morphAtEnd: this.morph(), frames: frames.frames, cpuMedianMs: frames.cpuMedianMs, cpuP95Ms: frames.cpuP95Ms,
          wallMedianMs: frames.wallMedianMs, wallP95Ms: frames.wallP95Ms, frameVerdict: frames.verdict },
        validityIssues: [...frames.invalidReasons, ...(frames.frames < 60 ? ['Fewer than 60 rendered frames in measurement window'] : [])],
        limitations: [
          'Diagnostic timings; no controlled-machine profile or accepted baseline comparison.',
          'GPU readings include bake passes and are not isolated cloud-raymarch or independent per-frame costs.',
          'FPS scene traversal is suspended through FrameSampler. UI updates occur at phase boundaries.',
        ],
      };
    } finally { stop(); if (sampler.isActive) sampler.stop(); }
  }

  /** One still of the case for the results page. Rendered and read in this task: a WebGPU canvas is only readable until it ends. */
  private async captureThumbnail(signal: AbortSignal): Promise<Blob> {
    const canvas = this.engine.canvas;
    this.engine.render(this.engine.fpsController.lastRenderTime, true);
    const width = Math.min(720, canvas.width);
    const small = document.createElement('canvas');
    small.width = width;
    small.height = Math.max(1, Math.round((canvas.height * width) / canvas.width));
    const context = small.getContext('2d');
    if (context) {
      // The canvas is transparent where nothing was drawn, which an image viewer shows as white.
      context.fillStyle = '#000';
      context.fillRect(0, 0, small.width, small.height);
      context.drawImage(canvas, 0, 0, small.width, small.height);
    }
    if (signal.aborted) throw signal.reason;
    return new Promise<Blob>((resolve, reject) =>
      small.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the thumbnail'))), 'image/webp', 0.6));
  }

  applyPreset(preset: CameraPreset): void {
    this.presetLabel.set(preset.label);
    if (preset.arc) {
      const pose = arcPose(preset.arc.s, preset.arc.altitude);
      this.position.copy(pose.position);
      this.yaw = 0;
      this.pitch = pose.pitch + (preset.arc.pitchDeg * Math.PI) / 180;
    } else {
      this.position.copy(VOLUME_CENTER).add(new Vector3(...preset.offset!));
      const target = VOLUME_CENTER.clone().add(new Vector3(...preset.target!));
      const dir = target.sub(this.position).normalize();
      this.yaw = Math.atan2(dir.x, dir.z);
      this.pitch = Math.asin(dir.y);
    }
    if (this.cameraMode() === 'orbit') {
      // A preset moved the camera: keep orbiting the main volume from the new spot.
      this.cameraMode.set('fly');
      this.setCameraMode('orbit');
    }
    this.timer.reset();
    this.renderMs.set('n/a');
    this.computeMs.set('n/a');
  }

  setNoiseShell(on: boolean): void {
    if (on && !this.noiseShell && this.skyProfile) {
      // A floor just above the ground with eroded bases; see CLOUD_SHELL_LAB for why it is not higher.
      this.noiseShell = new CloudNoiseShell({
        planetRadius: PLANET_RADIUS,
        baseAltitude: CLOUD_SHELL_LAB.baseAltitude,
        thickness: CLOUD_SHELL_LAB.thickness,
        atmosphere: this.skyProfile,
      });
      this.noiseShell.atmosphereLighting.value = this.atmosphereLighting() ? 1 : 0;
      this.engine.scene.add(this.noiseShell.mesh);
    }
    this.noiseShellOn.set(on);
    if (this.noiseShell) this.noiseShell.mesh.visible = on;
    if (on) this.setClouds(false);
  }

  setClouds(on: boolean): void {
    this.cloudsOn.set(on);
    this.syncVolumes();
  }

  private allVolumes(): CloudVolume[] {
    return [this.volume, ...this.extras, ...this.globe];
  }

  private activeVolumes(): CloudVolume[] {
    if (this.volumeCount() > 12) return this.globe.slice(0, this.volumeCount());
    return [this.volume, ...this.extras].slice(0, this.volumeCount());
  }

  setDrift(speed: number): void {
    this.noiseDrift.set(speed);
    for (const volume of this.allVolumes()) {
      volume.noiseDriftPerSecond = speed;
      volume.noiseRefreshSeconds = this.noiseRefresh;
    }
  }

  /** Phase 5: fills every volume from noise or from a mesh baked to a distance field. */
  setSource(kind: (typeof this.sourceKinds)[number]): void {
    this.sourceKind.set(kind);
    const knot = kind === 'noise' ? null : new TorusKnotGeometry(1, 0.22, 220, 24);
    for (const volume of this.allVolumes()) {
      if (knot) volume.setMeshSource(knot, { padding: 0.05 });
      else volume.setShape('noise');
    }
    knot?.dispose();
  }

  /** 1, 4 or 12 volumes along the great circle through the main one, at alternating heights (the low ones cross the ground). */
  setVolumeCount(n: number): void {
    if (n > 12) this.ensureGlobe();
    else while (this.extras.length < n - 1) this.createExtra(this.extras.length + 1);
    this.volumeCount.set(n);
    this.syncVolumes();
  }

  /** Builds all candidate cover volumes once, lowest-coverage last, so `n` active volumes are the `n` cloudiest places. */
  private ensureGlobe(): void {
    if (this.globe.length) return;
    const centreRadius = PLANET_RADIUS + 250;
    const candidates = Array.from({ length: GLOBE_CANDIDATES }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / GLOBE_CANDIDATES;
      const ring = Math.sqrt(1 - y * y);
      const phi = i * Math.PI * (3 - Math.sqrt(5));
      const dir = new Vector3(Math.cos(phi) * ring, y, Math.sin(phi) * ring);
      return { dir, noise: coverageNoise(dir), i };
    }).sort((a, b) => b.noise - a.noise);
    for (const { dir, i } of candidates) {
      // 64^3 density keeps 180 volumes near 90 MB of atlases; the lab's single volume stays 128^3.
      // Wider than the spacing (about 600 m) so neighbours overlap, and a low threshold so the box is mostly cloud.
      const volume = new CloudVolume({ size: new Vector3(800, 240, 800), densitySize: 64 });
      volume.uNoiseThreshold.value = 0.12;
      volume.uNoiseGain.value = 4;
      volume.uNoiseSeed.value = i * 3.7;
      volume.uExtinction.value = this.extinction();
      volume.uMarchSteps.value = this.steps();
      volume.uJitter.value = this.jitterOn() ? 1 : 0;
      volume.uPhaseFloor.value = this.brightPhase() ? 0.3 : 0;
      volume.uMultiScatter.value = this.enhancedLighting() ? this.multiScatter() : 0;
      volume.uNearFade.value = this.enhancedLighting() ? this.nearFade() : 0;
      volume.alwaysRebakeLight = this.rebakeEveryFrame();
      volume.setFetchEnabled(this.fetchOn());
      volume.forceHidden = this.hiddenOn();
      volume.mesh.position.copy(dir).multiplyScalar(centreRadius);
      volume.mesh.quaternion
        .setFromUnitVectors(UP, dir)
        .multiply(new Quaternion().setFromAxisAngle(UP, i * 2.399));
      this.rememberPose(volume);
      volume.noiseDriftPerSecond = this.noiseDrift();
      volume.noiseRefreshSeconds = this.noiseRefresh;
      this.globe.push(volume);
    }
    this.applySpin();
    this.applySun();
  }

  private createExtra(k: number): void {
    const volume = new CloudVolume({ size: VOLUME_SIZE, densitySize: 128 });
    volume.uNoiseSeed.value = k * 3.7;
    volume.uExtinction.value = this.extinction();
    volume.uMarchSteps.value = this.steps();
    volume.uJitter.value = this.jitterOn() ? 1 : 0;
    volume.uPhaseFloor.value = this.brightPhase() ? 0.3 : 0;
    volume.uMultiScatter.value = this.enhancedLighting() ? this.multiScatter() : 0;
    volume.uNearFade.value = this.enhancedLighting() ? this.nearFade() : 0;
    volume.alwaysRebakeLight = this.rebakeEveryFrame();
    volume.setFetchEnabled(this.fetchOn());
    volume.forceHidden = this.hiddenOn();
    const side = k % 2 ? 1 : -1;
    const pose = arcPose(side * Math.ceil(k / 2) * 700, k % 2 ? 250 : 60);
    const radial = pose.position.clone().normalize();
    volume.mesh.position.copy(pose.position);
    volume.mesh.position.x = ((k % 3) - 1) * 260;
    volume.mesh.quaternion.setFromUnitVectors(UP, radial);
    this.rememberPose(volume);
    this.applySpin();
    this.extras.push(volume);
    if (this.sourceKind() !== 'noise') this.setSource(this.sourceKind());
    volume.noiseDriftPerSecond = this.noiseDrift();
    volume.noiseRefreshSeconds = this.noiseRefresh;
    this.applySun();
  }

  private rememberPose(volume: CloudVolume): void {
    this.basePoses.set(volume, { position: volume.mesh.position.clone(), quaternion: volume.mesh.quaternion.clone() });
  }

  /** Turns every volume about the planet's X axis (the great circle's normal) by the current spin angle, from its rest pose. */
  private applySpin(): void {
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), this.spinAngle);
    for (const [volume, base] of this.basePoses) {
      const globe = this.globePoses.get(volume) ?? { position: new Vector3(), quaternion: new Quaternion() };
      globe.position.copy(base.position).applyQuaternion(turn);
      globe.quaternion.copy(turn).multiply(base.quaternion);
      this.globePoses.set(volume, globe);
    }
    this.placeVolumes();
  }

  /**
   * Puts every volume on the bent ground (Plan 051 §The morph). At morph 0 this is the globe pose, as before. Above 0 the
   * pose goes through `placeOnBentPlanet`; the lab's own sphere does not bend, so it is hidden.
   */
  private placeVolumes(): void {
    const morph = this.morph();
    const timed = this.placementSamples !== undefined;
    const start = timed ? performance.now() : 0;
    for (const [volume, globe] of this.globePoses) {
      if (morph === 0) {
        volume.mesh.position.copy(globe.position);
        volume.mesh.quaternion.copy(globe.quaternion);
        this.morphTurns.delete(volume);
      } else {
        const placed = placeOnBentPlanet(globe, PLANET_RADIUS, morph);
        volume.mesh.position.copy(placed.position);
        volume.mesh.quaternion.copy(placed.quaternion);
        this.morphTurns.set(volume, placed.turn);
      }
      volume.mesh.updateMatrixWorld();
    }
    this.planet.visible = morph === 0;
    if (timed) this.placementSamples!.push(performance.now() - start);
  }

  /** Sets the morph and moves the volumes. The light stays the globe's, so this queues no light bake. */
  setMorph(morph: number): void {
    this.morph.set(Math.min(1, Math.max(0, morph)));
    this.applySpin();
    this.applySun();
    this.timer.reset();
  }

  setSkyBackdrop(on: boolean): void {
    this.skyBackdrop.set(on);
    this.ensureSky();
    if (this.sky) this.sky.backdrop.mesh.visible = on;
    this.timer.reset();
  }

  setBrightPhase(on: boolean): void {
    this.brightPhase.set(on);
    this.applyBrightPhase();
    this.timer.reset();
  }

  private applyBrightPhase(): void {
    for (const volume of this.allVolumes()) volume.uPhaseFloor.value = this.brightPhase() ? 0.3 : 0;
  }

  setCloudHaze(on: boolean): void {
    this.cloudHaze.set(on);
    this.ensureSky();
    this.applyHaze();
    this.timer.reset();
  }

  private applyHaze(): void {
    const table = this.sky?.binding.aerialPerspective;
    if (!this.screenPass) return;
    if (!this.cloudHaze() || !table) {
      this.screenPass.setHaze(null);
      return;
    }
    const binding = this.sky!.binding;
    this.screenPass.setHaze({
      lookup: (ndc, distance, dirView) => table.lookup(ndc, distance, dirView),
      metersPerUnit: binding.metersPerUnit,
      scale: binding.exposure.mul(binding.sunVisibility).mul(this.hazeStrength),
    });
  }

  private ensureSky(): void {
    if (this.sky || !this.skyProfile) return;
    const model = new AtmosphereGpuModel(this.skyProfile);
    const skyView = new AtmosphereSkyViewLut(model);
    const backdrop = new AtmosphereBackdrop(model, { skyView });
    backdrop.groundEnabled.value = 0;
    backdrop.sunDiscStrength.value = 1;
    backdrop.mesh.visible = this.skyBackdrop();
    const binding = new PlanetAtmosphereBinding(model, { radiusUnits: PLANET_RADIUS, aerialPerspective: true });
    this.sky = { model, skyView, backdrop, binding };
    this.engine.scene.add(backdrop.mesh);
  }

  private syncSky(): void {
    const sky = this.sky;
    const renderer: any = this.engine.renderer;
    if (!sky || !(this.skyBackdrop() || this.cloudHaze()) || !renderer?.initialized) return;
    sky.binding.setSunBody(this.sunWorld.x, this.sunWorld.y, this.sunWorld.z);
    sky.binding.sync(this.engine.camera, this.planet, sky.backdrop);
    if (this.cloudHaze()) sky.binding.update(renderer);
    if (this.skyBackdrop()) sky.backdrop.update(renderer, this.engine.camera);
  }

  private disposeSky(): void {
    if (!this.sky) return;
    this.engine.scene.remove(this.sky.backdrop.mesh);
    this.sky.backdrop.dispose();
    this.sky.binding.dispose();
    this.sky.skyView.dispose();
    this.sky.model.dispose();
    this.sky = undefined;
  }

  setAtmosphereLighting(on: boolean): void {
    this.atmosphereLighting.set(on);
    if (this.noiseShell) this.noiseShell.atmosphereLighting.value = on ? 1 : 0;
    if (!on) {
      for (const volume of this.allVolumes()) {
        volume.uSunColor.value.set(1, 1, 1);
        volume.uAmbient.value.set(0.12, 0.16, 0.24);
      }
      this.sun.color.set(0xffffff);
      this.sun.intensity = 3;
      this.hemi.intensity = 0.6;
    }
    this.timer.reset();
  }

  /** Per frame: sun colour and ambient for the volumes, and the same light for the planet's own directional and sky lights. */
  /** Lights the volumes from their globe positions: the lighting reads each mesh's position, so it is put back for the call. */
  private updateVolumeLighting(): void {
    const volumes = this.allVolumes();
    if (this.morph() === 0) {
      this.lighting!.update(volumes, this.sunWorld);
      return;
    }
    const bent = new Map<CloudVolume, Vector3>();
    for (const volume of volumes) {
      const globe = this.globePoses.get(volume);
      if (!globe) continue;
      bent.set(volume, volume.mesh.position.clone());
      volume.mesh.position.copy(globe.position);
      volume.mesh.updateMatrixWorld();
    }
    this.lighting!.update(volumes, this.sunWorld);
    for (const [volume, position] of bent) {
      volume.mesh.position.copy(position);
      volume.mesh.updateMatrixWorld();
    }
  }

  private applyAtmosphereLighting(): void {
    if (!this.atmosphereLighting() || !this.lighting) return;
    this.updateVolumeLighting();
    const ground = this.lighting.groundLight(this.sunWorld);
    this.sun.color.setRGB(ground.sun[0], ground.sun[1], ground.sun[2]);
    this.sun.intensity = 3;
    this.hemi.intensity = 0.6 * Math.max(ground.sky, 0.02);
    if (this.screenPass) {
      // Warm transmitted sun tint for transmittance-driven godrays.
      this.screenPass.uGodrayColor.value.set(
        Math.max(0.25, ground.sun[0]),
        Math.max(0.2, ground.sun[1]),
        Math.max(0.15, ground.sun[2]),
      );
    }
  }

  setEnhancedLighting(on: boolean): void {
    this.enhancedLighting.set(on);
    this.applyEnhancedLighting();
    this.timer.reset();
  }

  setMultiScatter(event: Event): void {
    this.multiScatter.set(this.num(event));
    this.applyEnhancedLighting();
  }

  setGodrayStrength(event: Event): void {
    this.godrayStrength.set(this.num(event));
    this.applyEnhancedLighting();
  }

  setNearFade(event: Event): void {
    this.nearFade.set(this.num(event));
    this.applyEnhancedLighting();
  }

  applyBacklitSunset(): void {
    this.enhancedLighting.set(true);
    this.multiScatter.set(1.15);
    this.godrayStrength.set(1.35);
    this.nearFade.set(1);
    this.sunElevation.set(10);
    this.sunAzimuth.set(180);
    this.applyPreset(PRESETS[0]);
    this.setSkyBackdrop(true);
    this.setCloudHaze(true);
    this.applyEnhancedLighting();
    this.applySun();
    this.applyAtmosphereLighting();
  }

  private applyEnhancedLighting(): void {
    const on = this.enhancedLighting();
    const ms = on ? this.multiScatter() : 0;
    const nf = on ? this.nearFade() : 0;
    for (const volume of this.allVolumes()) {
      volume.uMultiScatter.value = ms;
      volume.uNearFade.value = nf;
    }
    if (this.screenPass) {
      this.screenPass.uGodrayStrength.value = on ? this.godrayStrength() : 0;
    }
  }

  setCameraMode(mode: 'fly' | 'orbit'): void {
    if (mode === this.cameraMode()) return;
    if (mode === 'orbit') {
      const offset = this.position.clone().sub(VOLUME_CENTER);
      this.orbitRadius = Math.max(20, offset.length());
      this.orbitYaw = Math.atan2(offset.x, offset.z);
      this.orbitPitch = Math.asin(Math.max(-1, Math.min(1, offset.y / this.orbitRadius)));
    } else {
      const dir = VOLUME_CENTER.clone().sub(this.position).normalize();
      this.yaw = Math.atan2(dir.x, dir.z);
      this.pitch = Math.asin(dir.y);
    }
    this.cameraMode.set(mode);
  }

  setSpinWarp(warp: number): void {
    this.spinWarp.set(warp);
    if (warp === 0) {
      this.spinAngle = 0;
      this.applySpin();
      this.applySun();
    }
    this.timer.reset();
  }

  /** Puts the active volumes where the current mode draws them (scene meshes, or the screen pass's list). */
  private syncVolumes(): void {
    const active = this.activeVolumes();
    for (const volume of this.allVolumes()) this.engine.scene.remove(volume.mesh);
    if (this.cloudMode() === 'mesh') {
      for (const volume of active) {
        volume.mesh.visible = this.cloudsOn();
        this.engine.scene.add(volume.mesh);
      }
    }
    this.passVolumes.length = 0;
    if (this.cloudsOn() && this.cloudMode() !== 'mesh') this.passVolumes.push(...active);
    this.screenPass?.rebuild();
    this.timer.reset();
  }

  /** Box-proxy mesh in the scene, or the half-resolution (x0.5) or full-resolution screen pass owning the frame's render. */
  setCloudMode(mode: CloudMode): void {
    const renderer: any = this.engine.renderer;
    if (mode === this.cloudMode() && (mode === 'mesh' || this.screenPass)) return;
    if (this.screenPass) {
      if (this.screenPipeline) this.engine.unregisterRenderPipeline(this.screenPipeline);
      this.screenPass.dispose();
      this.screenPass = undefined;
      this.screenPipeline = undefined;
    }
    this.cloudMode.set(mode);
    this.syncVolumes();
    if (mode !== 'mesh' && renderer?.initialized) {
      this.screenPass = new CloudVolumeScreenPass(renderer, this.engine.scene, this.engine.camera, this.passVolumes, {
        scale: mode === 'pass-full' ? 1 : 0.5,
        proxies: mode === 'proxy',
      });
      this.screenPipeline = this.screenPass.asEngineRenderPipeline();
      this.engine.registerRenderPipeline(this.screenPipeline);
      this.screenPass.setSunDirection(this.sunWorld.x, this.sunWorld.y, this.sunWorld.z);
      this.applyEnhancedLighting();
      if (this.cloudHaze()) this.applyHaze();
    }
  }

  cycleBakeBudget(): void {
    const steps = [0, 1, 2, 4];
    this.bakeBudget.set(steps[(steps.indexOf(this.bakeBudget()) + 1) % steps.length]);
    this.timer.reset();
  }

  toggleRebake(): void {
    this.rebakeEveryFrame.update((v) => !v);
    for (const volume of this.allVolumes()) volume.alwaysRebakeLight = this.rebakeEveryFrame();
    this.timer.reset();
  }

  setSunElevation(event: Event): void {
    this.sunElevation.set(this.num(event));
    this.applySun();
  }

  setSunAzimuth(event: Event): void {
    this.sunAzimuth.set(this.num(event));
    this.applySun();
  }

  toggleSunAnimation(): void {
    this.animateSun.update((on) => !on);
  }

  setExtinction(event: Event): void {
    this.extinction.set(this.num(event));
    for (const volume of this.allVolumes()) {
      volume.uExtinction.value = this.extinction();
      volume.invalidateDensity();
    }
  }

  setSteps(event: Event): void {
    this.applySteps(this.num(event));
  }

  private applySteps(n: number): void {
    this.steps.set(n);
    this.stepsControl.setValue(n, { emitEvent: false });
    for (const volume of this.allVolumes()) volume.uMarchSteps.value = n;
    this.timer.reset();
  }

  setScale(scale: number): void {
    this.applyScale(scale);
  }

  /** Render scale per axis: the renderer pixel ratio is the engine's ratio times `scale` (0.5 = a quarter of the pixels). */
  private applyScale(scale: number): void {
    this.renderScale.set(scale);
    const renderer: any = this.engine.renderer;
    renderer?.setPixelRatio?.(this.engine.pixelRatio * scale);
    this.timer.reset();
  }

  toggleJitter(): void {
    this.jitterOn.update((v) => !v);
    for (const volume of this.allVolumes()) volume.uJitter.value = this.jitterOn() ? 1 : 0;
    this.timer.reset();
  }

  toggleFetch(): void {
    this.fetchOn.update((v) => !v);
    for (const volume of this.allVolumes()) volume.setFetchEnabled(this.fetchOn());
    this.timer.reset();
  }

  toggleHidden(): void {
    this.setHidden(!this.hiddenOn());
    this.timer.reset();
  }

  private setHidden(on: boolean): void {
    this.hiddenOn.set(on);
    for (const volume of this.allVolumes()) volume.forceHidden = on;
  }

  /**
   * Plan 051 review, step 4b. Screen pass x0.5 at the horizon, 24 steps: the pass with clouds off, then for 1 / 4 / 12 volumes the
   * pass with every volume forced out of the frustum (rays end at once, nothing marched) and with them visible. Hidden minus
   * clouds-off is the per-volume and per-chunk overhead with no marching at all.
   */
  async runIsolate(): Promise<void> {
    const saved = {
      preset: PRESETS.find((p) => p.label === this.presetLabel()) ?? PRESETS[0],
      clouds: this.cloudsOn(),
      steps: this.steps(),
      scale: this.renderScale(),
      mode: this.cloudMode(),
      count: this.volumeCount(),
      hidden: this.hiddenOn(),
    };
    this.setCloudMode('pass');
    this.applyScale(1);
    this.applyPreset(PRESETS.find((p) => p.label === 'horizon') ?? PRESETS[0]);
    this.applySteps(24);
    const canvas = document.querySelector('canvas');
    const rows: string[] = [];
    let step = 0;
    const total = 1 + this.volumeCounts.length * 2;
    const measure = async (what: string) => {
      this.matrixStatus.set(`isolating ${++step}/${total}: ${what}`);
      return (await this.settle()).padStart(7);
    };
    this.setHidden(false);
    this.setClouds(false);
    rows.push(`${'clouds off (0 volumes)'.padEnd(26)}${await measure('clouds off')}`);
    this.setClouds(true);
    for (const count of this.volumeCounts) {
      this.setVolumeCount(count);
      this.setHidden(true);
      rows.push(`${`${count} volumes, hidden`.padEnd(26)}${await measure(`${count} hidden`)}`);
      this.setHidden(false);
      rows.push(`${`${count} volumes, visible`.padEnd(26)}${await measure(`${count} visible`)}`);
    }
    this.setHidden(saved.hidden);
    this.setVolumeCount(saved.count);
    this.setCloudMode(saved.mode);
    this.applyScale(saved.scale);
    this.applySteps(saved.steps);
    this.applyPreset(saved.preset);
    this.setClouds(saved.clouds);
    await this.publish(
      [
        `cloud-volumes-lab ${this.backendLabel} dpr ${devicePixelRatio} canvas ${canvas?.width}x${canvas?.height} isolating run: screen pass x0.5, horizon, 24 steps`,
        'GPU render ms avg, whole frame (nothing subtracted); hidden = every volume forced outside the frustum, no marching',
        ...rows,
      ].join('\n'),
    );
  }

  private async settle(): Promise<string> {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    await sleep(800);
    this.timer.reset();
    for (let waited = 0; this.timer.sampleCount < 6 && waited < 20000; waited += 100) await sleep(100);
    const avg = this.timer.render.average;
    return avg === undefined ? 'n/a' : avg.toFixed(2);
  }

  /**
   * Plan 051, Phase 2a probe. For render scale 1 and 0.5 and every camera preset it times clouds off and clouds on
   * at 16 / 24 / 32 steps, then three extra runs at inside s32 scale 1 (jitter off, no fetch, light rebaked every
   * frame). Writes one compact table. Cloud columns are the cost over "off" at the same scale and camera.
   */
  async runMatrix(publish = true, quick = false): Promise<string> {
    const stepList = quick ? [24] : [16, 24, 32];
    const presets = quick ? PRESETS.filter((p) => ['inside', 'above', 'horizon', 'ground'].includes(p.label)) : PRESETS;
    const saved = {
      preset: PRESETS.find((p) => p.label === this.presetLabel()) ?? PRESETS[0],
      clouds: this.cloudsOn(),
      steps: this.steps(),
      scale: this.renderScale(),
      mode: this.cloudMode(),
      jitter: this.jitterOn(),
      fetch: this.fetchOn(),
      rebake: this.rebakeEveryFrame(),
    };
    const setJitter = (on: boolean) => {
      this.jitterOn.set(on);
      for (const volume of this.allVolumes()) volume.uJitter.value = on ? 1 : 0;
    };
    const setFetch = (on: boolean) => {
      this.fetchOn.set(on);
      for (const volume of this.allVolumes()) volume.setFetchEnabled(on);
    };
    setJitter(true);
    setFetch(true);
    for (const volume of this.allVolumes()) volume.alwaysRebakeLight = false;
    const lines: string[] = [];
    const allRuns: { label: string; mode: CloudMode; scale: number }[] = [
      { label: 'box mesh, canvas x1', mode: 'mesh', scale: 1 },
      { label: 'box mesh, canvas x0.5', mode: 'mesh', scale: 0.5 },
      { label: 'screen pass x0.5, canvas x1', mode: 'pass', scale: 1 },
      { label: 'box proxies x0.5, canvas x1', mode: 'proxy', scale: 1 },
    ];
    const runs = quick ? allRuns.slice(2) : allRuns;
    const total = runs.length * presets.length * (stepList.length + 1) + (quick ? 0 : 3);
    let done = 0;
    const status = (what: string) => this.matrixStatus.set(`${this.statusPrefix}running ${++done}/${total}: ${what}`);
    const net = (ms: string, base: string) => (ms === 'n/a' || base === 'n/a' ? 'n/a' : (+ms - +base).toFixed(2));
    let canvasSize = '';
    let goValue = 'n/a';
    for (const run of runs) {
      const scale = run.scale;
      this.setCloudMode(run.mode);
      this.applyScale(scale);
      const canvas = document.querySelector('canvas');
      canvasSize += `${run.mode}@${scale}:${canvas?.width}x${canvas?.height} `;
      lines.push(run.label, `${'camera'.padEnd(8)}${['off', ...stepList.map((s) => 'net' + s)].map((c) => c.padStart(7)).join('')}`);
      for (const preset of presets) {
        this.applyPreset(preset);
        this.applySteps(32);
        this.setClouds(false);
        status(`${preset.label} off ${run.label}`);
        const off = await this.settle();
        const cells = [off];
        this.setClouds(true);
        for (const s of stepList) {
          this.applySteps(s);
          status(`${preset.label} s${s} ${run.label}`);
          const ms = await this.settle();
          cells.push(net(ms, off));
          if (run.mode === 'mesh' && scale === 0.5 && s === 24 && preset.label === 'inside') goValue = net(ms, off);
        }
        lines.push(`${preset.label.padEnd(8)}${cells.map((c) => c.padStart(7)).join('')}`);
      }
    }

    if (!quick) {
    // Single-factor runs at the heavy view: inside, 32 steps, box mesh, full scale.
    this.setCloudMode('mesh');
    this.applyScale(1);
    this.applyPreset(PRESETS[2]);
    this.setClouds(true);
    this.applySteps(32);
    status('inside s32 baseline');
    const base = await this.settle();
    setJitter(false);
    status('inside s32 jitter off');
    const noJitter = await this.settle();
    setJitter(true);
    setFetch(false);
    status('inside s32 no fetch');
    const noFetch = await this.settle();
    setFetch(true);
    for (const volume of this.allVolumes()) volume.alwaysRebakeLight = true;
    status('inside s32 rebake every frame');
    const rebake = await this.settle();
    lines.push(
      `inside s32 x1 total ms: base ${base}, jitter off ${noJitter}, no fetch ${noFetch}, rebake every frame ${rebake}`,
    );
    const g = parseFloat(goValue);
    const verdict = Number.isNaN(g) ? 'n/a' : g <= 8 ? 'GO (<= 8)' : g <= 12 ? 'PACK FIRST (8-12)' : 'NO-GO (> 12)';
    lines.push(`go line: net cloud cost at x0.5 s24 inside = ${goValue} ms -> ${verdict}`);
    }

    for (const volume of this.allVolumes()) volume.alwaysRebakeLight = saved.rebake;
    setJitter(saved.jitter);
    setFetch(saved.fetch);
    this.setCloudMode(saved.mode);
    this.applyScale(saved.scale);
    this.applyPreset(saved.preset);
    this.setClouds(saved.clouds);
    this.applySteps(saved.steps);
    const text = [
      `cloud-volumes-lab ${this.backendLabel} dpr ${devicePixelRatio} canvas ${canvasSize.trim()} density 128 light 64 volumes ${this.volumeCount()}`,
      'GPU render ms avg, read after the main render. off = clouds hidden; netNN = (clouds with NN steps) - off',
      ...lines,
    ].join('\n');
    if (publish) await this.publish(text);
    return text;
  }

  private statusPrefix = '';

  private async publish(text: string): Promise<void> {
    this.matrixText.set(text);
    this.matrixStatus.set('');
    await this.copyMatrix();
  }

  /** About two minutes: screen pass only, 24 steps, 1 / 4 / 12 volumes, a 12 s fly-by and four camera spots each. For re-tests. */
  async runQuick(): Promise<void> {
    const saved = { count: this.volumeCount(), steps: this.steps() };
    const parts: string[] = [];
    this.applySteps(24);
    for (const count of this.volumeCounts) {
      this.setVolumeCount(count);
      this.statusPrefix = `quick (${count} volumes): `;
      parts.push(await this.runFlyby(false, true));
      parts.push(await this.runMatrix(false, true));
    }
    this.statusPrefix = '';
    this.setVolumeCount(saved.count);
    this.applySteps(saved.steps);
    await this.publish(parts.join('\n\n'));
  }

  /**
   * Everything in one go: for 1, 4 and 12 volumes, the fly-by at 24 and 64 steps and then the full matrix (about 15 min).
   * Prefer {@link runQuick} for re-tests.
   */
  async runAll(): Promise<void> {
    const saved = { count: this.volumeCount(), steps: this.steps() };
    const parts: string[] = [];
    const stepsList = [24, 64];
    const total = this.volumeCounts.length * (stepsList.length + 1);
    let n = 0;
    for (const count of this.volumeCounts) {
      this.setVolumeCount(count);
      for (const steps of stepsList) {
        this.statusPrefix = `all ${++n}/${total} (${count} volumes, ${steps} steps): `;
        this.applySteps(steps);
        parts.push(await this.runFlyby(false));
      }
      this.statusPrefix = `all ${++n}/${total} (${count} volumes, matrix): `;
      parts.push(await this.runMatrix(false));
    }
    this.statusPrefix = '';
    this.setVolumeCount(saved.count);
    this.applySteps(saved.steps);
    await this.publish(parts.join('\n\n'));
  }

  /** One scripted pass along the great circle at 250 m altitude, 2.4 km in `seconds`; resolves with the GPU ms samples. */
  private flybyOnce(seconds: number, signal?: AbortSignal): Promise<number[]> {
    this.timer.reset();
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(signal.reason); return; }
      const abort = () => {
        if (this.flyby === flyby) this.flyby = undefined;
        signal?.removeEventListener('abort', abort);
        reject(signal?.reason);
      };
      const flyby = {
        t0: performance.now(), duration: seconds * 1000, samples: [] as number[],
        done: () => { signal?.removeEventListener('abort', abort); resolve(flyby.samples); },
      };
      signal?.addEventListener('abort', abort, { once: true });
      this.flyby = flyby;
    });
  }
  private stepFlyby(): void {
    const flyby = this.flyby;
    if (!flyby) return;
    if (this.cameraMode() === 'orbit') this.setCameraMode('fly');
    const fraction = (performance.now() - flyby.t0) / flyby.duration;
    if (fraction >= 1) {
      this.flyby = undefined;
      flyby.done();
      return;
    }
    const pose = arcPose(-1200 + 2400 * fraction, 250);
    this.position.copy(pose.position);
    this.yaw = 0;
    this.pitch = pose.pitch;
  }

  /**
   * The same scripted fly-by with the box meshes and with the half-resolution screen pass, for the current volume count,
   * sun and settings. Reports GPU ms over the pass (average, 95th percentile, worst sample), so motion cost and spikes show up.
   */
  async runFlyby(publish = true, quick = false): Promise<string> {
    const saved = { mode: this.cloudMode(), preset: PRESETS.find((p) => p.label === this.presetLabel()) ?? PRESETS[0] };
    const lines: string[] = [];
    const modes: [CloudMode, string][] = quick ? [['pass', 'screen pass x0.5'], ['proxy', 'box proxies x0.5']] : [['mesh', 'box mesh'], ['pass', 'screen pass x0.5'], ['proxy', 'box proxies x0.5']];
    for (const [mode, label] of modes) {
      this.setCloudMode(mode);
      this.matrixStatus.set(`${this.statusPrefix}fly-by ${label}`);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const samples = (await this.flybyOnce(quick ? 12 : 20)).sort((a, b) => a - b);
      const at = (q: number) => samples[Math.floor(q * (samples.length - 1))]?.toFixed(2) ?? 'n/a';
      const avg = samples.length ? (samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(2) : 'n/a';
      lines.push(`fly-by ${label}: avg ${avg}, p95 ${at(0.95)}, max ${at(1)} ms over ${samples.length} samples`);
    }
    this.setCloudMode(saved.mode);
    this.applyPreset(saved.preset);
    const text = [
      `cloud-volumes-lab ${this.backendLabel} dpr ${devicePixelRatio} volumes ${this.volumeCount()} steps ${this.steps()}, 2.4 km at 120 m/s, 250 m altitude`,
      'GPU render ms, one sample per 10 frames, whole frame (clouds on, nothing subtracted)',
      ...lines,
    ].join('\n');
    if (publish) await this.publish(text);
    return text;
  }

  async copyMatrix(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.matrixText());
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  record(): void {
    this.recordings.update((list) => [
      ...list,
      {
        preset: this.presetLabel(),
        clouds: this.cloudsOn() ? 'on' : 'off',
        backend: this.backendLabel,
        render: this.renderMs().replace(/ \(last.*$/, ''),
        compute: this.computeMs().replace(/ \(last.*$/, ''),
      },
    ]);
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.runnerBusy() || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, tri-test-runner'))) return;
    this.keys.add(event.code);
  }

  @HostListener('window:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    this.keys.delete(event.code);
  }

  @HostListener('window:wheel', ['$event'])
  onWheel(event: WheelEvent): void {
    if (this.runnerBusy() || this.cameraMode() !== 'orbit' || !(event.target instanceof HTMLCanvasElement)) return;
    this.orbitRadius = Math.max(5, Math.min(8000, this.orbitRadius * Math.exp(event.deltaY * 0.001)));
  }

  onPointerMove(event: PointerEvent): void {
    if (this.runnerBusy() || !(event.buttons & 1)) return;
    if (this.cameraMode() === 'orbit') {
      this.orbitYaw -= event.movementX * 0.005;
      this.orbitPitch = Math.max(-1.5, Math.min(1.5, this.orbitPitch + event.movementY * 0.005));
      return;
    }
    this.yaw -= event.movementX * 0.004;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - event.movementY * 0.004));
  }

  num(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  switchBackend(forceWebGL: boolean): void {
    const url = new URL(globalThis.location.href);
    if (forceWebGL) url.searchParams.set('forceWebGL', '');
    else url.searchParams.delete('forceWebGL');
    url.searchParams.delete('backend');
    globalThis.location.href = url.toString();
  }

  private applySun(): void {
    const el = (this.sunElevation() * Math.PI) / 180;
    const az = (this.sunAzimuth() * Math.PI) / 180;
    const x = Math.cos(el) * Math.sin(az);
    const y = Math.sin(el);
    const z = Math.cos(el) * Math.cos(az);
    this.sunWorld.set(x, y, z);
    // The globe's sun, turned with each volume's frame, so a volume's light does not change with the morph.
    const turned = new Vector3();
    for (const volume of this.allVolumes()) {
      const turn = this.morphTurns.get(volume);
      if (turn) {
        turned.set(x, y, z).applyQuaternion(turn);
        volume.setSunDirection(turned.x, turned.y, turned.z);
      } else volume.setSunDirection(x, y, z);
    }
    this.sun.position.set(x, y, z).multiplyScalar(PLANET_RADIUS * 3).add(VOLUME_CENTER);
    this.sun.target.position.copy(VOLUME_CENTER);
    this.sun.target.updateMatrixWorld();
    this.screenPass?.setSunDirection(x, y, z);
  }

  private updateCamera(delta: number): void {
    const camera = this.engine.camera;
    if (this.cameraMode() === 'orbit') {
      const cosPitch = Math.cos(this.orbitPitch);
      this.position
        .set(Math.sin(this.orbitYaw) * cosPitch, Math.sin(this.orbitPitch), Math.cos(this.orbitYaw) * cosPitch)
        .multiplyScalar(this.orbitRadius)
        .add(VOLUME_CENTER);
      camera.up.set(0, 1, 0);
      camera.position.copy(this.position);
      camera.lookAt(VOLUME_CENTER);
      camera.updateMatrixWorld();
      return;
    }
    const cosPitch = Math.cos(this.pitch);
    this.forward.set(cosPitch * Math.sin(this.yaw), Math.sin(this.pitch), cosPitch * Math.cos(this.yaw));
    this.right.crossVectors(this.forward, camera.up.set(0, 1, 0)).normalize().negate();
    this.move.set(0, 0, 0);
    if (this.keys.has('KeyW')) this.move.add(this.forward);
    if (this.keys.has('KeyS')) this.move.sub(this.forward);
    if (this.keys.has('KeyD')) this.move.add(this.right);
    if (this.keys.has('KeyA')) this.move.sub(this.right);
    if (this.keys.has('KeyE')) this.move.y += 1;
    if (this.keys.has('KeyQ')) this.move.y -= 1;
    if (this.move.lengthSq() > 0) {
      const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 4 : 1;
      this.position.addScaledVector(this.move.normalize(), this.speed() * fast * delta);
    }
    camera.position.copy(this.position);
    camera.lookAt(this.position.clone().add(this.forward));
    camera.updateMatrixWorld();
  }
}
