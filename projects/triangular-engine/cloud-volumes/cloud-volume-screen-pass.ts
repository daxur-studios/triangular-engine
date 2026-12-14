import { Color, Matrix4, Scene, Vector2, Vector3, type Camera, type PerspectiveCamera } from 'three';
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  abs,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  getViewPosition,
  max,
  min,
  normalize,
  pass,
  perspectiveDepthToViewZ,
  pow,
  rtt,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { CloudVolume } from './cloud-volume';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Textures a volume samples in the march (density, light). */
const TEXTURES_PER_VOLUME = 2;
/** Sampled textures (and samplers) per shader stage WebGPU guarantees. */
const DEFAULT_SAMPLED_TEXTURE_LIMIT = 16;
/** Textures the rest of the cloud shader samples (the scene depth and a spare). */
const RESERVED_TEXTURES = 1;
/** Extra textures the aerial-perspective lookup reads (radiance, optical depth, multiple scattering). */
const HAZE_TEXTURES = 3;

/** How many volumes one cloud target can march on this renderer's device (fewer chunks means fewer half-res passes). */
function volumesPerTarget(renderer: WebGPURenderer, reserved: number): number {
  const limits = (renderer as any).backend?.device?.limits;
  // Every sampled texture also takes a sampler slot, so the smaller of the two limits decides.
  const limit = limits ? Math.min(limits.maxSampledTexturesPerShaderStage ?? Infinity, limits.maxSamplersPerShaderStage ?? Infinity) : undefined;
  const budget = (typeof limit === 'number' && Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_SAMPLED_TEXTURE_LIMIT) - reserved;
  return Math.max(1, Math.floor(budget / TEXTURES_PER_VOLUME));
}

/**
 * Aerial perspective for the clouds (Plan 051 Phase 3b), as a structural match for the atmosphere's froxel table so this
 * entry point does not import `triangular-engine/atmosphere`: pass `binding.aerialPerspective` (an `AtmosphereAerialPerspectiveLut`)
 * and the binding's `metersPerUnit`, and a `scale` node (`binding.exposure` times the sun visibility times any strength).
 * The caller updates the table each frame (`binding.update(renderer)`).
 */
export interface CloudVolumeHaze {
  /** The table lookup: normalised device position, distance in metres and unit view-space direction in; vec3 radiance and transmittance out. */
  lookup(ndc: any, distanceMetres: any, dirView: any): { radiance: any; transmittance: any };
  /** Metres per world unit (a number or a node). */
  metersPerUnit: any;
  /** Multiplies the in-scattered radiance (a node or a number). */
  scale: any;
}

export interface CloudVolumeScreenPassOptions {
  /** Cloud resolution per axis relative to the canvas. Default 0.5 (a quarter of the pixels). */
  scale?: number;
  /** How strongly the upsample rejects taps at a different depth. Default 40. */
  depthSharpness?: number;
  /**
   * Spike (Plan 051, step 3c): draw each volume's box mesh into the half-resolution target instead of marching every volume
   * at every pixel, so only pixels a box covers run its shader. Default true (2b: it passes G6 at 12 volumes; `false` keeps the
   * per-pixel chunked march). TODO: re-test both modes once the planned `FrameSampler` harness (Plan 052) can time them.
   */
  proxies?: boolean;
}

/**
 * Half-resolution cloud pass (Plan 051, Phase 2b step 3).
 *
 * Draws the scene into a colour + depth target, marches every volume once per low-resolution pixel (each ray stops at the
 * scene depth, so clouds sit in front of and behind other geometry correctly), upsamples the result with a depth-aware
 * bilinear filter and composites it over the scene. It owns the frame's main render, so it replaces the box-proxy meshes:
 * do not add `volume.mesh` to the scene when you use it.
 *
 * Volumes are composited in the order given, first = farthest; there is no per-pixel sorting between volumes. Depth is
 * read as a standard perspective depth (reversed depth buffers work, logarithmic depth does not).
 */
export class CloudVolumeScreenPass {
  readonly pipeline: RenderPipeline;
  /** Debug: `clouds` shows only the composited clouds, `surface` the scene distance (grey, 0 to 1000 m). Call {@link rebuild} after changing it. */
  debugView: 'none' | 'clouds' | 'surface' | 'depth' | 'ray' = 'none';
  /**
   * Strength of transmittance-driven screen-space godrays (`0` = off, `1` = natural shafts, up to `2.5`).
   * Call {@link setSunDirection} when the sun moves so shafts align with the sun's screen position.
   */
  readonly uGodrayStrength = uniform(0);
  /** Tint of the transmittance-driven godrays (typically the atmosphere's transmitted sun colour). */
  readonly uGodrayColor = uniform(new Vector3(1, 0.9, 0.72));

