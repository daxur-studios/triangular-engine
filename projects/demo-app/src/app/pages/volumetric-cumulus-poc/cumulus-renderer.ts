import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  clamp,
  dot,
  exp,
  float,
  fract,
  getViewPosition,
  int,
  max,
  min,
  mix,
  normalize,
  pow,
  rtt,
  screenCoordinate,
  smoothstep,
  texture3D,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { createCumulusDetail3DTexture } from './worley-3d-texture';

/* eslint-disable @typescript-eslint/no-explicit-any */

export type CumulusPresetId = 'golden-hour' | 'godrays' | 'silver-lining' | 'cloud-sea' | 'high-noon';

export interface CumulusPreset {
  readonly id: CumulusPresetId;
  readonly label: string;
  readonly cloudMode: number; // 0 = cumulus, 1 = anvil, 2 = cloud sea
  readonly sunElevationDeg: number;
  readonly sunAzimuthDeg: number;
  readonly density: number;
  readonly erosion: number;
  readonly godrayStrength: number;
  readonly multiScatter: number;
  readonly exposure: number;
  // All colors in LINEAR light space (Three.js RenderPipeline applies linear -> sRGB output encoding).
  readonly sunColor: readonly [number, number, number];
  readonly skyZenith: readonly [number, number, number];
  readonly skyMid: readonly [number, number, number];
  readonly skyHorizon: readonly [number, number, number];
  readonly shadowColor: readonly [number, number, number];
  readonly cameraPos: readonly [number, number, number];
  readonly cameraTarget: readonly [number, number, number];
}

export const CUMULUS_PRESETS: readonly CumulusPreset[] = [
  {
    id: 'golden-hour',
    label: 'Golden Hour Cumulus',
    cloudMode: 0,
    sunElevationDeg: 18,
    sunAzimuthDeg: 98, // Strong side-right golden sun -> luminous cream sunlit crests + deep indigo-violet shadows!
    density: 1.45,
    erosion: 1.0,
    godrayStrength: 0.75,
    multiScatter: 1.0,
    exposure: 1.08,
    sunColor: [2.65, 1.72, 0.98],
    skyZenith: [0.052, 0.058, 0.098],
    skyMid: [0.165, 0.138, 0.148],
    skyHorizon: [0.39, 0.255, 0.175],
    shadowColor: [0.032, 0.030, 0.062],
    cameraPos: [0.18, 0.14, 3.25],
    cameraTarget: [-0.04, 0.22, 0.0],
  },
  {
    id: 'godrays',
    label: 'Dramatic Godrays',
    cloudMode: 0,
    sunElevationDeg: 14,
    sunAzimuthDeg: 182, // Sun tucked directly behind the main cumulus turret -> bright volumetric shafts!
    density: 1.55,
    erosion: 1.04,
    godrayStrength: 1.85,
    multiScatter: 1.0,
    exposure: 1.04,
    sunColor: [2.75, 1.58, 0.72],
    skyZenith: [0.024, 0.032, 0.068],
    skyMid: [0.098, 0.076, 0.104],
    skyHorizon: [0.34, 0.175, 0.096],
    shadowColor: [0.022, 0.024, 0.050],
    cameraPos: [0.14, -0.05, 3.35],
    cameraTarget: [-0.04, 0.22, 0.0],
  },
  {
    id: 'silver-lining',
    label: 'Silver Lining',
    cloudMode: 1,
    sunElevationDeg: 18,
    sunAzimuthDeg: 170,
    density: 1.65,
    erosion: 1.02,
    godrayStrength: 1.35,
    multiScatter: 1.05,
    exposure: 1.02,
    sunColor: [2.5, 1.98, 1.45],
    skyZenith: [0.016, 0.028, 0.066],
    skyMid: [0.058, 0.074, 0.122],
    skyHorizon: [0.22, 0.21, 0.24],
    shadowColor: [0.018, 0.024, 0.052],
    cameraPos: [0.18, 0.08, 3.85],
    cameraTarget: [0.0, 0.26, 0.0],
  },
  {
    id: 'cloud-sea',
    label: 'Cloud Sea / Deck',
    cloudMode: 2,
    sunElevationDeg: 11,
    sunAzimuthDeg: 190,
    density: 1.45,
    erosion: 1.0,
    godrayStrength: 1.15,
    multiScatter: 1.0,
    exposure: 1.06,
    sunColor: [2.6, 1.48, 0.75],
    skyZenith: [0.024, 0.036, 0.080],
    skyMid: [0.095, 0.078, 0.112],
    skyHorizon: [0.36, 0.185, 0.102],
    shadowColor: [0.024, 0.026, 0.058],
    cameraPos: [0.0, 1.12, 4.45],
    cameraTarget: [0.0, 0.10, -2.0],
  },
  {
    id: 'high-noon',
    label: 'High Noon',
    cloudMode: 0,
    sunElevationDeg: 42,
    sunAzimuthDeg: 88, // Side-elevated midday sun -> razor-crisp sunlit white turrets + cool slate-blue shadows!
    density: 1.5,
    erosion: 1.02,
    godrayStrength: 0.45,
    multiScatter: 0.92,
    exposure: 0.98,
    sunColor: [2.25, 2.20, 2.10],
    skyZenith: [0.020, 0.10, 0.38],
    skyMid: [0.072, 0.22, 0.56],
    skyHorizon: [0.26, 0.44, 0.68],
    shadowColor: [0.042, 0.078, 0.175],
    cameraPos: [0.18, 0.14, 3.30],
    cameraTarget: [-0.04, 0.22, 0.0],
  },
];

