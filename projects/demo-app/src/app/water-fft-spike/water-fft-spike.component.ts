import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Color } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import { FlatTerrainComponent } from 'triangular-engine/lod-surface';
import {
  CASCADE_LENGTHS_M,
  OCEAN_SPECTRUM_DEFAULTS,
  generateOceanSpectrum,
  type IOceanSpectrumParams,
} from './core/ocean-spectrum';
import { OCEAN_GPU_UNIFORMS, createOceanFieldDriver, type IOceanFieldDriver } from './core/ocean-gpu';
import { OCEAN_WATER_UNIFORMS, createOceanFieldMaterial, createOceanFieldSource } from './core/ocean-water';
import { createFoamTexture } from './core/ocean-foam';

/** Plane edge length, metres. Long enough that the sea has to hand over to the far field well inside the view. */
const PLANE_SIZE_M = 100_000;

/** Haze behind the horizon, so the far water is judged against a sky. */
const SKY_BACKGROUND_HEX = 0xa9c8da;

/** Camera poses: position and look-at, metres. */
const CAMERA_POSES = [
  { id: 'eye', label: '2 m eye', position: [0, 2, 40], target: [0, 1, -110] },
  { id: 'near', label: '200 m', position: [0, 30, 200], target: [0, 0, -150] },
  { id: 'mid', label: '2 km', position: [0, 400, 2000], target: [0, 0, -1000] },
  { id: 'far', label: '20 km', position: [0, 3000, 20_000], target: [0, 0, 5000] },
] as const satisfies readonly {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}[];

/** One cascade's share of the surface slope variance, from its complex amplitudes: `Σ k²·|a|²`. */
function slopeVarianceOf(spectrum: ReturnType<typeof generateOceanSpectrum>): number {
  const amplitudes = spectrum.amplitudes;
  let total = 0;
  for (let band = 0; band < CASCADE_LENGTHS_M.length; band++) {
    const dk = (2 * Math.PI) / CASCADE_LENGTHS_M[band];
    const base = band * 128 * 128;
    for (let z = 0; z < 128; z++) {
      for (let x = 0; x < 128; x++) {
        const sx = x >= 64 ? x - 128 : x;
        const sz = z >= 64 ? z - 128 : z;
        const k = Math.hypot(sx * dk, sz * dk);
        const i = (base + z * 128 + x) * 4;
        total += k * k * (amplitudes[i] ** 2 + amplitudes[i + 1] ** 2);
      }
    }
  }
  return total;
}

/**
 * The reference ocean on the LOD surface: their spectrum, their per-frame GPU inverse transform, their cascade sizes.
 *
 * The earlier version of this page substituted its own 16-sine table for their three FFT cascades, which is why it
 * never looked like the demo it was copied from. This one runs their `evolve` and their Stockham passes every frame
 * through the engine's compute path, so the surface is their surface. Only the far field is ours, because their grid
 * stops at about a kilometre and a 100 km plane has to keep going without repeating.
 */
