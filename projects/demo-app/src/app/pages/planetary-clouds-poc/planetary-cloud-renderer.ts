import {
  ClampToEdgeWrapping,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  RenderTarget,
  Vector2,
  Vector3,
} from 'three';
import { NodeMaterial, QuadMesh, RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  min,
  mix,
  mod,
  normalize,
  pow,
  rtt,
  screenCoordinate,
  smoothstep,
  sqrt,
  texture,
  texture3D,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { createCumulusDetail3DTexture } from '../volumetric-cumulus-poc/worley-3d-texture';

/* eslint-disable @typescript-eslint/no-explicit-any */

export type PlanetScaleId = 'small' | 'medium' | 'large';
export type PlanetViewId = 'ground' | 'fly-through' | 'high-altitude' | 'orbit';
export type TemporalMode = 1 | 2 | 4;

const BAYER_2X2: readonly [number, number][] = [
  [0, 0],
  [1, 1],
  [1, 0],
  [0, 1],
];

const BAYER_4X4: readonly [number, number][] = [
  [0, 0], [2, 2], [2, 0], [0, 2],
  [1, 1], [3, 3], [3, 1], [1, 3],
  [1, 0], [3, 2], [3, 0], [1, 2],
  [0, 1], [2, 3], [2, 1], [0, 3],
];

export interface PlanetScaleSpec {
  readonly id: PlanetScaleId;
  readonly label: string;
  readonly ratioLabel: string;
  /** Planet radius in kilometers (1 unit in shader = 1 km). */
  readonly radiusKm: number;
  readonly cloudBaseKm: number;
  readonly cloudTopKm: number;
  readonly atmosphereTopKm: number;
  /** World-space Worley tile size for primary billows (km). */
  readonly detailTileKm: number;
  /** Frequency of macro planetary weather systems over the unit sphere. */
  readonly weatherFreq: number;
  /** Max raymarch distance inside the cloud shell (km). */
  readonly maxMarchKm: number;
  /** Max godray march distance in sub-cloud air (km). */
  readonly maxGodrayKm: number;
  /** Optical density multiplier tuned for shell thickness. */
  readonly densityScale: number;
}

export const PLANET_SCALES: readonly PlanetScaleSpec[] = [
  {
    id: 'small',
    label: 'Small (0.01× Earth)',
    ratioLabel: '63.7 km radius',
    radiusKm: 63.71,
    cloudBaseKm: 1.4,
    cloudTopKm: 4.6,
    atmosphereTopKm: 13.0,
    detailTileKm: 8.5,
    weatherFreq: 2.2,
    maxMarchKm: 36.0,
    maxGodrayKm: 20.0,
    densityScale: 1.15,
  },
  {
    id: 'medium',
    label: 'Medium (0.1× Earth)',
    ratioLabel: '637.1 km radius',
    radiusKm: 637.1,
    cloudBaseKm: 1.8,
    cloudTopKm: 6.8,
    atmosphereTopKm: 34.0,
    detailTileKm: 16.0,
    weatherFreq: 3.4,
    maxMarchKm: 85.0,
    maxGodrayKm: 36.0,
    densityScale: 0.72,
  },
  {
    id: 'large',
    label: 'Large (1× Earth)',
    ratioLabel: '6,371 km radius',
    radiusKm: 6371.0,
    cloudBaseKm: 2.0,
    cloudTopKm: 10.5,
    atmosphereTopKm: 88.0,
    detailTileKm: 14.0,
    weatherFreq: 5.2,
    maxMarchKm: 150.0,
    maxGodrayKm: 48.0,
    densityScale: 0.52,
  },
];

export interface PlanetCameraPose {
  /** Altitude above planet surface in km (float64). */
  altitudeKm: number;
  /** Surface latitude in radians (float64). */
  latRad: number;
  /** Surface longitude in radians (float64). */
  lonRad: number;
  /** Local look yaw in radians (0 = north / forward tangent). */
  yawRad: number;
  /** Local look pitch in radians (0 = level horizon, +pi/2 = zenith, -pi/2 = nadir). */
  pitchRad: number;
  /** Vertical FOV in degrees. */
  fovDeg: number;
  /** True when camera orbits around planet center rather than looking from local surface frame. */
  orbitMode: boolean;
}

export function defaultPoseFor(scale: PlanetScaleSpec, view: PlanetViewId): PlanetCameraPose {
  const thickness = scale.cloudTopKm - scale.cloudBaseKm;
  switch (view) {
    case 'ground':
      return {
        altitudeKm: 0.002, // 2 meters above ground!
        latRad: 0.28,
        lonRad: 0.42,
        yawRad: 0.0,
        pitchRad: 0.26, // Looking ~15 deg up into the cloud deck & godrays
        fovDeg: 58,
        orbitMode: false,
      };
    case 'fly-through':
      return {
        altitudeKm: scale.cloudBaseKm + thickness * 0.68,
        latRad: 0.31,
        lonRad: 0.46,
        yawRad: 0.14,
        pitchRad: 0.03, // Skimming across the sunlit cauliflower cumulus tops
        fovDeg: 60,
        orbitMode: false,
      };
    case 'high-altitude':
      return {
        altitudeKm: scale.cloudTopKm * 2.8,
        latRad: 0.28,
        lonRad: 0.42,
        yawRad: 0.0,
        pitchRad: -0.22, // Looking down over the curved cloud sea & limb
        fovDeg: 55,
        orbitMode: false,
      };
    case 'orbit':
      return {
        altitudeKm: scale.radiusKm * 1.75,
        latRad: 0.32,
        lonRad: 0.48,
        yawRad: 0.0,
        pitchRad: 0.0,
        fovDeg: 45,
        orbitMode: true,
      };
  }
}

/**
 * Planetary Volumetric Cloud + Atmosphere + 3D Godrays WebGPU/TSL Renderer.
 *
 * Uses double-precision CPU-precomputed camera-relative quadratic constants:
 *   c_sphere = (h - alt_s) * (2 * R + h + alt_s)
 * and cancellation-free altitude evaluation:
 *   alt(t) = x / (sqrt(R^2 + max(0, x)) + R),  x = c_ground + 2*b*t + t^2
 * so float32 GPU math keeps sub-meter precision from 2 m above ground to orbit
 * across Small (63.7 km), Medium (637 km), and Large Earth (6,371 km) planets.
 */
export class PlanetaryCloudPipeline {
  readonly pipeline: RenderPipeline;
  private readonly detailTexture = createCumulusDetail3DTexture(64);
  private readonly dummyTexture = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat);
  private scaledNode: any = null;
  private scaleFactor = 1.0;
  private temporalMode: TemporalMode = 4;
  private currentScale: PlanetScaleSpec = PLANET_SCALES[2];

  // Temporal reprojection render targets & quads
  private subTarget: RenderTarget | null = null;
  private historyTargets: [RenderTarget, RenderTarget] | null = null;
  private subMaterial: NodeMaterial | null = null;
  private subQuad: QuadMesh | null = null;
  private resolveMaterials: [NodeMaterial, NodeMaterial] | null = null;
  private resolveQuads: [QuadMesh, QuadMesh] | null = null;
  private displayTexNode: any = null;
  private temporalFrame = 0;
  private historyValid = false;
  private allocatedFullW = 0;
  private allocatedFullH = 0;
  private allocatedGrid: TemporalMode = 4;

  // Camera basis & float64-derived precision uniforms
  private readonly uCamUp = uniform(new Vector3(0, 1, 0));
  private readonly uCamForward = uniform(new Vector3(0, 0, -1));
  private readonly uCamRight = uniform(new Vector3(1, 0, 0));
  private readonly uCamTop = uniform(new Vector3(0, 1, 0));
  private readonly uAspectTanHalfFov = uniform(new Vector3(1.0, 0.55, 0)); // (tanHalfFov * aspect, tanHalfFov, 0)

  // Previous-frame camera basis for exact angular reprojection
  private readonly uPrevCamForward = uniform(new Vector3(0, 0, -1));
  private readonly uPrevCamRight = uniform(new Vector3(1, 0, 0));
  private readonly uPrevCamTop = uniform(new Vector3(0, 1, 0));
  private readonly uPrevAspectTanHalfFov = uniform(new Vector3(1.0, 0.55, 0));
  private prevCamUp = new Vector3(0, 1, 0);
  private prevCamAlt = 0.002;
  private hasPrevCamera = false;

  // Temporal uniforms
  private readonly uTemporalGrid = uniform(4);
  private readonly uBayerOffset = uniform(new Vector2(0, 0));
  private readonly uFullSize = uniform(new Vector2(1280, 720));
  private readonly uSubSize = uniform(new Vector2(320, 180));
  private readonly uHistoryValid = uniform(0);
  private readonly uMotionBlend = uniform(0);

  private readonly uCamDist = uniform(6371.002);
  private readonly uCamAlt = uniform(0.002);
  private readonly uRadius = uniform(6371.0);
  private readonly uCloudBase = uniform(2.0);
  private readonly uCloudTop = uniform(10.5);
  private readonly uAtmoTop = uniform(88.0);

  // Cancellation-free ray-sphere c constants: (h - alt_s) * (2R + h + alt_s)
  private readonly uCGround = uniform(0);
  private readonly uCCloudInner = uniform(0);
  private readonly uCCloudOuter = uniform(0);
  private readonly uCAtmo = uniform(0);

  // Float64-wrapped Worley phases so detail textures never jitter at 6,371 km
  private readonly uDetailTileKm = uniform(28.0);
  private readonly uMesoPhase = uniform(new Vector3(0, 0, 0));
  private readonly uDetailPhase = uniform(new Vector3(0, 0, 0));
  private readonly uFinePhase = uniform(new Vector3(0, 0, 0));

  // Scale-dependent marching & density parameters
  private readonly uWeatherFreq = uniform(5.2);
  private readonly uMaxMarchKm = uniform(190.0);
  private readonly uMaxGodrayKm = uniform(55.0);
  private readonly uDensityScale = uniform(0.44);

  // User-tunable parameters
  readonly uSunDir = uniform(new Vector3(0.4, 0.3, -0.85).normalize());
  readonly uCoverage = uniform(0.46);
  readonly uDensity = uniform(1.35);
  readonly uErosion = uniform(0.95);
  readonly uGodrayStrength = uniform(1.25);
  readonly uMultiScatter = uniform(1.0);
  readonly uCloudSteps = uniform(56);
  readonly uWindOffset = uniform(new Vector3(0, 0, 0));
  readonly uSeedOffset = uniform(new Vector3(0.23, 0.41, 0.67));

  private sunElevationDeg = 15;
  private sunAzimuthDeg = 338;

  constructor(
    private readonly renderer: WebGPURenderer,
    initialScale: PlanetScaleSpec = PLANET_SCALES[2],
    initialResScale = 1.0,
    initialTemporal: TemporalMode = 4,
  ) {
    this.scaleFactor = initialResScale;
    this.temporalMode = initialTemporal;
    this.uTemporalGrid.value = initialTemporal;
    this.dummyTexture.needsUpdate = true;
    this.pipeline = new RenderPipeline(renderer);
    this.setPlanetScale(initialScale);
    this.rebuild();
  }

  setPlanetScale(spec: PlanetScaleSpec): void {
    this.currentScale = spec;
    this.uRadius.value = spec.radiusKm;
    this.uCloudBase.value = spec.cloudBaseKm;
    this.uCloudTop.value = spec.cloudTopKm;
    this.uAtmoTop.value = spec.atmosphereTopKm;
    this.uDetailTileKm.value = spec.detailTileKm;
    this.uWeatherFreq.value = spec.weatherFreq;
    this.uMaxMarchKm.value = spec.maxMarchKm;
    this.uMaxGodrayKm.value = spec.maxGodrayKm;
    this.uDensityScale.value = spec.densityScale;
    this.invalidateHistory();
  }

  getPlanetScale(): PlanetScaleSpec {
    return this.currentScale;
  }

  setResolutionScale(scale: number): void {
    const clamped = Math.max(0.35, Math.min(1, scale));
    if (Math.abs(clamped - this.scaleFactor) < 1e-3) return;
    this.scaleFactor = clamped;
    this.invalidateHistory();
    if (this.temporalMode === 1) {
      this.rebuild();
    }
  }

  getResolutionScale(): number {
    return this.scaleFactor;
  }

  setTemporalMode(mode: TemporalMode): void {
    if (this.temporalMode === mode) return;
    this.temporalMode = mode;
    this.uTemporalGrid.value = mode;
    this.invalidateHistory();
    this.rebuild();
  }

  getTemporalMode(): TemporalMode {
    return this.temporalMode;
  }

  invalidateHistory(): void {
    this.historyValid = false;
    this.hasPrevCamera = false;
    this.uHistoryValid.value = 0;
  }

  setSunAngles(elevationDeg: number, azimuthDeg: number): void {
    if (Math.abs(elevationDeg - this.sunElevationDeg) > 1e-3 || Math.abs(azimuthDeg - this.sunAzimuthDeg) > 1e-3) {
      this.invalidateHistory();
    }
    this.sunElevationDeg = elevationDeg;
    this.sunAzimuthDeg = azimuthDeg;
  }

  setSeed(seed: number): void {
    const s = Math.abs(seed) + 1;
    this.uSeedOffset.value.set(
      ((s * 0.317) % 1) * 5.7,
      ((s * 0.613) % 1) * 4.3,
      ((s * 0.887) % 1) * 6.1,
    );
  }

  advanceWind(dtSeconds: number, speed: number): void {
    if (speed <= 0) return;
    this.uWindOffset.value.x += dtSeconds * speed * 0.012;
    this.uWindOffset.value.y += dtSeconds * speed * 0.003;
    this.uWindOffset.value.z += dtSeconds * speed * 0.007;
  }

  /**
   * Computes camera basis, sun direction in planet frame, and float64 cancellation-free
   * ray-sphere constants before rendering the frame.
   */
  updateCamera(pose: PlanetCameraPose, aspect: number): void {
    const R = this.currentScale.radiusKm;
    const h = Math.max(0.001, pose.altitudeKm);
    const camDist = R + h;

    // Unit vector from planet center to camera (float64)
    const cosLat = Math.cos(pose.latRad);
    const sinLat = Math.sin(pose.latRad);
    const cosLon = Math.cos(pose.lonRad);
    const sinLon = Math.sin(pose.lonRad);
    const upX = cosLat * cosLon;
    const upY = sinLat;
    const upZ = cosLat * sinLon;

    // Local East and North tangent vectors at camera's (lat, lon)
    const eastX = -sinLon;
    const eastY = 0;
    const eastZ = cosLon;
    const northX = -sinLat * cosLon;
    const northY = cosLat;
    const northZ = -sinLat * sinLon;

    let fwdX: number, fwdY: number, fwdZ: number;
    let rightX: number, rightY: number, rightZ: number;
    let topX: number, topY: number, topZ: number;

    if (pose.orbitMode) {
      // Looking straight back at planet center from orbit
      fwdX = -upX;
      fwdY = -upY;
      fwdZ = -upZ;
      rightX = eastX;
      rightY = eastY;
      rightZ = eastZ;
      topX = northX;
      topY = northY;
      topZ = northZ;
    } else {
      // Local horizon-aligned look frame: yaw around local up, pitch from horizon
      const cosYaw = Math.cos(pose.yawRad);
      const sinYaw = Math.sin(pose.yawRad);
      const cosPitch = Math.cos(pose.pitchRad);
      const sinPitch = Math.sin(pose.pitchRad);

      const horizX = northX * cosYaw + eastX * sinYaw;
      const horizY = northY * cosYaw + eastY * sinYaw;
      const horizZ = northZ * cosYaw + eastZ * sinYaw;

      fwdX = horizX * cosPitch + upX * sinPitch;
      fwdY = horizY * cosPitch + upY * sinPitch;
      fwdZ = horizZ * cosPitch + upZ * sinPitch;

      // right = normalize(cross(fwd, up))
      const rx = fwdY * upZ - fwdZ * upY;
      const ry = fwdZ * upX - fwdX * upZ;
      const rz = fwdX * upY - fwdY * upX;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      rightX = rx / rLen;
      rightY = ry / rLen;
      rightZ = rz / rLen;

      // top = cross(right, fwd)
      topX = rightY * fwdZ - rightZ * fwdY;
      topY = rightZ * fwdX - rightX * fwdZ;
      topZ = rightX * fwdY - rightY * fwdX;
    }

    // Snapshot previous camera basis before overwriting
    if (this.hasPrevCamera) {
      this.uPrevCamForward.value.copy(this.uCamForward.value);
      this.uPrevCamRight.value.copy(this.uCamRight.value);
      this.uPrevCamTop.value.copy(this.uCamTop.value);
      this.uPrevAspectTanHalfFov.value.copy(this.uAspectTanHalfFov.value);
    }

    this.uCamUp.value.set(upX, upY, upZ);
    this.uCamForward.value.set(fwdX, fwdY, fwdZ);
    this.uCamRight.value.set(rightX, rightY, rightZ);
    this.uCamTop.value.set(topX, topY, topZ);

    const tanHalfFov = Math.tan((pose.fovDeg * Math.PI) / 360);
    this.uAspectTanHalfFov.value.set(tanHalfFov * Math.max(0.2, aspect), tanHalfFov, 0);

    if (!this.hasPrevCamera) {
      this.uPrevCamForward.value.copy(this.uCamForward.value);
      this.uPrevCamRight.value.copy(this.uCamRight.value);
      this.uPrevCamTop.value.copy(this.uCamTop.value);
      this.uPrevAspectTanHalfFov.value.copy(this.uAspectTanHalfFov.value);
      this.prevCamUp.set(upX, upY, upZ);
      this.prevCamAlt = h;
      this.hasPrevCamera = true;
      this.uMotionBlend.value = 0;
    } else {
      // Detect camera translation (altitude zoom or orbit movement) so history blends cleanly without ghosting
      const altRelDelta = Math.abs(h - this.prevCamAlt) / Math.max(h, 0.5);
      const upDotPrev = this.prevCamUp.x * upX + this.prevCamUp.y * upY + this.prevCamUp.z * upZ;
      const latLonDelta = Math.acos(Math.max(-1, Math.min(1, upDotPrev)));
      const motion = Math.min(1, altRelDelta * 6.0 + latLonDelta * 18.0);
      this.uMotionBlend.value = motion > 0.002 ? Math.min(0.55, 0.12 + motion * 0.43) : 0.0;
      this.prevCamUp.set(upX, upY, upZ);
      this.prevCamAlt = h;
    }

    // Sun direction relative to the camera's local horizon frame (in local mode)
    // or a fixed dramatic terminator angle in orbit mode!
    const elRad = (this.sunElevationDeg * Math.PI) / 180;
    const azRad = (this.sunAzimuthDeg * Math.PI) / 180;
    const cosEl = Math.cos(elRad);
    const sinEl = Math.sin(elRad);
    const sunHorizX = northX * Math.cos(azRad) + eastX * Math.sin(azRad);
    const sunHorizY = northY * Math.cos(azRad) + eastY * Math.sin(azRad);
    const sunHorizZ = northZ * Math.cos(azRad) + eastZ * Math.sin(azRad);
    if (pose.orbitMode) {
      // In orbit, place sun off to the side/front so we see a dramatic lit crescent + terminator!
      const sX = Math.cos(azRad) * cosEl;
      const sY = sinEl;
      const sZ = Math.sin(azRad) * cosEl;
      this.uSunDir.value.set(sX, sY, sZ).normalize();
    } else {
      this.uSunDir.value
        .set(
          sunHorizX * cosEl + upX * sinEl,
          sunHorizY * cosEl + upY * sinEl,
          sunHorizZ * cosEl + upZ * sinEl,
        )
        .normalize();
    }

    // Float64 cancellation-free ray-sphere c constants: (h - alt_s) * (2R + h + alt_s)
    const twoR = 2 * R;
    this.uCamDist.value = camDist;
    this.uCamAlt.value = h;
    this.uCGround.value = h * (twoR + h);
    this.uCCloudInner.value = (h - this.currentScale.cloudBaseKm) * (twoR + h + this.currentScale.cloudBaseKm);
    this.uCCloudOuter.value = (h - this.currentScale.cloudTopKm) * (twoR + h + this.currentScale.cloudTopKm);
    this.uCAtmo.value = (h - this.currentScale.atmosphereTopKm) * (twoR + h + this.currentScale.atmosphereTopKm);

    // Float64-wrapped 3D Worley phases so camera world position never loses precision
    const pCamX = camDist * upX;
    const pCamY = camDist * upY;
    const pCamZ = camDist * upZ;
    const tile = this.currentScale.detailTileKm;
    const mesoTile = tile * 2.6;
    const fineTile = tile * 0.42;
    const wrap01 = (v: number) => v - Math.floor(v);
    this.uMesoPhase.value.set(wrap01(pCamX / mesoTile), wrap01(pCamY / mesoTile), wrap01(pCamZ / mesoTile));
    this.uDetailPhase.value.set(wrap01(pCamX / tile), wrap01(pCamY / tile), wrap01(pCamZ / tile));
    this.uFinePhase.value.set(wrap01(pCamX / fineTile), wrap01(pCamY / fineTile), wrap01(pCamZ / fineTile));
  }

  render(): void {
    if (this.temporalMode === 1) {
      this.pipeline.render();
      return;
    }

    const canvas = this.renderer.domElement as HTMLCanvasElement | undefined;
    const cw = canvas?.width || 1280;
    const ch = canvas?.height || 720;
    if (cw < 4 || ch < 4) return;

    this.ensureTemporalTargets(cw, ch);
    if (!this.subTarget || !this.historyTargets || !this.subQuad || !this.resolveQuads) {
      this.pipeline.render();
      return;
    }

    const grid = this.temporalMode;
    const table = grid === 2 ? BAYER_2X2 : BAYER_4X4;
    const [bx, by] = table[this.temporalFrame % table.length];
    this.uBayerOffset.value.set(bx, by);
    this.uHistoryValid.value = this.historyValid ? 1 : 0;

    const writeIdx = (this.temporalFrame & 1) as 0 | 1;
    const currTarget = this.historyTargets[writeIdx];
    const resolveQuad = this.resolveQuads[writeIdx];

    // Pass 1: Raymarch 1/(grid*grid) of the pixels into subTarget
    const prevRT = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.subTarget);
    this.subQuad.render(this.renderer);

    // Pass 2: Reproject previous history & merge fresh sub-grid pixels into currTarget
    this.renderer.setRenderTarget(currTarget);
    resolveQuad.render(this.renderer);

    // Pass 3: Present currTarget to the canvas via RenderPipeline
    this.renderer.setRenderTarget(prevRT);
    this.displayTexNode.value = currTarget.texture;
    this.pipeline.render();

    this.historyValid = true;
    this.temporalFrame++;
  }

  asEngineRenderPipeline(getPose: () => PlanetCameraPose): {
    render(deltaTime: number): void;
    setSize(width: number, height: number, pixelRatio: number): void;
  } {
    return {
      render: () => {
        const canvas = this.renderer.domElement as HTMLCanvasElement | undefined;
        const w = canvas?.clientWidth || canvas?.width || 1280;
        const h = canvas?.clientHeight || canvas?.height || 720;
        const aspect = h > 0 ? w / h : 16 / 9;
        this.updateCamera(getPose(), aspect);
        this.render();
      },
      setSize: () => undefined,
    };
  }

  dispose(): void {
    this.detailTexture.dispose();
    this.dummyTexture.dispose();
    this.disposeTemporalResources();
    this.scaledNode?.dispose?.();
    this.pipeline.dispose();
  }

  private disposeTemporalResources(): void {
    this.subTarget?.dispose();
    this.subTarget = null;
    if (this.historyTargets) {
      this.historyTargets[0].dispose();
      this.historyTargets[1].dispose();
      this.historyTargets = null;
    }
    this.subMaterial?.dispose();
    this.subMaterial = null;
    this.subQuad = null;
    if (this.resolveMaterials) {
      this.resolveMaterials[0].dispose();
      this.resolveMaterials[1].dispose();
      this.resolveMaterials = null;
    }
    this.resolveQuads = null;
    this.allocatedFullW = 0;
    this.allocatedFullH = 0;
  }

  private ensureTemporalTargets(canvasW: number, canvasH: number): void {
    const grid = this.temporalMode;
    const rawW = Math.max(grid * 4, Math.round(canvasW * this.scaleFactor));
    const rawH = Math.max(grid * 4, Math.round(canvasH * this.scaleFactor));
    const fullW = Math.ceil(rawW / grid) * grid;
    const fullH = Math.ceil(rawH / grid) * grid;
    const subW = Math.max(4, fullW / grid);
    const subH = Math.max(4, fullH / grid);

    if (
      this.subTarget &&
      this.historyTargets &&
      this.resolveQuads &&
      this.allocatedFullW === fullW &&
      this.allocatedFullH === fullH &&
      this.allocatedGrid === grid
    ) {
      return;
    }

    const rtOpts = {
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
      depthBuffer: false,
      generateMipmaps: false,
    };

    if (!this.subTarget) {
      this.subTarget = new RenderTarget(subW, subH, rtOpts);
    } else {
      this.subTarget.setSize(subW, subH);
    }

    if (!this.historyTargets) {
      this.historyTargets = [
        new RenderTarget(fullW, fullH, rtOpts),
        new RenderTarget(fullW, fullH, rtOpts),
      ];
    } else {
      this.historyTargets[0].setSize(fullW, fullH);
      this.historyTargets[1].setSize(fullW, fullH);
    }

    if (!this.resolveMaterials) {
      // Two resolve passes with fixed texture bindings: [0] reads history[1] -> writes history[0],
      // [1] reads history[0] -> writes history[1], avoiding per-frame TextureNode cloning issues.
      const mat0 = new NodeMaterial();
      mat0.fragmentNode = this.buildResolveShaderNode(this.subTarget.texture, this.historyTargets[1].texture);
      const mat1 = new NodeMaterial();
      mat1.fragmentNode = this.buildResolveShaderNode(this.subTarget.texture, this.historyTargets[0].texture);
      this.resolveMaterials = [mat0, mat1];
      this.resolveQuads = [new QuadMesh(mat0), new QuadMesh(mat1)];
    }

    this.allocatedFullW = fullW;
    this.allocatedFullH = fullH;
    this.allocatedGrid = grid;
    this.uFullSize.value.set(fullW, fullH);
    this.uSubSize.value.set(subW, subH);
    this.invalidateHistory();
  }

  private rebuild(): void {
    this.scaledNode?.dispose?.();
    this.scaledNode = null;

    if (this.temporalMode === 1) {
      const output = this.buildShaderNode(false);
      if (this.scaleFactor < 0.999) {
        this.scaledNode = rtt(output, null, null, { resolutionScale: this.scaleFactor });
        this.pipeline.outputNode = this.scaledNode;
      } else {
        this.pipeline.outputNode = output;
      }
      this.pipeline.needsUpdate = true;
      return;
    }

    // Build Pass 1 (sub-grid raymarch) once
    if (!this.subMaterial) {
      this.subMaterial = new NodeMaterial();
      this.subMaterial.fragmentNode = this.buildShaderNode(true);
      this.subQuad = new QuadMesh(this.subMaterial);
    }

    this.displayTexNode = texture(this.dummyTexture, uv());
    this.pipeline.outputNode = this.displayTexNode;
    this.pipeline.needsUpdate = true;
  }

  private buildResolveShaderNode(subTexture: any, prevHistoryTexture: any): any {
    const uTemporalGrid = this.uTemporalGrid;
    const uBayerOffset = this.uBayerOffset;
    const uFullSize = this.uFullSize;
    const uSubSize = this.uSubSize;
    const uHistoryValid = this.uHistoryValid;
    const uMotionBlend = this.uMotionBlend;
    const uCamForward = this.uCamForward;
    const uCamRight = this.uCamRight;
    const uCamTop = this.uCamTop;
    const uAspectTanHalfFov = this.uAspectTanHalfFov;
    const uPrevCamForward = this.uPrevCamForward;
    const uPrevCamRight = this.uPrevCamRight;
    const uPrevCamTop = this.uPrevCamTop;
    const uPrevAspectTanHalfFov = this.uPrevAspectTanHalfFov;

    const resolveFn = Fn(() => {
      const px = floor(screenCoordinate.xy);
      const fullUv = px.add(0.5).div(uFullSize);

      // Exact cell in subTarget that corresponds to this full-res pixel
      const cell = floor(px.div(uTemporalGrid));
      const exactSubUv = cell.add(0.5).div(uSubSize);
      const freshExact = texture(subTexture, exactSubUv).rgb;
      const freshBilinear = texture(subTexture, fullUv).rgb;

      // Check whether this full-res pixel was freshly raymarched on the current Bayer frame
      const cellLocal = mod(px, uTemporalGrid);
      const isFresh = cellLocal.x
        .sub(uBayerOffset.x)
        .abs()
        .lessThan(0.25)
        .and(cellLocal.y.sub(uBayerOffset.y).abs().lessThan(0.25));

      const outCol = freshBilinear.toVar();

      If(uHistoryValid.greaterThan(0.5), () => {
        If(isFresh, () => {
          outCol.assign(freshExact);
        }).Else(() => {
          // Reconstruct current ray direction in planet-center space
          const ndc = vec2(fullUv.x.mul(2).sub(1), float(1).sub(fullUv.y.mul(2)));
          const rd = normalize(
            uCamForward
              .add(uCamRight.mul(ndc.x.mul(uAspectTanHalfFov.x)))
              .add(uCamTop.mul(ndc.y.mul(uAspectTanHalfFov.y))),
          );

          // Exact angular reprojection into previous frame's screen UV
          const prevFwd = dot(rd, uPrevCamForward);
          const prevNdcX = dot(rd, uPrevCamRight).div(max(prevFwd, float(1e-4)).mul(uPrevAspectTanHalfFov.x));
          const prevNdcY = dot(rd, uPrevCamTop).div(max(prevFwd, float(1e-4)).mul(uPrevAspectTanHalfFov.y));
          const prevUv = vec2(prevNdcX.mul(0.5).add(0.5), float(0.5).sub(prevNdcY.mul(0.5)));

          const inBounds = prevFwd
            .greaterThan(0.01)
            .and(prevUv.x.greaterThan(0.001))
            .and(prevUv.x.lessThan(0.999))
            .and(prevUv.y.greaterThan(0.001))
            .and(prevUv.y.lessThan(0.999));

          If(inBounds, () => {
            const prevCol = texture(prevHistoryTexture, prevUv).rgb;

            // 5-tap cross neighborhood clamp on subTarget to prevent ghosting during fast motion
            const texel = vec2(1, 1).div(uSubSize);
            const c0 = freshBilinear;
            const cL = texture(subTexture, clamp(fullUv.sub(vec2(texel.x, 0)), 0, 1)).rgb;
            const cR = texture(subTexture, clamp(fullUv.add(vec2(texel.x, 0)), 0, 1)).rgb;
            const cU = texture(subTexture, clamp(fullUv.sub(vec2(0, texel.y)), 0, 1)).rgb;
            const cD = texture(subTexture, clamp(fullUv.add(vec2(0, texel.y)), 0, 1)).rgb;
            const cMin = min(c0, min(min(cL, cR), min(cU, cD)));
            const cMax = max(c0, max(max(cL, cR), max(cU, cD)));
            // Relax clamp margin when camera is steady so all 16 Bayer sub-pixels converge to razor-sharp native 1x detail
            const pad = cMax.sub(cMin).mul(mix(float(0.65), float(0.10), clamp(uMotionBlend.mul(2.5), 0, 1)));
            const clampedPrev = clamp(prevCol, cMin.sub(pad), cMax.add(pad));

            outCol.assign(mix(clampedPrev, freshBilinear, uMotionBlend));
          });
        });
      }).Else(() => {
        outCol.assign(isFresh.select(freshExact, freshBilinear));
      });

      return vec4(outCol, float(1));
    });

    return resolveFn();
  }

  private buildShaderNode(useTemporalSubgrid: boolean): any {
    const tex3D = this.detailTexture;
    const uCamUp = this.uCamUp;
    const uCamForward = this.uCamForward;
    const uCamRight = this.uCamRight;
    const uCamTop = this.uCamTop;
    const uAspectTanHalfFov = this.uAspectTanHalfFov;
    const uCamDist = this.uCamDist;
    const uCamAlt = this.uCamAlt;
    const uRadius = this.uRadius;
    const uCloudBase = this.uCloudBase;
    const uCloudTop = this.uCloudTop;
    const uAtmoTop = this.uAtmoTop;
    const uCGround = this.uCGround;
    const uCCloudInner = this.uCCloudInner;
    const uCCloudOuter = this.uCCloudOuter;
    const uCAtmo = this.uCAtmo;
    const uDetailTileKm = this.uDetailTileKm;
    const uMesoPhase = this.uMesoPhase;
    const uDetailPhase = this.uDetailPhase;
    const uFinePhase = this.uFinePhase;
    const uWeatherFreq = this.uWeatherFreq;
    const uMaxMarchKm = this.uMaxMarchKm;
    const uMaxGodrayKm = this.uMaxGodrayKm;
    const uDensityScale = this.uDensityScale;
    const uSunDir = this.uSunDir;
    const uCoverage = this.uCoverage;
    const uDensity = this.uDensity;
    const uErosion = this.uErosion;
    const uGodrayStrength = this.uGodrayStrength;
    const uMultiScatter = this.uMultiScatter;
    const uCloudSteps = this.uCloudSteps;
    const uWindOffset = this.uWindOffset;
    const uSeedOffset = this.uSeedOffset;

    const remap01 = (v: any, lo: any, hi: any) => clamp(v.sub(lo).div(max(hi.sub(lo), float(1e-4))), 0, 1);

    const hgPhase = (cosTheta: any, g: any) => {
      const g2 = g.mul(g);
      const denom = max(float(1).add(g2).sub(g.mul(2).mul(cosTheta)), float(0.004));
      return float(1).sub(g2).div(pow(denom, float(1.5)).mul(4 * Math.PI));
    };

    // Analytical ray-sphere hit using precomputed float64 c = |P_cam|^2 - R_s^2
    // Returns vec2(tNear, tFar); tFar < 0 means miss.
    const intersectSphere = (b: any, cVal: any) => {
      const disc = b.mul(b).sub(cVal);
      const hit = disc.greaterThanEqual(0);
      const s = sqrt(max(disc, float(0)));
      const t0 = b.negate().sub(s);
      const t1 = b.negate().add(s);
      return vec2(hit.select(t0, float(-1)), hit.select(t1, float(-1)));
    };

    // Cancellation-free altitude at ray parameter t (in km above surface)
    const altitudeAt = (t: any, b: any) => {
      const x = uCGround.add(b.mul(2).mul(t)).add(t.mul(t));
      const rSqPlusX = max(uRadius.mul(uRadius).add(x), float(1));
      return x.div(sqrt(rSqPlusX).add(uRadius));
    };

    // Unit sphere direction at ray parameter t (smooth & exact from 2 m to orbit)
    const sphereDirAt = (t: any, rd: any) => {
      return normalize(uCamUp.add(rd.mul(t.div(uCamDist))));
    };

    // 3D volumetric cloud density at ray parameter t (km) along ray rd (with optional world offset along sun)
    const samplePlanetCloud = (t: any, rd: any, sunOffsetKm: any, highDetail: boolean, isOrbit: any) => {
      // Shift ray point along sunDir if evaluating shadow tap
      const localPos = rd.mul(t).add(uSunDir.mul(sunOffsetKm));
      // Exact x = |P_cam + localPos|^2 - R^2 = c_ground + 2 * camDist * dot(camUp, localPos) + dot(localPos, localPos)
      const x = uCGround.add(uCamDist.mul(2).mul(dot(uCamUp, localPos))).add(dot(localPos, localPos));
      const rSqPlusX = max(uRadius.mul(uRadius).add(x), float(1));
      const alt = x.div(sqrt(rSqPlusX).add(uRadius));

      const thickness = max(uCloudTop.sub(uCloudBase), float(0.1));
      const hNorm = alt.sub(uCloudBase).div(thickness);
      const inBand = hNorm.greaterThan(0).and(hNorm.lessThan(1));

      // Flat cumulus condensation base + rounded billowing anvil/dome top
      const baseGrad = smoothstep(0.0, 0.14, hNorm);
      const topGrad = float(1).sub(smoothstep(0.60, 1.0, hNorm));
      const heightProfile = baseGrad.mul(topGrad);

      // 1) Planetary macro weather belts on unit sphere (1 texture fetch — fast empty-space skip!)
      const sDir = normalize(uCamUp.add(localPos.div(uCamDist)));
      const weatherCoord = sDir.mul(uWeatherFreq).add(uSeedOffset.mul(0.25)).add(uWindOffset.mul(0.14));
      const wMain = texture3D(tex3D, weatherCoord.mul(0.24));
      const macroWeather = wMain.a.mul(0.72).add(wMain.r.mul(0.28));

      // 2) Mesoscale cumulus field (breaks giant planetary fronts into distinct cumulus clouds with blue sky gaps!)
      const mesoTile = uDetailTileKm.mul(2.6);
      const uvwMeso = uMesoPhase.add(localPos.div(mesoTile)).add(uWindOffset.mul(0.45));
      const nMeso = texture3D(tex3D, uvwMeso);
      const mesoCells = nMeso.r.mul(0.60).add(nMeso.g.mul(0.40));

      // Blend: in Orbit, macro planetary weather dominates (clean synoptic fronts, no sub-pixel stippling);
      // near Ground / Cloud Deck / High Altitude, mesoscale cumulus cells dominate (broken cumulus + godray gaps!).
      const combinedField = mix(
        mesoCells.mul(0.74).add(macroWeather.mul(0.26)),
        macroWeather.mul(0.84).add(wMain.g.mul(0.16)),
        isOrbit,
      );

      // Coverage threshold: local view uses a tighter threshold on the plump Worley domes so
      // 0.46 coverage produces discrete broken cumulus towers with wide clear-sky gaps for godrays!
      const covLoLocal = float(0.95).sub(uCoverage.mul(0.42));
      const covLoOrbit = float(0.84).sub(uCoverage.mul(0.50));
      const covLo = mix(covLoLocal, covLoOrbit, isOrbit);
      const covHi = covLo.add(mix(float(0.18), float(0.26), isOrbit));
      const macroMask = remap01(combinedField, covLo, covHi);
      const baseDensity = macroMask.mul(heightProfile);

      if (!highDetail) {
        return inBand.select(clamp(baseDensity.mul(uDensity).mul(0.95), 0, 1), float(0));
      }

      // Distance-adaptive LOD: smoothly drop sub-pixel Worley detail when viewing from space orbit
      const localLod = float(1).sub(isOrbit);

      // Float64-anchored 3D Worley cauliflower coordinates (zero jitter at 6,371 km!)
      const uvwCoarse = uDetailPhase.add(localPos.div(uDetailTileKm)).add(uWindOffset);
      const nCoarse = texture3D(tex3D, uvwCoarse);
      const billowCoarse = mix(nCoarse.g, nCoarse.r, float(0.34));
      const erode1 = float(1).sub(billowCoarse).mul(0.48).mul(uErosion).mul(localLod.mul(0.75).add(0.25));
      const d1 = remap01(baseDensity, erode1, float(1));

      // Fine cauliflower florets (only evaluated when near ground / cloud deck / high altitude)
      const fineTile = uDetailTileKm.mul(0.42);
      const uvwFine = uFinePhase.add(localPos.div(fineTile)).add(uWindOffset.mul(1.35));
      const nFine = texture3D(tex3D, uvwFine);
      const floretFine = mix(nFine.g, nFine.b, float(0.45));
      const edgeWeight = float(1).sub(d1).mul(0.68).add(0.32);
      const erode2 = float(1).sub(floretFine).mul(0.36).mul(uErosion).mul(edgeWeight).mul(localLod);
      const d2 = remap01(d1, erode2, float(1));

      // Crisp volumetric silhouette + gentle near-camera clear radius so Cloud Deck never blinds the camera
      const nearClear = smoothstep(thickness.mul(0.04), thickness.mul(0.24), t);
      const shaped = smoothstep(0.015, 0.42, d2).mul(nearClear);
      return inBand.select(clamp(shaped.mul(uDensity), 0, 1), float(0));
    };

    // Analytic Rayleigh + Mie atmosphere sky color for a ray segment
    const evalAtmosphere = (rd: any, sunDir: any, hitGround: any, tEnd: any, isOrbit: any) => {
      const upDot = dot(rd, uCamUp);
      const sunUp = dot(uSunDir, uCamUp);
      const cosSun = dot(rd, sunDir);
      const dayFactor = smoothstep(-0.18, 0.22, sunUp);
      const sunsetFactor = smoothstep(-0.15, 0.12, sunUp).mul(float(1).sub(smoothstep(0.12, 0.45, sunUp)));

      // Zenith-to-horizon gradient when inside atmosphere
      const horizonMix = pow(float(1).sub(clamp(upDot, 0, 1)), float(3.2));
      const zenithDay = vec3(0.032, 0.125, 0.42);
      const horizonDay = vec3(0.32, 0.50, 0.74);
      const zenithSunset = vec3(0.035, 0.048, 0.12);
      const horizonSunset = vec3(0.75, 0.34, 0.14);
      const zenithNight = vec3(0.004, 0.007, 0.018);
      const horizonNight = vec3(0.012, 0.018, 0.036);

      const zenith = mix(zenithNight, mix(zenithDay, zenithSunset, sunsetFactor), dayFactor);
      const horizon = mix(horizonNight, mix(horizonDay, horizonSunset, sunsetFactor), dayFactor);
      const localSky = mix(zenith, horizon, horizonMix);

      // Mie solar aureole & crisp sun disk
      const mieHalo = pow(max(cosSun, float(0)), float(12)).mul(mix(vec3(0.28, 0.26, 0.22), vec3(0.65, 0.30, 0.12), sunsetFactor)).mul(dayFactor);
      const sunDisk = smoothstep(0.9992, 0.99985, cosSun).mul(vec3(6.0, 5.2, 4.2)).mul(dayFactor);

      // Deep space background with subtle stars when high/orbit
      const spaceBg = vec3(0.003, 0.005, 0.011).add(sunDisk.mul(float(1).sub(hitGround)));

      // Blend from local atmosphere sky to space as camera climbs above atmosphere
      const atmoPresence = float(1).sub(smoothstep(uAtmoTop.mul(0.25), uAtmoTop.mul(1.15), uCamAlt));
      const baseSky = mix(spaceBg, localSky.add(mieHalo).add(sunDisk.mul(float(1).sub(hitGround))), atmoPresence);
      return baseSky;
    };

    const uTemporalGrid = this.uTemporalGrid;
    const uBayerOffset = this.uBayerOffset;
    const uFullSize = this.uFullSize;

    const renderFn = Fn(() => {
      // In temporal mode, map each sub-grid pixel to its exact full-resolution Bayer pixel center
      const fullPix = useTemporalSubgrid
        ? floor(screenCoordinate.xy).mul(uTemporalGrid).add(uBayerOffset)
        : floor(screenCoordinate.xy);
      const fragUv = useTemporalSubgrid
        ? fullPix.add(0.5).div(uFullSize)
        : uv();
      // WebGPU fullscreen uv().y = 0 at TOP, 1 at BOTTOM -> flip Y so +ndc.y points UP!
      const ndc = vec2(fragUv.x.mul(2).sub(1), float(1).sub(fragUv.y.mul(2)));
      // Reconstruct world-space ray direction from float64-derived camera basis
      const rd = normalize(
        uCamForward
          .add(uCamRight.mul(ndc.x.mul(uAspectTanHalfFov.x)))
          .add(uCamTop.mul(ndc.y.mul(uAspectTanHalfFov.y))),
      );

      const b = uCamDist.mul(dot(uCamUp, rd));
      const hitGround = intersectSphere(b, uCGround);
      const hitInner = intersectSphere(b, uCCloudInner);
      const hitOuter = intersectSphere(b, uCCloudOuter);
      const hitAtmo = intersectSphere(b, uCAtmo);

      const groundHit = hitGround.x.greaterThan(0);
      const tGround = groundHit.select(hitGround.x, float(1e9));

      // Background sky or deep space
      const isOrbit = smoothstep(uAtmoTop.mul(0.8), uAtmoTop.mul(2.0), uCamAlt);
      const bgCol = evalAtmosphere(rd, uSunDir, groundHit.select(float(1), float(0)), tGround, isOrbit).toVar();

      // Shade planet surface (ocean + procedural continents + cloud ground shadows + aerial perspective)
      If(groundHit, () => {
        const gDir = sphereDirAt(tGround, rd);
        const ndl = dot(gDir, uSunDir);
        const dayLit = smoothstep(-0.08, 0.14, ndl);
        const terminatorWarm = smoothstep(-0.10, 0.04, ndl).mul(float(1).sub(smoothstep(0.04, 0.28, ndl)));

        // Seamless 3D continents on the sphere
        const cont1 = texture3D(tex3D, gDir.mul(1.35).add(vec3(0.11, 0.27, 0.43))).a;
        const cont2 = texture3D(tex3D, gDir.mul(3.4).add(vec3(0.51, 0.19, 0.77))).a;
        const elev = cont1.mul(0.72).add(cont2.mul(0.28));
        const isLand = smoothstep(0.50, 0.56, elev);
        const polar = smoothstep(0.78, 0.90, gDir.y.abs());

        const oceanCol = vec3(0.018, 0.068, 0.165);
        const forestCol = vec3(0.052, 0.125, 0.058);
        const aridCol = vec3(0.19, 0.165, 0.11);
        const landCol = mix(forestCol, aridCol, smoothstep(0.56, 0.74, elev));
        const surfaceAlbedo = mix(mix(oceanCol, landCol, isLand), vec3(0.65, 0.70, 0.76), polar);

        // Specular sun glint on ocean
        const halfVec = normalize(uSunDir.sub(rd));
        const spec = pow(max(dot(gDir, halfVec), float(0)), float(48)).mul(float(1).sub(isLand)).mul(float(1).sub(polar)).mul(0.55);

        // Approximate cloud shadow cast onto ground along sunDir
        const shadowStepKm = uCloudBase.add(uCloudTop).mul(0.5).div(max(ndl, float(0.18)));
        const cloudShadowD = samplePlanetCloud(tGround, rd, min(shadowStepKm, uMaxMarchKm.mul(0.45)), false, isOrbit);
        const groundCloudShadow = exp(cloudShadowD.mul(-2.2)).mul(0.72).add(0.28);

        const sunCol = mix(vec3(1.55, 1.48, 1.38), vec3(1.95, 0.85, 0.35), terminatorWarm);
        const directLight = sunCol.mul(max(ndl, float(0))).mul(groundCloudShadow);
        const ambientLight = vec3(0.035, 0.068, 0.145).mul(dayLit.mul(0.75).add(0.12));

        const surfLit = surfaceAlbedo.mul(directLight.add(ambientLight)).add(sunCol.mul(spec).mul(groundCloudShadow)).toVar();

        // Atmospheric aerial haze over the planet surface (stronger near grazing limb!)
        const viewDotN = max(dot(gDir, rd.negate()), float(0));
        const limbFactor = pow(float(1).sub(viewDotN), float(3.2));
        const distHaze = float(1).sub(exp(tGround.negate().div(max(uAtmoTop.mul(2.8), float(24)))));
        const hazeAmt = clamp(mix(distHaze.mul(0.55), limbFactor.mul(0.78), isOrbit), 0, 0.85);
        const hazeCol = mix(vec3(0.14, 0.32, 0.68), vec3(0.68, 0.34, 0.16), terminatorWarm).mul(dayLit.mul(0.88).add(0.06));
        bgCol.assign(mix(surfLit, hazeCol, hazeAmt));
      });

      // Outer Rayleigh limb glow halo when viewing planet from space / high altitude
      If(hitAtmo.y.greaterThan(0).and(groundHit.not()), () => {
        const tA0 = max(hitAtmo.x, float(0));
        const tA1 = hitAtmo.y;
        const tMid = tA0.add(tA1).mul(0.5);
        const minAlt = altitudeAt(tMid, b);
        const limbProximity = exp(max(minAlt, float(0)).negate().div(max(uAtmoTop.mul(0.24), float(1))));
        const midDir = sphereDirAt(tMid, rd);
        const limbSun = smoothstep(-0.18, 0.28, dot(midDir, uSunDir));
        const limbWarm = smoothstep(-0.14, 0.06, dot(midDir, uSunDir)).mul(float(1).sub(smoothstep(0.06, 0.34, dot(midDir, uSunDir))));
        const limbColor = mix(vec3(0.16, 0.42, 0.92), vec3(0.95, 0.42, 0.16), limbWarm);
        bgCol.addAssign(limbColor.mul(limbProximity).mul(limbSun).mul(0.95).mul(isOrbit.mul(0.85).add(0.15)));
      });

      // Determine volumetric cloud shell march interval [tStart, tEnd] across all 3 camera zones:
      // Zone 1: Below clouds (h < cloudBase) -> [hitInner.y, hitOuter.y]
      // Zone 2: Inside clouds (cloudBase <= h <= cloudTop) -> [0, hitInner.x > 0 ? hitInner.x : hitOuter.y]
      // Zone 3: Above clouds (h > cloudTop) -> [hitOuter.x, hitInner.x > 0 ? hitInner.x : hitOuter.y]
      const belowClouds = uCamAlt.lessThan(uCloudBase);
      const aboveClouds = uCamAlt.greaterThan(uCloudTop);

      const tStart = float(0).toVar();
      const tEnd = float(-1).toVar();

      If(belowClouds, () => {
        // Looking up from ground: ray enters cloud base at hitInner.y and exits top at hitOuter.y
        // (unless it hits the ground first!)
        If(groundHit.not().and(hitOuter.y.greaterThan(0)), () => {
          tStart.assign(max(hitInner.y, float(0)));
          tEnd.assign(min(hitOuter.y, tStart.add(uMaxMarchKm)));
        });
      }).ElseIf(aboveClouds, () => {
        // Looking down from high altitude or orbit
        If(hitOuter.y.greaterThan(0), () => {
          tStart.assign(max(hitOuter.x, float(0)));
          const innerStop = hitInner.x.greaterThan(0).select(hitInner.x, hitOuter.y);
          const rawEnd = min(innerStop, tGround);
          tEnd.assign(min(rawEnd, tStart.add(uMaxMarchKm)));
        });
      }).Else(() => {
        // Inside the cloud deck (fly-through!)
        tStart.assign(float(0));
        const exitT = hitInner.x.greaterThan(0).select(hitInner.x, hitOuter.y);
        tEnd.assign(min(min(exitT, tGround), uMaxMarchKm));
      });

      const outCol = bgCol.toVar();
      const totalCloudT = float(1).toVar();

      // Interleaved gradient noise anchored to full-res pixel coordinate for stable temporal convergence
      const dither = fract(
        float(52.9829189).mul(fract(dot(fullPix, vec2(0.06711056, 0.00583715)))),
      );

      // Volumetric cloud raymarch
      If(tEnd.greaterThan(tStart.add(0.01)), () => {
        const pathLen = tEnd.sub(tStart);
        // Adaptive step count: full budget near ground/clouds, sleek 32-step budget from space orbit
        const baseSteps = max(uCloudSteps, float(24));
        const stepsF = mix(baseSteps, min(baseSteps, float(32)), isOrbit);
        const dtBase = pathLen.div(stepsF);
        const t = tStart.add(dtBase.mul(dither)).toVar();

        const accum = vec3(0, 0, 0).toVar();
        const trans = float(1).toVar();

        const cosTheta = dot(rd, uSunDir);
        const pFwd = min(hgPhase(cosTheta, float(0.80)), float(2.0));
        const pMid = hgPhase(cosTheta, float(0.32));
        const pBack = hgPhase(cosTheta, float(-0.22));
        const phase = pFwd.mul(0.28).add(pMid.mul(0.50)).add(pBack.mul(0.22));
        const thickness = max(uCloudTop.sub(uCloudBase), float(0.5));
        const shadowBaseStep = thickness.mul(0.14);

        Loop(int(96), ({ i }) => {
          If(float(i).greaterThanEqual(stepsF).or(t.greaterThan(tEnd)).or(trans.lessThan(0.012)), () => {
            Break();
          });

          // Coarse empty-space skip
          const macroD = samplePlanetCloud(t, rd, float(0), false, isOrbit);
          If(macroD.lessThan(0.008), () => {
            t.addAssign(dtBase.mul(1.85));
          }).Else(() => {
            const dt = dtBase.mul(0.72);
            const d = samplePlanetCloud(t, rd, float(0), true, isOrbit);

            If(d.greaterThan(0.005), () => {
              // Local planetary lighting & day/night terminator
              const pDir = sphereDirAt(t, rd);
              const ndl = dot(pDir, uSunDir);
              const dayLight = smoothstep(-0.12, 0.14, ndl);
              const sunset = smoothstep(-0.10, 0.06, ndl).mul(float(1).sub(smoothstep(0.06, 0.34, ndl)));

              // 3-tap logarithmic sun shadow march (1 short-range floret tap + 2 macro taps)
              const s0 = samplePlanetCloud(t, rd, shadowBaseStep.mul(0.45), true, isOrbit).mul(0.75);
              const s1 = samplePlanetCloud(t, rd, shadowBaseStep.mul(1.5), false, isOrbit).mul(1.55);
              const s2 = samplePlanetCloud(t, rd, shadowBaseStep.mul(4.0), false, isOrbit).mul(2.85);
              const sunOptDepth = s0.add(s1).add(s2).mul(uDensityScale).mul(3.4);

              // 3-order Wrenninge multi-scattering (strong silver-lining edges, moody dark backlit cores)
              const directT = exp(sunOptDepth.negate());
              const ms1 = exp(sunOptDepth.mul(-0.38)).mul(0.42);
              const ms2 = exp(sunOptDepth.mul(-0.14)).mul(0.18);
              const powder = float(1).sub(exp(sunOptDepth.mul(-2.4)).mul(0.52));
              const lightEnergy = directT
                .mul(powder)
                .mul(phase.mul(2.8).add(0.32))
                .add(ms1.add(ms2).mul(uMultiScatter).mul(0.32));

              // Vertical & sky ambient occlusion (deeper moody undersides so backlit silver lining & godrays pop)
              const alt = altitudeAt(t, b);
              const hNorm = clamp(alt.sub(uCloudBase).div(thickness), 0, 1);
              const skyAo = mix(float(0.14), float(1.0), smoothstep(0.0, 0.85, hNorm));

              const sunCol = mix(vec3(2.35, 2.28, 2.15), vec3(3.15, 1.42, 0.56), sunset).mul(dayLight);
              const skyAmb = mix(vec3(0.012, 0.018, 0.042), mix(vec3(0.14, 0.24, 0.44), vec3(0.20, 0.12, 0.17), sunset), dayLight);
              const shadowTint = mix(vec3(0.008, 0.012, 0.028), mix(vec3(0.024, 0.038, 0.095), vec3(0.042, 0.028, 0.068), sunset), dayLight);

              const sampleCol = sunCol.mul(lightEnergy).add(mix(shadowTint, skyAmb, skyAo).mul(0.48));

              // Distance aerial perspective so distant horizon clouds blend cleanly into the atmosphere
              const aerialT = float(1).sub(exp(t.negate().div(max(uMaxMarchKm.mul(1.25), float(24))))).mul(float(1).sub(isOrbit)).mul(0.28);
              const blendedCol = mix(sampleCol, bgCol, aerialT);

              const stepExt = exp(d.mul(dt).mul(uDensityScale).mul(-1.55));
              const stepAlpha = float(1).sub(stepExt);
              accum.addAssign(blendedCol.mul(stepAlpha).mul(trans));
              trans.mulAssign(stepExt);
            });

            t.addAssign(dt);
          });
        });

        totalCloudT.assign(trans);
        outCol.assign(accum.add(bgCol.mul(trans)));
      });

      // True 3D Crepuscular Godrays (World-Space Angular Shafts from Cloud Silhouettes)
      // Marches along the 3D angular arc from the view ray toward uSunDir through the cloud shell so
      // individual cumulus turrets carve sharp bright sunbeams & dark shadow lanes without washing out the sky!
      const godrayMask = float(1).sub(smoothstep(uCloudTop, uCloudTop.mul(2.2), uCamAlt));
      If(uGodrayStrength.greaterThan(0.01).and(godrayMask.greaterThan(0.01)), () => {
        const sunUp = dot(uSunDir, uCamUp);
        const dayFactor = smoothstep(-0.06, 0.14, sunUp);
        const sunsetFactor = smoothstep(-0.06, 0.10, sunUp).mul(float(1).sub(smoothstep(0.10, 0.42, sunUp)));

        const cosSun = dot(rd, uSunDir);
        // Only evaluate in the forward hemisphere around the sun (saves GPU work when looking away!)
        If(cosSun.greaterThan(0.15).and(dayFactor.greaterThan(0.01)), () => {
          const thickness = max(uCloudTop.sub(uCloudBase), float(0.5));
          const targetAlt = uCloudBase.add(thickness.mul(0.36));

          const rayTau = float(0).toVar();
          const raySteps = float(14);

          Loop(int(14), ({ i }) => {
            const frac = float(i).add(dither).div(raySteps);
            // March from current view ray rd radially toward uSunDir through the 3D cloud shell
            const sampleDir = normalize(mix(rd, uSunDir, frac.mul(0.85)));
            const sampleUp = dot(sampleDir, uCamUp);

            // Analytical ray distance from camera altitude to the mid-cloud shell along sampleDir
            const bS = uCamDist.mul(sampleUp);
            const cMid = uCamAlt.sub(targetAlt).mul(uRadius.mul(2).add(uCamAlt).add(targetAlt));
            const hitMid = intersectSphere(bS, cMid);
            const tShell = belowClouds.select(hitMid.y, hitMid.x.greaterThan(0).select(hitMid.x, hitMid.y));

            const validHit = tShell.greaterThan(0.05).and(tShell.lessThan(uMaxMarchKm.mul(1.15)));
            const cloudD = validHit.select(samplePlanetCloud(tShell, sampleDir, float(0), true, isOrbit), float(0));

            // Accumulate optical depth along the radial ray so any cumulus turret carves a crisp dark shadow lane!
            const stepWeight = float(1).sub(frac.mul(0.45));
            rayTau.addAssign(cloudD.mul(stepWeight));
          });

          // Multiplicative Beer-Lambert radial transmittance: gaps = bright golden shafts, behind turrets = dark shadow lanes!
          const sculptedShaft = exp(rayTau.mul(-3.2));

          // Radial fan envelope around the sun (keeps distant sky deep blue/violet and clouds crisp)
          const radialCore = pow(max(cosSun, float(0)), float(12)).mul(0.62);
          const radialFan = pow(max(cosSun, float(0)), float(3.2)).mul(0.32);
          const angularEnvelope = radialCore.add(radialFan);

          // Fade shafts cleanly at the horizon when standing below clouds so they never streak across the ocean surface
          const aboveHorizon = belowClouds.select(smoothstep(-0.005, 0.025, dot(rd, uCamUp)), float(1));

          const rayColor = mix(vec3(1.15, 1.08, 0.94), vec3(1.90, 0.96, 0.42), sunsetFactor).mul(dayFactor);
          const beamIntensity = sculptedShaft
            .mul(angularEnvelope)
            .mul(aboveHorizon)
            .mul(uGodrayStrength)
            .mul(godrayMask)
            .mul(0.34);

          // Beams shine crisply across dark cloud undersides without washing out the sunlit sky!
          const cloudBackdropBoost = mix(float(1.18), float(0.72), totalCloudT);
          outCol.addAssign(rayColor.mul(beamIntensity).mul(cloudBackdropBoost));
        });
      });

      // ACES filmic tone mapping (linear output; RenderPipeline handles linear -> sRGB)
      const c = outCol.mul(1.04);
      const a = float(2.51);
      const bA = float(0.03);
      const cA = float(2.43);
      const dA = float(0.59);
      const eA = float(0.14);
      const mapped = clamp(c.mul(c.mul(a).add(bA)).div(c.mul(c.mul(cA).add(dA)).add(eA)), 0, 1);

      return vec4(mapped, float(1));
    });

    return renderFn();
  }
}