  private readonly uSunWorld = uniform(new Vector3(0, 1, 0));
  private readonly uSunScreenPos = uniform(new Vector2(0.5, 0.5));
  private readonly uSunScreenVisible = uniform(0);
  private readonly sunViewScratch = new Vector3();

  private readonly scenePass: any;
  private cloudNodes: any[] = [];
  private marchNodes: any[] = [];
  private scale: number;
  private readonly uCloudSize = uniform(new Vector2(1, 1));
  private readonly uSharpness: any;
  // The camera nodes of three.js resolve to the full-screen quad's camera in these passes, so the scene camera is mirrored here.
  private readonly uProjectionInverse = uniform(new Matrix4());
  private readonly uCameraWorld = uniform(new Matrix4());
  private readonly uNear = uniform(1);
  private readonly uFar = uniform(1000);
  private readonly size = new Vector2();
  private readonly proxies: boolean;
  private hazeSource: CloudVolumeHaze | null = null;
  private readonly boxScene = new Scene();
  private boxPass: any;
  private drawScene: ((frame: any) => void) | undefined;
  private frameToken = 0;
  private sceneToken = -1;

  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    private readonly camera: Camera,
    private readonly volumes: CloudVolume[],
    options: CloudVolumeScreenPassOptions = {},
  ) {
    this.scale = options.scale ?? 0.5;
    this.proxies = options.proxies ?? true;
    this.uSharpness = uniform(options.depthSharpness ?? 40);
    this.scenePass = pass(scene, camera);
    if (this.proxies) {
      // The box pass reads the scene pass's depth, so the scene pass must draw first; run it on demand, once per frame.
      const drawScene = this.scenePass.updateBefore.bind(this.scenePass);
      this.drawScene = drawScene;
      this.scenePass.updateBefore = (frame: any) => this.drawSceneOnce(frame);
    }
    this.pipeline = new RenderPipeline(renderer);
    this.rebuild();
  }

  private drawSceneOnce(frame: any): void {
    if (this.sceneToken === this.frameToken) return;
    this.sceneToken = this.frameToken;
    this.drawScene?.(frame);
  }

  /** Changes the cloud resolution per axis relative to the canvas (1 = full). */
  setScale(scale: number): void {
    this.scale = scale;
    this.rebuild();
  }

  /** Hazes every volume's pixels with the atmosphere's aerial perspective (`null` = off). Rebuilds the march. */
  setHaze(haze: CloudVolumeHaze | null): void {
    this.hazeSource = haze;
    this.rebuild();
  }

  /** Sets the world-space direction toward the sun, used to align transmittance-driven godrays. */
  setSunDirection(x: number, y: number, z: number): void {
    this.uSunWorld.value.set(x, y, z).normalize();
  }

  /** Draws one frame: the scene, the clouds and the composite. Run each volume's `update()` before this. */
  render(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.uCloudSize.value.set(Math.floor(this.size.x * this.scale), Math.floor(this.size.y * this.scale));
    const camera = this.camera as PerspectiveCamera;
    this.uProjectionInverse.value.copy(camera.projectionMatrixInverse);
    this.uCameraWorld.value.copy(camera.matrixWorld);
    this.uNear.value = camera.near;
    this.uFar.value = camera.far;
    camera.updateMatrixWorld();
    // Project the sun direction into screen UV space for radial godrays (camera looks down -Z in view space).
    this.sunViewScratch.copy(this.uSunWorld.value).transformDirection(camera.matrixWorldInverse);
    const inFront = -this.sunViewScratch.z;
    if (inFront > 0.01) {
      this.sunViewScratch.multiplyScalar(100).applyMatrix4(camera.projectionMatrix);
      const ux = this.sunViewScratch.x * 0.5 + 0.5;
      // Fullscreen TSL `uv()` has y = 0 at top and y = 1 at bottom, opposite to NDC y.
      const uy = 0.5 - this.sunViewScratch.y * 0.5;
      this.uSunScreenPos.value.set(ux, uy);
      const edge = Math.min(ux, uy, 1 - ux, 1 - uy);
      const edgeFade = Math.max(0, Math.min(1, (edge + 0.35) / 0.5));
      const frontFade = Math.max(0, Math.min(1, (inFront - 0.01) / 0.24));
      this.uSunScreenVisible.value = edgeFade * frontFade;
    } else {
      this.uSunScreenVisible.value = 0;
    }
    for (const volume of this.volumes) volume.setView(camera);
    this.frameToken++;
    this.pipeline.render();
  }

  /** A pipeline the engine's `registerRenderPipeline` accepts (structurally an `EngineRenderPipeline`). */
  asEngineRenderPipeline(): { render(deltaTime: number): void; setSize(width: number, height: number, pixelRatio: number): void } {
    return { render: () => this.render(), setSize: () => undefined };
  }

  dispose(): void {
    for (const volume of this.volumes) {
      volume.onMarchRebuilt = undefined;
      volume.haze = null;
      if (this.proxies) {
        this.boxScene.remove(volume.mesh);
        volume.setBoxLimit(null);
      }
    }
    this.disposeNodes();
    this.pipeline.dispose();
    this.scenePass.dispose?.();
  }

  private disposeNodes(): void {
    for (const node of this.cloudNodes) node.dispose?.();
    for (const node of this.marchNodes) node.dispose?.();
    this.boxPass?.dispose?.();
    this.boxPass = undefined;
    this.cloudNodes = [];
    this.marchNodes = [];
  }

  /** Box proxies: one half-resolution pass that draws each visible volume's box, blended far to near by the renderer's sort. */
  private buildProxies(sceneDepth: any): void {
    const surfaceMetres = getViewPosition(screenUV, sceneDepth.sample(screenUV).r, this.uProjectionInverse).length();
    // Volumes the lab dropped from the list since the last build must not stay in the box scene.
    this.boxScene.clear();
    for (const volume of this.volumes) {
      volume.setBoxLimit(surfaceMetres);
      this.boxScene.add(volume.mesh);
    }
    this.boxScene.background = null;
    const boxPass: any = pass(this.boxScene, this.camera);
    boxPass.setResolutionScale(this.scale);
    const draw = boxPass.updateBefore.bind(boxPass);
    const clear = new Color();
    boxPass.updateBefore = (frame: any) => {
      this.drawSceneOnce(frame);
      // The cloud target starts fully transparent whatever the renderer's clear alpha is.
      const alpha = this.renderer.getClearAlpha();
      this.renderer.getClearColor(clear);
      this.renderer.setClearColor(0x000000, 0);
      draw(frame);
      this.renderer.setClearColor(clear, alpha);
    };
    this.boxPass = boxPass;
    this.cloudNodes.push(boxPass.getTextureNode('output'));
  }

  /** Builds (or rebuilds, after a scale change or a march rebuild) the cloud target and the composite. */
  rebuild(): void {
    for (const volume of this.volumes) volume.onMarchRebuilt = () => this.rebuild();
    const sceneColor = this.scenePass.getTextureNode('output');
    const sceneDepth = this.scenePass.getTextureNode('depth');
    const screenUv = uv();

    // March: one ray per low-resolution pixel, ended at the scene surface.
    const viewRay = getViewPosition(screenUv, float(0.5), this.uProjectionInverse);
    const dirWorld = normalize(this.uCameraWorld.mul(vec4(viewRay, 0)).xyz);
    const surfaceMetres = getViewPosition(screenUv, sceneDepth.sample(screenUv).r, this.uProjectionInverse).length();
    // A shader stage binds a limited number of sampled textures (16 by default) and each volume reads two
    // (density, light), so volumes are marched in chunks sized from the device limit, one cloud target per chunk, and the
    // chunks are composited far to near.
    this.disposeNodes();
    const haze = this.hazeSource;
    const hazeFn = haze
      ? (rgb: any, alpha: any, distanceUnits: any) => {
          const ndc = screenUV.mul(2).sub(1);
          const dirView = normalize(getViewPosition(screenUV, float(0.5), this.uProjectionInverse));
          const h = haze.lookup(ndc, distanceUnits.mul(haze.metersPerUnit), dirView);
          return rgb.mul(h.transmittance).add(h.radiance.mul(haze.scale).mul(alpha));
        }
      : null;
    for (const volume of this.volumes) volume.haze = hazeFn;
    const perTarget = volumesPerTarget(this.renderer, RESERVED_TEXTURES + (haze ? HAZE_TEXTURES : 0));
    if (this.proxies) this.buildProxies(sceneDepth);
    else for (let first = 0; first === 0 || first < this.volumes.length; first += perTarget) {
      let accumulated: any = vec4(0, 0, 0, 0);
      const chunkVolumes = this.volumes.slice(first, first + perTarget);
      for (const volume of chunkVolumes) {
        const march = volume.buildScreenMarchNode(dirWorld, surfaceMetres);
        accumulated = vec4(march.rgb.add(accumulated.rgb.mul(float(1).sub(march.a))), march.a.add(accumulated.a.mul(float(1).sub(march.a))));
      }
      const marched = rtt(accumulated, null, null, { resolutionScale: this.scale });
      this.marchNodes.push(marched);
      this.cloudNodes.push(marched);
    }

    // Composite: depth-aware bilinear upsample of the cloud target over the scene colour.
    const here = abs(perspectiveDepthToViewZ(sceneDepth.sample(screenUv).r, this.uNear, this.uFar));
    const position = screenUv.mul(this.uCloudSize).sub(0.5);
    const base = floor(position);
    const fraction = fract(position);
    const limit = vec2(0.5).div(this.uCloudSize);
    const taps: { uv: any; weight: any }[] = [];
    let weightSum: any = float(0);
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const tapUv = clamp(base.add(vec2(dx, dy)).add(0.5).div(this.uCloudSize), limit, vec2(1).sub(limit));
      const tapDepth = abs(perspectiveDepthToViewZ(sceneDepth.sample(tapUv).r, this.uNear, this.uFar));
      const relative = abs(tapDepth.sub(here)).div(here.max(1e-3));
      const bilinear = (dx ? fraction.x : float(1).sub(fraction.x)).mul(dy ? fraction.y : float(1).sub(fraction.y));
      const weight = bilinear.mul(exp(relative.mul(this.uSharpness).negate()).add(1e-4));
      taps.push({ uv: tapUv, weight });
      weightSum = weightSum.add(weight);
    }
    let clouds: any = vec4(0, 0, 0, 0);
    for (const node of this.cloudNodes) {
      let sum: any = vec4(0, 0, 0, 0);
      for (const tap of taps) sum = sum.add(node.sample(tap.uv).mul(tap.weight));
      const layer = sum.div(weightSum.max(1e-6));
      clouds = vec4(layer.rgb.add(clouds.rgb.mul(float(1).sub(layer.a))), layer.a.add(clouds.a.mul(float(1).sub(layer.a))));
    }
    if (this.debugView === 'clouds') {
      this.pipeline.outputNode = vec4(clouds.rgb, 1);
    } else if (this.debugView === 'depth') {
      this.pipeline.outputNode = vec4(vec3(sceneDepth.sample(screenUv).r), 1);
    } else if (this.debugView === 'ray') {
      this.pipeline.outputNode = vec4(dirWorld.mul(0.5).add(0.5), 1);
    } else if (this.debugView === 'surface') {
      this.pipeline.outputNode = vec4(vec3(surfaceMetres.div(1000)), 1);
    } else {
      const primaryCloudNode = this.cloudNodes[0];
      let godrayNode: any = null;
      if (primaryCloudNode) {
        const godrayShafts = Fn(() => {
          const shafts = vec3(0).toVar();
          If(this.uGodrayStrength.greaterThan(0.001).and(this.uSunScreenVisible.greaterThan(0.001)), () => {
            const ray = this.uSunScreenPos.sub(screenUv);
            const aspect = this.uCloudSize.x.div(max(this.uCloudSize.y, 1));
            const r = ray.mul(vec2(aspect, 1)).length();
            If(r.lessThan(1.15), () => {
              const stop = min(float(0.98), float(0.45).div(max(r, 0.001)));
              const jitter = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
              const flux = float(0).toVar();
              const farCutLow = this.uFar.mul(0.55);
              const farCutHigh = this.uFar.mul(0.9);
              Loop(12, ({ i }: { i: any }) => {
                const t = float(i).add(jitter).div(12);
                const p = clamp(screenUv.add(ray.mul(t.mul(stop))), 0.002, 0.998);
                const cAlpha = primaryCloudNode.sample(p).a;
                const tapViewZ = abs(perspectiveDepthToViewZ(sceneDepth.sample(p).r, this.uNear, this.uFar));
                const skyOpen = smoothstep(farCutLow, farCutHigh, tapViewZ);
                const aperture = float(1).sub(cAlpha).mul(skyOpen);
                flux.addAssign(aperture.mul(float(0.45).add(t.mul(0.55))));
              });
              const mu = max(float(0), dot(dirWorld, this.uSunWorld));
              const fwd = pow(mu, 4);
              const radial = exp(r.mul(-3.2)).mul(float(1).sub(smoothstep(0.7, 1.15, r)));
              const energy = flux
                .div(12)
                .mul(radial)
                .mul(float(0.18).add(fwd.mul(0.82)))
                .mul(this.uGodrayStrength)
                .mul(this.uSunScreenVisible)
                .mul(0.55);
              shafts.assign(this.uGodrayColor.mul(energy));
            });
          });
          return vec4(shafts, 1);
        })();
        godrayNode = rtt(godrayShafts, null, null, { resolutionScale: this.scale });
        this.marchNodes.push(godrayNode);
      }
      const godrays = godrayNode ? godrayNode.sample(screenUv).rgb.mul(float(1).sub(clouds.a.mul(0.45))) : vec3(0);
      const composited = sceneColor.rgb.mul(float(1).sub(clouds.a)).add(clouds.rgb).add(godrays);
      this.pipeline.outputNode = vec4(composited, clouds.a.add(sceneColor.a.mul(float(1).sub(clouds.a))));
    }
    this.pipeline.needsUpdate = true;
  }
}