/**
 * Standalone WebGPU/TSL procedural volumetric cumulus renderer with:
 * - Tileable 64^3 isotropic Perlin-Worley cellular volume (16 texels/cell on Worley F1 domes)
 * - Sculpted multi-turret cumulus cluster with 3 isotropic Worley cauliflower octaves & real sky-peeking gaps
 * - High-extinction crisp volumetric silhouettes + short-range floret self-shadowing + 3-order multi-scattering
 * - Adaptive empty-space skipping + true 3D volumetric crepuscular godrays
 * - Linear-light atmospheric sky dome + ACES filmic tone mapping
 */
export class CumulusPocPipeline {
  readonly pipeline: RenderPipeline;
  private readonly detailTexture = createCumulusDetail3DTexture(64);
  private scaledNode: any = null;
  private scale = 0.75;

  private readonly uProjectionInverse = uniform(new Matrix4());
  private readonly uCameraWorld = uniform(new Matrix4());
  private readonly uCameraPos = uniform(new Vector3());

  readonly uSunDir = uniform(new Vector3(0.3, 0.2, -0.9).normalize());
  readonly uCloudMode = uniform(0);
  readonly uDensity = uniform(1.45);
  readonly uErosion = uniform(1.0);
  readonly uGodrayStrength = uniform(0.75);
  readonly uMultiScatter = uniform(1.0);
  readonly uExposure = uniform(1.08);
  readonly uSeedOffset = uniform(new Vector3(0.17, 0.31, 0.43));
  readonly uWindOffset = uniform(new Vector3(0, 0, 0));
  readonly uCloudSteps = uniform(56);

  readonly uSunColor = uniform(new Vector3(2.65, 1.72, 0.98));
  readonly uSkyZenith = uniform(new Vector3(0.052, 0.058, 0.098));
  readonly uSkyMid = uniform(new Vector3(0.165, 0.138, 0.148));
  readonly uSkyHorizon = uniform(new Vector3(0.39, 0.255, 0.175));
  readonly uShadowColor = uniform(new Vector3(0.032, 0.030, 0.062));

  constructor(
    private readonly renderer: WebGPURenderer,
    private camera: PerspectiveCamera,
    initialScale = 0.75,
  ) {
    this.scale = initialScale;
    this.pipeline = new RenderPipeline(renderer);
    this.applyPreset(CUMULUS_PRESETS[0]);
    this.rebuild();
  }

  setCamera(camera: PerspectiveCamera): void {
    this.camera = camera;
  }

