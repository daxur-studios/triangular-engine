import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EngineModule, EngineService } from 'triangular-engine';
import { GpuTimer } from '../cloud-volumes-lab/gpu-timer';
import {
  PLANET_SCALES,
  PlanetaryCloudPipeline,
  defaultPoseFor,
  type PlanetCameraPose,
  type PlanetScaleId,
  type PlanetScaleSpec,
  type PlanetViewId,
  type TemporalMode,
} from './planetary-cloud-renderer';

interface ViewPreset {
  readonly id: PlanetViewId;
  readonly label: string;
}

const VIEW_PRESETS: readonly ViewPreset[] = [
  { id: 'ground', label: 'Ground (2 m)' },
  { id: 'fly-through', label: 'Cloud Deck' },
  { id: 'high-altitude', label: 'High Altitude' },
  { id: 'orbit', label: 'Orbit' },
];

/**
 * Planetary-scale Volumetric Worley Clouds + 3D Godrays POC (WebGPU / TSL).
 *
 * Benchmarks Small (0.01x Earth = 63.7 km), Medium (0.1x Earth = 637.1 km), and
 * Large (1x Earth = 6,371 km) planets across Ground (2 m), Cloud Deck Fly-Through,
 * High Altitude, and Orbit views using double-precision camera-relative ray-sphere
 * intersection so float32 GPU math keeps sub-meter accuracy at Earth scale.
 */