@Component({
  selector: 'app-water-fft-spike',
  imports: [EngineModule, FlatTerrainComponent],
  templateUrl: './water-fft-spike.component.html',
  styleUrl: './water-fft-spike.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    EngineService.provide({
      showFPS: true,
      gpuTiming: true,
      preferredRenderer: 'webgpu',
      webGpuRendererParameters: { antialias: false, reversedDepthBuffer: true },
    }),
  ],
  host: { class: 'flex-page' },
})
export class WaterFftSpikeComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly planeSizeM = PLANE_SIZE_M;
  protected readonly poses = CAMERA_POSES;
  protected readonly cameraTarget = signal<[number, number, number]>([0, 0, 0]);
  protected readonly cameraPosition = signal<[number, number, number]>([0, 30, 200]);

  /** Their demo's own slider defaults. */
  protected readonly params = signal<IOceanSpectrumParams>({ ...OCEAN_SPECTRUM_DEFAULTS });
  protected readonly spectrum = computed(() => generateOceanSpectrum(this.params()));

  private readonly sourceSignal = signal<ReturnType<typeof createOceanFieldSource> | undefined>(undefined);
  private readonly materialSignal = signal<ReturnType<typeof createOceanFieldMaterial> | undefined>(undefined);
  protected readonly source = this.sourceSignal.asReadonly();
  protected readonly material = this.materialSignal.asReadonly();

  protected readonly animating = signal(true);
  protected readonly foamOn = signal(true);
  protected readonly fadeOn = signal(true);
  protected readonly wireframe = signal(false);

  protected readonly seaState = computed(() => {
    const spectrum = this.spectrum();
    return {
      peak: `peak ${spectrum.peakWavelengthM.toFixed(0)} m / ${((2 * Math.PI) / Math.sqrt((2 * Math.PI * 9.81) / spectrum.peakWavelengthM)).toFixed(1)} s`,
      cascades: CASCADE_LENGTHS_M.join(' / ') + ' m',
    };
  });

  private readonly driver: IOceanFieldDriver;
  /** Their pre-baked foam pattern, generated once on the main thread at startup like their demo does. */
  private readonly foamTexture = createFoamTexture();
  private lastFrameMs = 0;
  private skySet = false;

  constructor() {
    this.driver = createOceanFieldDriver(this.spectrum());
    this.applySpectrum();

    const sub = this.engine.tick$.subscribe(() => {
      if (!this.skySet) {
        this.engine.scene.background = new Color(SKY_BACKGROUND_HEX);
        this.skySet = true;
      }
      const now = performance.now();
      const deltaS = this.lastFrameMs === 0 ? 1 / 60 : Math.min(0.1, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      OCEAN_GPU_UNIFORMS.deltaS.value = deltaS;
      if (this.animating()) OCEAN_GPU_UNIFORMS.timeS.value = (OCEAN_GPU_UNIFORMS.timeS.value as number) + deltaS;
      OCEAN_GPU_UNIFORMS.animate.value = 1;
      const renderer = this.engine.renderer as unknown as { compute?: (node: unknown) => void } | undefined;
      if (renderer?.compute) this.driver.step(renderer as { compute(node: unknown): void });
    });

    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.material()?.dispose();
      this.foamTexture.dispose();
    });
  }

  /** Pushes the sea state into the driver and the uniforms, and builds the surface the first time. */
  protected applySpectrum(): void {
    const spectrum = this.spectrum();
    this.driver.setSpectrum(spectrum);
    OCEAN_WATER_UNIFORMS.farRoughness.value = Math.sqrt(slopeVarianceOf(spectrum));
    const wind = [
      Math.sin((this.params().headingDeg * Math.PI) / 180),
      -Math.cos((this.params().headingDeg * Math.PI) / 180),
    ] as const;
    OCEAN_WATER_UNIFORMS.wind.value.set(...wind);
    // The foam pass gates and advects along the same wind; the two uniforms cannot be one object (the driver must not
    // import the material and the material must not own the compute uniforms), so the page keeps them equal.
    OCEAN_GPU_UNIFORMS.wind.value.set(...wind);
    if (!this.materialSignal()) {
      this.sourceSignal.set(createOceanFieldSource(this.driver.spatial));
      const material = createOceanFieldMaterial(this.driver.spatial, OCEAN_GPU_UNIFORMS.timeS, this.foamTexture);
      material.wireframe = this.wireframe();
      this.materialSignal.set(material);
      return;
    }
    const material = this.materialSignal();
    if (material) material.wireframe = this.wireframe();
  }

  protected onWindSpeed(event: Event): void {
    this.params.update((params) => ({ ...params, windSpeedMS: Number((event.target as HTMLInputElement).value) }));
    this.applySpectrum();
  }

  protected onPeakWavelength(event: Event): void {
    this.params.update((params) => ({
      ...params,
      automatic: false,
      peakWavelengthM: Number((event.target as HTMLInputElement).value),
    }));
    this.applySpectrum();
  }

  protected onFetch(event: Event): void {
    this.params.update((params) => ({ ...params, automatic: true, fetchKm: Number((event.target as HTMLInputElement).value) }));
    this.applySpectrum();
  }

  protected toggleAnimate(): void {
    this.animating.update((value) => !value);
  }

  protected toggleFoam(): void {
    this.foamOn.update((value) => !value);
    OCEAN_WATER_UNIFORMS.foam.value = this.foamOn() ? 1 : 0;
  }

  protected toggleFade(): void {
    this.fadeOn.update((value) => !value);
    OCEAN_WATER_UNIFORMS.fade.value = this.fadeOn() ? 1 : 0;
  }

  protected toggleWireframe(): void {
    this.wireframe.update((value) => !value);
    const material = this.materialSignal();
    if (material) material.wireframe = this.wireframe();
  }

  protected setPose(id: string): void {
    const pose = CAMERA_POSES.find((entry) => entry.id === id);
    if (!pose) return;
    this.cameraTarget.set([...pose.target]);
    this.cameraPosition.set([...pose.position]);
  }
}