  setResolutionScale(scale: number): void {
    const clamped = Math.max(0.35, Math.min(1, scale));
    if (Math.abs(clamped - this.scale) < 1e-3) return;
    this.scale = clamped;
    this.rebuild();
  }

  getResolutionScale(): number {
    return this.scale;
  }

  setSunAngles(elevationDeg: number, azimuthDeg: number): void {
    const el = (elevationDeg * Math.PI) / 180;
    const az = (azimuthDeg * Math.PI) / 180;
    const cosEl = Math.cos(el);
    this.uSunDir.value.set(Math.sin(az) * cosEl, Math.sin(el), Math.cos(az) * cosEl).normalize();
  }

  setSeed(seed: number): void {
    const s = Math.abs(seed) + 1;
    this.uSeedOffset.value.set(
      ((s * 0.317) % 1) * 7.1,
      ((s * 0.613) % 1) * 5.3,
      ((s * 0.887) % 1) * 6.7,
    );
  }

  applyPreset(preset: CumulusPreset): void {
    this.uCloudMode.value = preset.cloudMode;
    this.setSunAngles(preset.sunElevationDeg, preset.sunAzimuthDeg);
    this.uDensity.value = preset.density;
    this.uErosion.value = preset.erosion;
    this.uGodrayStrength.value = preset.godrayStrength;
    this.uMultiScatter.value = preset.multiScatter;
    this.uExposure.value = preset.exposure;
    this.uSunColor.value.set(preset.sunColor[0], preset.sunColor[1], preset.sunColor[2]);
    this.uSkyZenith.value.set(preset.skyZenith[0], preset.skyZenith[1], preset.skyZenith[2]);
    this.uSkyMid.value.set(preset.skyMid[0], preset.skyMid[1], preset.skyMid[2]);
    this.uSkyHorizon.value.set(preset.skyHorizon[0], preset.skyHorizon[1], preset.skyHorizon[2]);
    this.uShadowColor.value.set(preset.shadowColor[0], preset.shadowColor[1], preset.shadowColor[2]);
  }

  advanceWind(dtSeconds: number, speed: number): void {
    if (speed <= 0) return;
    this.uWindOffset.value.x += dtSeconds * speed * 0.032;
    this.uWindOffset.value.y -= dtSeconds * speed * 0.010;
    this.uWindOffset.value.z += dtSeconds * speed * 0.016;
  }

  render(): void {
    this.camera.updateMatrixWorld();
    this.uProjectionInverse.value.copy(this.camera.projectionMatrixInverse);
    this.uCameraWorld.value.copy(this.camera.matrixWorld);
    this.uCameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.pipeline.render();
  }

  asEngineRenderPipeline(): { render(deltaTime: number): void; setSize(width: number, height: number, pixelRatio: number): void } {
    return {
      render: () => this.render(),
      setSize: () => undefined,
    };
  }

