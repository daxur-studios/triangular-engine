import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PerspectiveCamera, type Vector3Tuple } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import { GpuTimer } from '../cloud-volumes-lab/gpu-timer';
import { CUMULUS_PRESETS, CumulusPocPipeline, type CumulusPreset, type CumulusPresetId } from './cumulus-renderer';

/**
 * Procedural 3D Worley-eroded volumetric cumulus + true 3D volumetric godrays POC (WebGPU / TSL).
 *
 * Evaluates multi-octave tileable 3D cellular erosion live per raymarch step (no blurry baked blob atlas),
 * 6-step logarithmic sun shadow marching with 3-order Wrenninge multi-scattering + Beer-Powder relief,
 * and true 3D world-space crepuscular light shafts through the cloud's shadow volume.
 */
@Component({
  standalone: true,
  selector: 'app-volumetric-cumulus-poc-page',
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
      <orbitControls
        [cameraPosition]="cameraPosition()"
        [target]="cameraTarget()"
        [near]="0.05"
        [far]="200"
      />

      <ng-template portalTarget="overlay" lane="topStart" [order]="10">
        <div class="panel">
          <div class="head">
            <a routerLink="/" class="back">← Demos</a>
            <span class="title">Volumetric Cumulus POC</span>
            <button type="button" class="toggle" (click)="collapsed.set(!collapsed())">
              {{ collapsed() ? 'Show' : 'Hide' }}
            </button>
          </div>

          <div class="metrics">
            <span>{{ backendLabel() }}</span>
            <span>GPU: <strong>{{ gpuMsText() }}</strong></span>
            <span>Scale: <strong>{{ resolutionScale() }}×</strong></span>
          </div>

          @if (!collapsed()) {
            <div class="section">
              <div class="section-label">Presets</div>
              <div class="btn-grid">
                @for (p of presets; track p.id) {
                  <button
                    type="button"
                    [class.active]="activePreset() === p.id"
                    (click)="selectPreset(p)"
                  >
                    {{ p.label }}
                  </button>
                }
              </div>
            </div>

            <div class="section">
              <div class="section-label">Resolution &amp; March Quality</div>
              <div class="btn-row">
                @for (s of [0.5, 0.75, 1.0]; track s) {
                  <button
                    type="button"
                    [class.active]="resolutionScale() === s"
                    (click)="setScale(s)"
                  >
                    {{ s }}×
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
                <input type="range" min="2" max="75" step="1" [value]="sunElevation()" (input)="onSunElevation($event)" />
              </label>
              <label>
                <span>Sun azimuth <b>{{ sunAzimuth().toFixed(0) }}°</b></span>
                <input type="range" min="0" max="360" step="1" [value]="sunAzimuth()" (input)="onSunAzimuth($event)" />
              </label>
              <label>
                <span>3D Godrays <b>{{ godrayStrength().toFixed(2) }}</b></span>
                <input type="range" min="0" max="3" step="0.05" [value]="godrayStrength()" (input)="onGodrayStrength($event)" />
              </label>
              <label>
                <span>Worley erosion <b>{{ erosion().toFixed(2) }}</b></span>
                <input type="range" min="0.4" max="1.6" step="0.02" [value]="erosion()" (input)="onErosion($event)" />
              </label>
              <label>
                <span>Density <b>{{ density().toFixed(2) }}</b></span>
                <input type="range" min="0.5" max="2.5" step="0.05" [value]="density()" (input)="onDensity($event)" />
              </label>
              <label>
                <span>Multi-scattering <b>{{ multiScatter().toFixed(2) }}</b></span>
                <input type="range" min="0" max="2" step="0.05" [value]="multiScatter()" (input)="onMultiScatter($event)" />
              </label>
              <label>
                <span>Seed <b>#{{ seed() }}</b></span>
                <input type="range" min="1" max="50" step="1" [value]="seed()" (input)="onSeed($event)" />
              </label>
              <label>
                <span>Wind drift <b>{{ windSpeed().toFixed(1) }}</b></span>
                <input type="range" min="0" max="2" step="0.1" [value]="windSpeed()" (input)="onWindSpeed($event)" />
              </label>
            </div>

            <div class="hint">Drag to orbit · Scroll to zoom · Right-drag to pan</div>
          }
        </div>
      </ng-template>
    </scene>
  `,
  styles: `
    :host {
      position: relative;
      background: #141822;
    }
    .panel {
      width: 300px;
      padding: 12px 14px;
      border-radius: 12px;
      background: rgba(14, 18, 28, 0.78);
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
    .title {
      font-weight: 700;
      font-size: 13px;
      flex: 1;
    }
    .toggle {
      background: rgba(255, 255, 255, 0.1);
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
      color: #cfd8ea;
    }
    .metrics strong {
      color: #ffd38a;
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
      color: #9aa7bf;
    }
    .btn-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px;
    }
    .btn-row {
      display: flex;
      gap: 4px;
      align-items: center;
    }
    .sep {
      width: 1px;
      height: 16px;
      background: rgba(255, 255, 255, 0.16);
      margin: 0 2px;
    }
    button {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #e6ecf8;
      border-radius: 7px;
      padding: 5px 7px;
      font-size: 11px;
      cursor: pointer;
      transition: background 0.12s, border-color 0.12s;
    }
    button:hover {
      background: rgba(255, 255, 255, 0.16);
    }
    button.active {
      background: rgba(255, 190, 110, 0.24);
      border-color: rgba(255, 200, 128, 0.72);
      color: #fff5e6;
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
      color: #d6dfef;
    }
    .sliders label span {
      display: flex;
      justify-content: space-between;
    }
    .sliders input[type='range'] {
      width: 100%;
      accent-color: #f3b562;
    }
    .hint {
      font-size: 10px;
      color: #8f9db5;
      text-align: center;
      padding-top: 2px;
    }
  `,
})
export class VolumetricCumulusPocPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly presets = CUMULUS_PRESETS;
  readonly collapsed = signal(false);
  readonly activePreset = signal<CumulusPresetId>('golden-hour');
  readonly resolutionScale = signal(0.75);
  readonly cloudSteps = signal(56);

  readonly sunElevation = signal(CUMULUS_PRESETS[0].sunElevationDeg);
  readonly sunAzimuth = signal(CUMULUS_PRESETS[0].sunAzimuthDeg);
  readonly godrayStrength = signal(CUMULUS_PRESETS[0].godrayStrength);
  readonly erosion = signal(CUMULUS_PRESETS[0].erosion);
  readonly density = signal(CUMULUS_PRESETS[0].density);
  readonly multiScatter = signal(CUMULUS_PRESETS[0].multiScatter);
  readonly seed = signal(18);
  readonly windSpeed = signal(0.2);

  readonly cameraPosition = signal<Vector3Tuple>([...CUMULUS_PRESETS[0].cameraPos] as Vector3Tuple);
  readonly cameraTarget = signal<Vector3Tuple>([...CUMULUS_PRESETS[0].cameraTarget] as Vector3Tuple);

  readonly backendLabel = signal('Initializing…');
  readonly gpuMsText = signal('n/a');

  private pocPipeline?: CumulusPocPipeline;
  private registeredPipeline?: { render(deltaTime: number): void; setSize(width: number, height: number, pixelRatio: number): void };
  private readonly gpuTimer = new GpuTimer(15, 24);

  constructor() {
    const sub = this.engine.tick$.subscribe((dt) => this.onTick(dt));
    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      if (this.registeredPipeline) {
        this.engine.unregisterRenderPipeline(this.registeredPipeline);
        this.registeredPipeline = undefined;
      }
      this.pocPipeline?.dispose();
      this.pocPipeline = undefined;
    });
  }

  private onTick(dt: number): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const renderer = this.engine.renderer as any;
    const camera = this.engine.camera$.value;
    if (!renderer || !camera || !(camera instanceof PerspectiveCamera)) return;

    if (!this.pocPipeline) {
      this.pocPipeline = new CumulusPocPipeline(renderer, camera, this.resolutionScale());
      this.pocPipeline.setSeed(this.seed());
      this.pocPipeline.uCloudSteps.value = this.cloudSteps();
      this.registeredPipeline = this.pocPipeline.asEngineRenderPipeline();
      this.engine.registerRenderPipeline(this.registeredPipeline);
      const isWebGpu = Boolean(renderer.backend?.isWebGPUBackend);
      this.backendLabel.set(isWebGpu ? 'WebGPU' : 'WebGL2');
    } else {
      this.pocPipeline.setCamera(camera);
    }

    this.pocPipeline.advanceWind(Math.min(dt, 0.1), this.windSpeed());
    this.gpuTimer.tick(renderer, () => {
      const avg = this.gpuTimer.render.average;
      this.gpuMsText.set(avg !== undefined ? `${avg.toFixed(2)} ms` : 'n/a');
    });
  }

  selectPreset(preset: CumulusPreset): void {
    this.activePreset.set(preset.id);
    this.sunElevation.set(preset.sunElevationDeg);
    this.sunAzimuth.set(preset.sunAzimuthDeg);
    this.godrayStrength.set(preset.godrayStrength);
    this.erosion.set(preset.erosion);
    this.density.set(preset.density);
    this.multiScatter.set(preset.multiScatter);
    this.cameraPosition.set([...preset.cameraPos] as Vector3Tuple);
    this.cameraTarget.set([...preset.cameraTarget] as Vector3Tuple);
    this.pocPipeline?.applyPreset(preset);
    this.gpuTimer.reset();
  }

  setScale(scale: number): void {
    this.resolutionScale.set(scale);
    this.pocPipeline?.setResolutionScale(scale);
    this.gpuTimer.reset();
  }

  setCloudSteps(steps: number): void {
    this.cloudSteps.set(steps);
    if (this.pocPipeline) this.pocPipeline.uCloudSteps.value = steps;
    this.gpuTimer.reset();
  }

  onSunElevation(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.sunElevation.set(v);
    this.pocPipeline?.setSunAngles(v, this.sunAzimuth());
  }

  onSunAzimuth(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.sunAzimuth.set(v);
    this.pocPipeline?.setSunAngles(this.sunElevation(), v);
  }

  onGodrayStrength(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.godrayStrength.set(v);
    if (this.pocPipeline) this.pocPipeline.uGodrayStrength.value = v;
  }

  onErosion(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.erosion.set(v);
    if (this.pocPipeline) this.pocPipeline.uErosion.value = v;
  }

  onDensity(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.density.set(v);
    if (this.pocPipeline) this.pocPipeline.uDensity.value = v;
  }

  onMultiScatter(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.multiScatter.set(v);
    if (this.pocPipeline) this.pocPipeline.uMultiScatter.value = v;
  }

  onSeed(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.seed.set(v);
    this.pocPipeline?.setSeed(v);
  }

  onWindSpeed(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    this.windSpeed.set(v);
  }
}