@Component({
  standalone: true,
  selector: 'app-planetary-clouds-poc-page',
  imports: [EngineModule, RouterLink],
  providers: EngineService.provide({
    showFPS: true,
    preferredRenderer: 'webgpu',
    webGpuRendererParameters: {
      antialias: false,
      trackTimestamp: true,
    },
  }),
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <ng-template portalTarget="overlay" lane="topStart" [order]="10">
        <div class="panel">
          <div class="head">
            <a routerLink="/" class="back">← Demos</a>
            <span class="title">Planetary Clouds POC</span>
            <button type="button" class="toggle" (click)="collapsed.set(!collapsed())">
              {{ collapsed() ? 'Show' : 'Hide' }}
            </button>
          </div>

          <div class="metrics">
            <span>{{ backendLabel() }}</span>
            <span>GPU: <strong>{{ gpuMsText() }}</strong></span>
            <span>Alt: <strong>{{ altitudeLabel() }}</strong></span>
          </div>

          @if (!collapsed()) {
            <div class="section">
              <div class="section-label">Planet Scale ({{ activeScaleSpec().ratioLabel }})</div>
              <div class="btn-row">
                @for (s of scales; track s.id) {
                  <button
                    type="button"
                    [class.active]="activeScale() === s.id"
                    (click)="selectScale(s)"
                  >
                    {{ s.id === 'small' ? 'Small 0.01×' : s.id === 'medium' ? 'Med 0.1×' : 'Earth 1×' }}
                  </button>
                }
              </div>
            </div>

            <div class="section">
              <div class="section-label">Camera View</div>
              <div class="btn-grid">
                @for (v of views; track v.id) {
                  <button
                    type="button"
                    [class.active]="activeView() === v.id"
                    (click)="selectView(v.id)"
                  >
                    {{ v.label }}
                  </button>
                }
              </div>
            </div>

            <div class="section">
              <div class="section-label">Temporal Reprojection</div>
              <div class="btn-row">
                @for (t of temporalModes; track t.mode) {
                  <button
                    type="button"
                    [class.active]="temporalMode() === t.mode"
                    (click)="setTemporalMode(t.mode)"
                  >
                    {{ t.label }}
                  </button>
                }
              </div>
            </div>

            <div class="section">
              <div class="section-label">Resolution &amp; March Quality</div>
              <div class="btn-row">
                @for (r of [0.5, 0.75, 1.0]; track r) {
                  <button
                    type="button"
                    [class.active]="resolutionScale() === r"
                    (click)="setScale(r)"
                  >
                    {{ r }}×
                  </button>
                }
                <span class="sep"></span>
                @for (st of [40, 56, 80]; track st) {
                  <button
                    type="button"
                    [class.active]="cloudSteps() === st"
                    (click)="setCloudSteps(st)"
                  >
                    {{ st }} st
                  </button>
                }
              </div>
            </div>

            <div class="section sliders">
              <label>
                <span>Sun elevation <b>{{ sunElevation().toFixed(0) }}°</b></span>
                <input type="range" min="-6" max="75" step="1" [value]="sunElevation()" (input)="onSunElevation($event)" />
              </label>
              <label>
                <span>Sun azimuth <b>{{ sunAzimuth().toFixed(0) }}°</b></span>
                <input type="range" min="0" max="360" step="1" [value]="sunAzimuth()" (input)="onSunAzimuth($event)" />
              </label>
              <label>
                <span>Cloud coverage <b>{{ coverage().toFixed(2) }}</b></span>
                <input type="range" min="0.15" max="0.90" step="0.02" [value]="coverage()" (input)="onCoverage($event)" />
              </label>
              <label>
                <span>3D Godrays <b>{{ godrayStrength().toFixed(2) }}</b></span>
                <input type="range" min="0" max="3" step="0.05" [value]="godrayStrength()" (input)="onGodrayStrength($event)" />
              </label>
              <label>
                <span>Worley erosion <b>{{ erosion().toFixed(2) }}</b></span>
                <input type="range" min="0.4" max="1.5" step="0.02" [value]="erosion()" (input)="onErosion($event)" />
              </label>
              <label>
                <span>Density <b>{{ density().toFixed(2) }}</b></span>
                <input type="range" min="0.5" max="2.5" step="0.05" [value]="density()" (input)="onDensity($event)" />
              </label>
              <label>
                <span>Wind drift <b>{{ windSpeed().toFixed(1) }}</b></span>
                <input type="range" min="0" max="2" step="0.1" [value]="windSpeed()" (input)="onWindSpeed($event)" />
              </label>
            </div>

            <div class="hint">
              Drag to {{ activeView() === 'orbit' ? 'orbit planet' : 'look around' }} · Scroll to climb / descend altitude
            </div>
          }
        </div>
      </ng-template>
    </scene>
  `,
  styles: `
    :host {
      position: relative;
      background: #0a0d14;
    }
    .panel {
      width: 312px;
      padding: 12px 14px;
      border-radius: 12px;
      background: rgba(12, 16, 26, 0.80);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #eef2fa;
      font: 12px/1.4 system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      gap: 10px;
      user-select: none;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .back {
      color: #9dc5ff;
      text-decoration: none;
      font-weight: 600;
    }
    .back:hover {
      text-decoration: underline;
    }
    .title {
      font-weight: 700;
      font-size: 13px;
      flex: 1;
    }
    .toggle {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: #eef2fa;
      border-radius: 6px;
      padding: 2px 8px;
      cursor: pointer;
      font-size: 11px;
    }
    .metrics {
      display: flex;
      justify-content: space-between;
      padding: 6px 8px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.06);
      font-size: 11px;
      color: #c8d4ea;
    }
    .metrics strong {
      color: #ffcf87;
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .section-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #98a8c7;
    }
    .btn-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px;
    }
    .btn-row {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .sep {
      width: 1px;
      height: 18px;
      background: rgba(255, 255, 255, 0.18);
      margin: 0 3px;
    }
    button {
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #e4ebf8;
      border-radius: 6px;
      padding: 5px 7px;
      font-size: 11px;
      cursor: pointer;
      transition: background 0.12s, border-color 0.12s;
      flex: 1;
    }
    button:hover {
      background: rgba(255, 255, 255, 0.14);
    }
    button.active {
      background: rgba(255, 178, 92, 0.24);
      border-color: rgba(255, 194, 118, 0.72);
      color: #fff6e6;
      font-weight: 600;
    }
    .sliders {
      gap: 5px;
    }
    .sliders label {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 11px;
      color: #c9d5ea;
    }
    .sliders label span {
      display: flex;
      justify-content: space-between;
    }
    .sliders input[type='range'] {
      width: 100%;
      accent-color: #f4a261;
    }
    .hint {
      font-size: 10.5px;
      color: #8c9cb8;
      text-align: center;
    }
  `,
})
export class PlanetaryCloudsPocPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly scales = PLANET_SCALES;
  readonly views = VIEW_PRESETS;
  readonly temporalModes: readonly { mode: TemporalMode; label: string }[] = [
    { mode: 1, label: 'Off (1×)' },
    { mode: 2, label: '2×2 (4×)' },
    { mode: 4, label: '4×4 (16×)' },
  ];

  readonly collapsed = signal(false);
  readonly activeScale = signal<PlanetScaleId>('large');
  readonly activeScaleSpec = signal<PlanetScaleSpec>(PLANET_SCALES[2]);
  readonly activeView = signal<PlanetViewId>('ground');
  readonly temporalMode = signal<TemporalMode>(4);
  readonly resolutionScale = signal(1.0);
  readonly cloudSteps = signal(56);

  readonly sunElevation = signal(15);
  readonly sunAzimuth = signal(338);
  readonly coverage = signal(0.46);
  readonly godrayStrength = signal(1.25);
  readonly erosion = signal(0.95);
  readonly density = signal(1.35);
  readonly windSpeed = signal(0.2);

  readonly backendLabel = signal('Initializing…');
  readonly gpuMsText = signal('n/a');
  readonly altitudeLabel = signal('2 m');

  private pose: PlanetCameraPose = defaultPoseFor(PLANET_SCALES[2], 'ground');
  private pipeline?: PlanetaryCloudPipeline;
  private registeredPipeline?: {
    render(deltaTime: number): void;
    setSize(width: number, height: number, pixelRatio: number): void;
  };
  private readonly gpuTimer = new GpuTimer(15, 24);
  private detachPointerControls: (() => void) | null = null;

  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor() {
    this.updateAltitudeLabel();
    const tickSub = this.engine.tick$.subscribe((dt) => this.onTick(dt));

    this.destroyRef.onDestroy(() => {
      tickSub.unsubscribe();
      this.detachPointerControls?.();
      if (this.registeredPipeline) {
        this.engine.unregisterRenderPipeline(this.registeredPipeline);
        this.registeredPipeline = undefined;
      }
      this.pipeline?.dispose();
      this.pipeline = undefined;
    });
  }

  private onTick(dt: number): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const renderer = this.engine.renderer as any;
    const canvas = renderer?.domElement as HTMLCanvasElement | undefined;
    if (!renderer || !canvas || canvas.width < 2 || canvas.height < 2) return;

    if (!this.pipeline) {
      const isWebGPU = Boolean(renderer.backend?.isWebGPUBackend);
      this.backendLabel.set(isWebGPU ? 'WebGPU' : 'WebGL2');
      if (!isWebGPU) return;

      this.pipeline = new PlanetaryCloudPipeline(
        renderer,
        this.activeScaleSpec(),
        this.resolutionScale(),
        this.temporalMode(),
      );
      this.syncUniforms();
      this.registeredPipeline = this.pipeline.asEngineRenderPipeline(() => this.pose);
      this.engine.registerRenderPipeline(this.registeredPipeline);
      this.attachPointerControls(canvas);
    }

    this.pipeline.advanceWind(Math.min(dt, 0.1), this.windSpeed());
    this.gpuTimer.tick(renderer, () => {
      const avg = this.gpuTimer.render.average;
      this.gpuMsText.set(avg !== undefined ? `${avg.toFixed(2)} ms` : 'n/a');
    });
  }

  private attachPointerControls(canvas: HTMLCanvasElement): void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.pose.orbitMode) {
        this.pose.lonRad -= dx * 0.005;
        this.pose.latRad = Math.max(-1.45, Math.min(1.45, this.pose.latRad + dy * 0.005));
      } else {
        this.pose.yawRad += dx * 0.004;
        this.pose.pitchRad = Math.max(-1.45, Math.min(1.45, this.pose.pitchRad - dy * 0.004));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      this.dragging = false;
      canvas.releasePointerCapture?.(e.pointerId);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.0014);
      const R = this.activeScaleSpec().radiusKm;
      this.pose.altitudeKm = Math.max(0.002, Math.min(R * 3.5, this.pose.altitudeKm * factor));
      // Smoothly transition into orbit mode if user scrolls far above atmosphere
      if (this.pose.altitudeKm > R * 0.45 && !this.pose.orbitMode) {
        this.pose.orbitMode = true;
        this.activeView.set('orbit');
      } else if (this.pose.altitudeKm <= R * 0.45 && this.pose.orbitMode) {
        this.pose.orbitMode = false;
        this.pose.pitchRad = -0.22;
        this.activeView.set('high-altitude');
      }
      this.updateAltitudeLabel();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    this.detachPointerControls = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }

  selectScale(spec: PlanetScaleSpec): void {
    this.activeScale.set(spec.id);
    this.activeScaleSpec.set(spec);
    this.pipeline?.setPlanetScale(spec);
    this.pose = defaultPoseFor(spec, this.activeView());
    this.gpuTimer.reset();
    this.updateAltitudeLabel();
  }

  selectView(view: PlanetViewId): void {
    this.activeView.set(view);
    this.pose = defaultPoseFor(this.activeScaleSpec(), view);
    // Give each view a tailored default sun angle so it immediately showcases the view!
    if (view === 'orbit') {
      this.sunElevation.set(14);
      this.sunAzimuth.set(112);
    } else if (view === 'ground') {
      this.sunElevation.set(15);
      this.sunAzimuth.set(338);
    } else if (view === 'fly-through') {
      this.sunElevation.set(12);
      this.sunAzimuth.set(18);
    } else {
      this.sunElevation.set(22);
      this.sunAzimuth.set(35);
    }
    this.pipeline?.setSunAngles(this.sunElevation(), this.sunAzimuth());
    this.pipeline?.invalidateHistory();
    this.gpuTimer.reset();
    this.updateAltitudeLabel();
  }

  setTemporalMode(mode: TemporalMode): void {
    this.temporalMode.set(mode);
    this.pipeline?.setTemporalMode(mode);
    this.gpuTimer.reset();
  }

  setScale(s: number): void {
    this.resolutionScale.set(s);
    this.pipeline?.setResolutionScale(s);
    this.gpuTimer.reset();
  }

  setCloudSteps(st: number): void {
    this.cloudSteps.set(st);
    if (this.pipeline) {
      this.pipeline.uCloudSteps.value = st;
      this.pipeline.invalidateHistory();
    }
    this.gpuTimer.reset();
  }

  onSunElevation(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.sunElevation.set(v);
    this.pipeline?.setSunAngles(v, this.sunAzimuth());
  }

  onSunAzimuth(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.sunAzimuth.set(v);
    this.pipeline?.setSunAngles(this.sunElevation(), v);
  }

  onCoverage(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.coverage.set(v);
    if (this.pipeline) {
      this.pipeline.uCoverage.value = v;
      this.pipeline.invalidateHistory();
    }
  }

  onGodrayStrength(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.godrayStrength.set(v);
    if (this.pipeline) {
      this.pipeline.uGodrayStrength.value = v;
      this.pipeline.invalidateHistory();
    }
  }

  onErosion(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.erosion.set(v);
    if (this.pipeline) {
      this.pipeline.uErosion.value = v;
      this.pipeline.invalidateHistory();
    }
  }

  onDensity(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.density.set(v);
    if (this.pipeline) {
      this.pipeline.uDensity.value = v;
      this.pipeline.invalidateHistory();
    }
  }

  onWindSpeed(e: Event): void {
    this.windSpeed.set(Number((e.target as HTMLInputElement).value));
  }

  private syncUniforms(): void {
    if (!this.pipeline) return;
    this.pipeline.setSunAngles(this.sunElevation(), this.sunAzimuth());
    this.pipeline.uCoverage.value = this.coverage();
    this.pipeline.uGodrayStrength.value = this.godrayStrength();
    this.pipeline.uErosion.value = this.erosion();
    this.pipeline.uDensity.value = this.density();
    this.pipeline.uCloudSteps.value = this.cloudSteps();
  }

  private updateAltitudeLabel(): void {
    const altKm = this.pose.altitudeKm;
    if (altKm < 1) {
      this.altitudeLabel.set(`${(altKm * 1000).toFixed(0)} m`);
    } else if (altKm < 100) {
      this.altitudeLabel.set(`${altKm.toFixed(1)} km`);
    } else {
      this.altitudeLabel.set(`${Math.round(altKm).toLocaleString()} km`);
    }
  }
}