  rebuild(): void {
    this.scaledNode?.dispose?.();
    this.scaledNode = null;

    const tex = this.detailTexture;

    const intersectBox = (ro: any, invRd: any, bMin: any, bMax: any) => {
      const t0 = bMin.sub(ro).mul(invRd);
      const t1 = bMax.sub(ro).mul(invRd);
      const tMin: any = min(t0, t1);
      const tMax: any = max(t0, t1);
      const tNear = max(max(tMin.x, tMin.y), max(tMin.z, float(0)));
      const tFar = min(min(tMax.x, tMax.y), tMax.z);
      return vec2(tNear, tFar);
    };

    const remap01 = (v: any, lo: any) => clamp(v.sub(lo).div(max(float(0.06), float(1).sub(lo))), 0, 1);

    // Sculpted multi-turret convective envelope (zero texture fetches in empty air!).
    const evalMacroShape = (p: any) => {
      const shape = float(0).toVar();
      If(this.uCloudMode.lessThan(0.5), () => {
        const puff = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
          const d = p.sub(vec3(cx, cy, cz)).div(vec3(rx, ry, rz));
          return float(1).sub(dot(d, d)).max(0);
        };
        // Rich asymmetric cumulus with separated rising turrets & natural sky window between main peak & right shoulder.
        let m: any = puff(-0.22, 0.10, 0.0, 0.88, 0.62, 0.72); // Central core
        m = max(m, puff(-0.34, 0.68, -0.04, 0.58, 0.62, 0.54)); // Tall upper-left cauliflower peak
        m = max(m, puff(0.02, 0.82, 0.04, 0.44, 0.44, 0.42)); // Right-leaning crown overhang
        m = max(m, puff(0.54, 0.16, 0.14, 0.64, 0.54, 0.56)); // Sunlit right turret (leaves sky gap above!)
        m = max(m, puff(0.32, 0.44, -0.14, 0.42, 0.40, 0.40)); // Mid-right secondary crest
        m = max(m, puff(-0.88, -0.06, 0.14, 0.68, 0.48, 0.56)); // Left lower flank
        m = max(m, puff(-1.18, -0.22, -0.04, 0.56, 0.34, 0.44)); // Far-left trailing puff
        m = max(m, puff(1.06, -0.14, 0.02, 0.66, 0.36, 0.48)); // Right lower wing
        m = max(m, puff(1.48, -0.24, -0.08, 0.48, 0.26, 0.36)); // Far-right wispy tip
        m = max(m, puff(-0.56, 0.34, -0.24, 0.52, 0.46, 0.48)); // Back-left turret
        m = max(m, puff(0.08, -0.14, 0.32, 0.58, 0.40, 0.44)); // Foreground billow
        const baseCut = smoothstep(-0.46, -0.14, p.y);
        const topSoft = float(1).sub(smoothstep(1.08, 1.52, p.y));
        shape.assign(m.mul(baseCut).mul(topSoft));
      }).ElseIf(this.uCloudMode.lessThan(1.5), () => {
        const puff = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
          const d = p.sub(vec3(cx, cy, cz)).div(vec3(rx, ry, rz));
          return float(1).sub(dot(d, d)).max(0);
        };
        let m: any = puff(0.0, 0.05, 0.0, 1.02, 0.60, 0.80);
        m = max(m, puff(-0.14, 0.66, 0.0, 0.68, 0.66, 0.64));
        m = max(m, puff(0.24, 1.00, 0.05, 1.50, 0.36, 0.86));
        m = max(m, puff(-0.82, -0.10, 0.10, 0.80, 0.44, 0.66));
        m = max(m, puff(0.90, -0.12, -0.10, 0.82, 0.42, 0.64));
        shape.assign(m.mul(smoothstep(-0.46, -0.14, p.y)));
      }).Else(() => {
        const hMask = smoothstep(-0.48, -0.16, p.y).mul(float(1).sub(smoothstep(0.08, 0.46, p.y)));
        const radialFade = float(1).sub(smoothstep(7.2, 13.5, p.xz.length()));
        shape.assign(hMask.mul(radialFade));
      });
      return shape;
    };

    // Isotropic 3-octave Worley cauliflower density field:
    // Zero diagonal shear -> plump, rounded, high-contrast cumulus florets with real sky-peeking holes!
    const sampleCloud = (pos: any, highDetail: boolean) => {
      const density = float(0).toVar();
      const macro = evalMacroShape(pos);

      If(macro.greaterThan(0.015), () => {
        const wind = this.uWindOffset;
        const seed = this.uSeedOffset;

        // Octave 1 (Macro convective billows & sky holes): 4-cell Worley (16 texels/cell) at 0.36x world scale.
        const n1 = texture3D(tex, pos.mul(0.36).add(wind).add(seed.mul(0.31)));
        const baseShape = mix(
          macro,
          macro.mul(smoothstep(0.22, 0.78, n1.a)).mul(1.45),
          this.uCloudMode.greaterThan(1.5).toFloat(),
        );
        const macroBillow = n1.r.mul(0.55).add(n1.g.mul(0.45));
        const d = remap01(baseShape, float(1).sub(macroBillow).mul(0.56).mul(this.uErosion)).toVar();

        if (highDetail) {
          If(d.greaterThan(0.002), () => {
            // Octave 2 (Iconic medium cauliflower turrets): 4-cell Worley at 0.86x (~3.4 plump florets/unit).
            const n2 = texture3D(tex, pos.mul(0.86).add(wind.mul(1.35)).add(seed.mul(0.59)));
            const medBillow = n2.g.mul(0.68).add(n2.b.mul(0.32));
            d.assign(remap01(d, float(1).sub(medBillow).mul(0.52).mul(this.uErosion)));

            If(d.greaterThan(0.002), () => {
              // Octave 3 (Crisp fine cauliflower florets & lacy edge wisps): 4-cell + 8-cell Worley at 1.72x.
              const n3 = texture3D(tex, pos.mul(1.72).add(wind.mul(1.9)).add(seed.mul(0.89)));
              const fineBillow = n3.g.mul(0.55).add(n3.b.mul(0.45));
              const edgeWeight = mix(float(0.55), float(1.0), float(1).sub(d));
              d.assign(remap01(d, float(1).sub(fineBillow).mul(0.44).mul(edgeWeight).mul(this.uErosion)));
            });
          });
        }

        // Crisp photographic density ramp so cauliflower puffs have sharp sunlit edges instead of blurry cotton.
        const crisp = smoothstep(0.0, 0.42, d).mul(0.55).add(d.mul(0.45));
        density.assign(crisp.mul(2.4).mul(this.uDensity));
      });

      return density;
    };

    // Normalized Henyey-Greenstein phase (bounded so silver linings glow without blowing out interiors).
    const hg = (cosTheta: any, g: number) => {
      const g2 = g * g;
      return float(1 - g2).div(pow(max(float(0.02), float(1 + g2).sub(cosTheta.mul(2 * g))), 1.5).mul(4 * Math.PI));
    };

    // Linear-light atmospheric sky dome (dusty-violet zenith -> warm champagne horizon + directional solar glow).
    const evalSky = (rd: any) => {
      const up = clamp(rd.y, -1, 1);
      const upper = smoothstep(0.0, 0.52, max(up, 0));
      const midBand = smoothstep(0.0, 0.20, max(up, 0));
      const skyAbove = mix(this.uSkyHorizon, mix(this.uSkyMid, this.uSkyZenith, upper), midBand);
      const belowT = smoothstep(0.0, -0.58, up);
      const belowColor = mix(this.uSkyHorizon.mul(0.80), this.uShadowColor.mul(1.25), belowT);
      const baseSky = mix(skyAbove, belowColor, smoothstep(0.14, -0.22, up));

      const sunDot = max(dot(rd, this.uSunDir), 0);
      const atmosGlow = pow(sunDot, 3).mul(0.10).mul(float(1).sub(upper.mul(0.55)));
      const wideHalo = pow(sunDot, 11).mul(0.065);
      const tightHalo = pow(sunDot, 72).mul(0.16);
      const sunDisk = smoothstep(0.9992, 0.99985, sunDot).mul(2.8);
      return baseSky.add(this.uSunColor.mul(atmosGlow.add(wideHalo).add(tightHalo).add(sunDisk)));
    };

    const renderClouds = Fn(() => {
      const screenUv = uv();
      const viewRay = getViewPosition(screenUv, float(0.5), this.uProjectionInverse);
      const rd = normalize(this.uCameraWorld.mul(vec4(viewRay, 0)).xyz);
      const ro = this.uCameraPos;
      const invRd = vec3(1).div(rd.add(vec3(1e-6)));

      const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));

      const skyColor = evalSky(rd);
      const cosTheta = dot(rd, this.uSunDir);

      const isSea = this.uCloudMode.greaterThan(1.5);
      const bMin = mix(vec3(-2.15, -0.52, -1.55), vec3(-14.0, -0.54, -14.0), isSea.toFloat());
      const bMax = mix(vec3(2.15, 1.56, 1.55), vec3(14.0, 0.52, 14.0), isSea.toFloat());
      const hit = intersectBox(ro, invRd, bMin, bMax);
      const tStart = hit.x;
      const tEnd = hit.y;

      const cloudRgb = vec3(0).toVar();
      const transmittance = float(1).toVar();
      const firstHitT = float(100.0).toVar();

      // Bounded 3-lobe phase: crisp silver lining + warm forward + back scatter.
      const silverLobe = min(hg(cosTheta, 0.82), float(2.1)).mul(0.30);
      const fwdLobe = hg(cosTheta, 0.42).mul(1.85);
      const backLobe = hg(cosTheta, -0.25).mul(1.65);
      const phase = clamp(silverLobe.add(fwdLobe).add(backLobe), 0.16, 2.4);
      const fwd = smoothstep(-0.15, 0.95, cosTheta);

      If(tEnd.greaterThan(tStart), () => {
        const steps = this.uCloudSteps;
        const segLen = tEnd.sub(tStart);
        const dtBase = segLen.div(steps);
        const t = tStart.add(ign.mul(dtBase).mul(0.65)).toVar();

        Loop(int(steps.mul(1.45)), () => {
          If(t.greaterThanEqual(tEnd), () => {
            Break();
          });

          const pos = ro.add(rd.mul(t));
          const macro = evalMacroShape(pos);

          If(macro.lessThan(0.015), () => {
            // Fast empty-space skip outside the multi-turret cumulus envelope (0 texture fetches!).
            t.addAssign(dtBase.mul(1.65));
          }).Else(() => {
            const dt = dtBase.mul(0.62);
            const d = sampleCloud(pos, true);

            If(d.greaterThan(0.005), () => {
              If(firstHitT.greaterThan(50.0), () => {
                firstHitT.assign(t);
              });

              // 2 short-range HIGH-DETAIL floret shadow taps so every individual cauliflower puff casts crisp shadows!
              const odLocal = sampleCloud(pos.add(this.uSunDir.mul(0.042)), true).mul(0.085)
                .add(sampleCloud(pos.add(this.uSunDir.mul(0.115)), true).mul(0.145));

              // 3 medium/long-range macro shadow taps spanning ~1.6 units for deep turret-on-turret shadowing.
              const odMacro = sampleCloud(pos.add(this.uSunDir.mul(0.28)), false).mul(0.24)
                .add(sampleCloud(pos.add(this.uSunDir.mul(0.66)), false).mul(0.46))
                .add(sampleCloud(pos.add(this.uSunDir.mul(1.28)), false).mul(0.72));

              const od = odLocal.mul(2.15).add(odMacro);

              // Vertical + local-crevice sky occlusion for cool slate-indigo undersides & deep floret pockets.
              const upD = sampleCloud(pos.add(vec3(0, 0.22, 0)), false);
              const skyOpen = exp(upD.mul(-2.2)).mul(exp(odLocal.mul(-3.4)));
              const heightNorm = clamp(pos.y.add(0.46).div(1.62), 0, 1);

              // High-contrast 3-order Wrenninge multi-scattering + Beer-Powder cauliflower relief.
              const odScaled = od.mul(3.1);
              const direct = exp(odScaled.negate()).mul(phase);
              const order2 = exp(odScaled.mul(-0.26)).mul(mix(0.09, 0.30, fwd)).mul(this.uMultiScatter);
              const order3 = exp(odScaled.mul(-0.08)).mul(0.042).mul(this.uMultiScatter);
              const powder = float(1).sub(exp(odScaled.mul(-3.8)).mul(0.48).mul(float(1).sub(fwd.mul(0.78))));

              const sunLight = this.uSunColor.mul(direct.add(order2).add(order3)).mul(powder);
              const skyFill = mix(
                this.uShadowColor,
                this.uSkyMid.mul(0.88).add(this.uSkyHorizon.mul(0.20)),
                skyOpen.mul(0.70).add(heightNorm.mul(0.30)),
              );
              const groundBounce = this.uSkyHorizon.mul(0.075).mul(float(1).sub(heightNorm));
              const totalLight = sunLight.add(skyFill).add(groundBounce);

              // High extinction for crisp, photographic cauliflower puffs (also triggers early ray exit -> faster!).
              const stepTrans = exp(d.mul(dt).mul(-11.5));
              const scatter = totalLight.mul(float(1).sub(stepTrans));
              cloudRgb.addAssign(scatter.mul(transmittance));
              transmittance.mulAssign(stepTrans);

              If(transmittance.lessThan(0.015), () => {
                Break();
              });
            });

            t.addAssign(dt);
          });
        });
      });

      // True 3D Volumetric Godrays (crepuscular shafts cutting through the cloud's 3D shadow volume).
      const shafts = vec3(0).toVar();
      If(this.uGodrayStrength.greaterThan(0.001).and(cosTheta.greaterThan(0.12)), () => {
        const gMin = mix(vec3(-3.8, -1.4, -3.8), vec3(-11.0, -1.0, -11.0), isSea.toFloat());
        const gMax = mix(vec3(3.8, 2.2, 3.8), vec3(11.0, 1.8, 11.0), isSea.toFloat());
        const gHit = intersectBox(ro, invRd, gMin, gMax);
        const gStart = gHit.x;
        const gEnd = min(gHit.y, firstHitT.add(0.45));
        const invSun = vec3(1).div(this.uSunDir.add(vec3(1e-6)));

        If(gEnd.greaterThan(gStart), () => {
          const gSteps = 16;
          const gDt = gEnd.sub(gStart).div(gSteps);
          const shaftSum = float(0).toVar();
          const mie = pow(max(cosTheta, 0), 6).mul(0.55).add(pow(max(cosTheta, 0), 22).mul(1.15));

          Loop(gSteps, ({ i }: { i: any }) => {
            const gt = gStart.add(float(i).add(ign).mul(gDt));
            const airPos = ro.add(rd.mul(gt));
            const sHit = intersectBox(airPos, invSun, bMin, bMax);
            const sunVis = float(1).toVar();
            If(sHit.y.greaterThan(sHit.x), () => {
              const sSeg = min(sHit.y.sub(sHit.x), float(3.0));
              const d0 = sampleCloud(airPos.add(this.uSunDir.mul(sHit.x.add(sSeg.mul(0.22)))), false);
              const d1 = sampleCloud(airPos.add(this.uSunDir.mul(sHit.x.add(sSeg.mul(0.52)))), false);
              const d2 = sampleCloud(airPos.add(this.uSunDir.mul(sHit.x.add(sSeg.mul(0.82)))), false);
              sunVis.assign(exp(d0.add(d1).add(d2).mul(sSeg).mul(-3.6)));
            });
            const radialAir = exp(dot(airPos, airPos).mul(-0.14));
            shaftSum.addAssign(sunVis.mul(radialAir).mul(gDt));
          });

          const rayMask = float(0.18).add(transmittance.mul(0.82));
          shafts.assign(this.uSunColor.mul(shaftSum).mul(mie).mul(this.uGodrayStrength).mul(rayMask).mul(0.15));
        });
      });

      // Composite clouds over atmospheric sky + 3D volumetric godrays (linear light).
      const linearColor = skyColor.mul(transmittance).add(cloudRgb).add(shafts).mul(this.uExposure);

      // ACES filmic tone mapping (linear space; WebGPU RenderPipeline handles linear -> sRGB).
      const a = float(2.51);
      const b = float(0.03);
      const c = float(2.43);
      const d = float(0.59);
      const e = float(0.14);
      const mapped = clamp(
        linearColor.mul(linearColor.mul(a).add(b)).div(linearColor.mul(linearColor.mul(c).add(d)).add(e)),
        0,
        1,
      );
      const centered = screenUv.sub(0.5);
      const vig = float(1).sub(dot(centered, centered).mul(0.22));
      return vec4(mapped.mul(vig), 1);
    })();

    if (this.scale < 0.999) {
      this.scaledNode = rtt(renderClouds, null, null, { resolutionScale: this.scale });
      this.pipeline.outputNode = this.scaledNode;
    } else {
      this.pipeline.outputNode = renderClouds;
    }
    this.pipeline.needsUpdate = true;
  }

  dispose(): void {
    this.scaledNode?.dispose?.();
    this.scaledNode = null;
    this.detailTexture.dispose();
  }
}
