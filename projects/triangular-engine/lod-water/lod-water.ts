import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  NoBlending,
  NormalBlending,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type ColorRepresentation,
  type DataTexture,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { NodeMaterial, NodeUpdateType } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SEA_STATES, Swell, WAVE_COUNT, type SeaState } from './swell';
import { foamTexture, rippleTexture } from './water-textures';
import { WaterFlow, type WaterFlowOptions, type WaterSample } from './water-flow';
import { WaterSpray } from './water-spray';
import { dot, shapeCurvature, WaterChart, waterFrame, type Vec3, type WaterShape } from './water-shape';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;
// Shader nodes are built untyped: the published node types reject valid mixes of scalars and vectors.
const {
  Discard,
  Fn,
  If,
  Loop,
  attribute,
  cameraProjectionMatrix,
  cameraProjectionMatrixInverse,
  dFdx,
  dFdy,
  float,
  floor,
  fract,
  frontFacing,
  fwidth,
  getViewPosition,
  mix,
  positionGeometry,
  screenUV,
  select,
  smoothstep,
  sqrt,
  texture,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
  viewportSharedTexture,
} = TSL as any;

/** Colours are linear and multiply with the light you give. All of them can change on any frame. */
export interface WaterLook {
  /** Open water seen from above. */
  deep: ColorRepresentation;
  /** Light scattered back through thin crests, and the glow of the water around a submerged viewer. */
  shallow: ColorRepresentation;
  /** Sky reflected straight up and near the horizon. Match your own sky. */
  zenith: ColorRepresentation;
  horizon: ColorRepresentation;
  foam: ColorRepresentation;
  /** Water a river brings with it, until the sea has thinned it out. */
  river: ColorRepresentation;
  /** 0 is realistic. 1 has flat tones, larger shapes and graphic foam. Values between blend the two. */
  stylized: number;
}
export type WaterLookId = 'realistic' | 'stylized';

export const WATER_LOOKS: Readonly<Record<WaterLookId, Readonly<WaterLook>>> = {
  realistic: { deep: '#0b3049', shallow: '#2c86a0', zenith: '#3d74b8', horizon: '#c3d8e6', foam: '#f4f8f7', river: '#4b6a55', stylized: 0 },
  stylized: { deep: '#0a5fa8', shallow: '#35cfd0', zenith: '#4f9fe6', horizon: '#bfeaf6', foam: '#ffffff', river: '#28b7b4', stylized: 1 },
};

export interface LodWaterOptions {
  /** Direction the waves travel, in radians. See {@link Swell}. */
  windRad?: number;
  /** Metres per second squared. Default 9.81. */
  gravity?: number;
  /** Set when the renderer was created with `reversedDepthBuffer: true`. */
  reversedDepth?: boolean;
}

const SECTORS = 320;
const NEAR_SPACING = 0.2;
const REACH = 1200;
/** Repeats per metre, drift in repeats per second, and whether it is turned: three ripple layers, two foam, broad ripples, gusts. */
const LAYERS: readonly (readonly [number, number, number, boolean])[] = [
  [0.026, 0.009, 0.014, false],
  [0.11, -0.021, 0.024, true],
  [0.41, 0.016, 0.061, false],
  [0.1, 0.0022, 0.0013, false],
  [0.31, -0.0029, 0.0021, true],
  [0.0063, 0.003, 0.0041, true],
  [0.00083, 0.0004, 0.0002, false],
];
const FAR = 1e15;
/** Most squares of flowing water on one body. */
const MAX_FLOWS = 4;
/** Seconds a flowing pattern travels before it fades into a fresh one. Short, so uneven currents cannot stretch it. */
const FLOW_CYCLE = 1.1;
/** Repeats per metre of the ripples and foam that a current carries. */
const FLOW_LAYERS = [0.13, 0.37, 1.05] as const;
const ripples: { map?: DataTexture; users: number } = { users: 0 };
const lace: { map?: DataTexture; users: number } = { users: 0 };

/**
 * Open water on a plane, a planet or the inside of a spinning habitat, from orbit to under the surface.
 *
 * Add {@link object} to a scene drawn by a `WebGPURenderer` and call {@link update} once per rendered frame. It draws
 * after your opaque objects, reads their colour and depth, and tints whatever is under water. There is no render target
 * or pipeline to own, so it works beside other effects.
 *
 * Close to the viewer the waves are real geometry, the same surface as {@link heightAt}. Further out the surface is
 * solved per pixel, so the horizon is exact on any size of world.
 */
export class LodWater {
  readonly object = new Group();
  /** Shared with physics: `heightAt` takes positions in the body frame. */
  readonly swell: Swell;
  /**
   * Its world transform places the body: sea level y = 0 for a plane, the centre of a planet, or the axis (Z) of a
   * habitat. Rotation and position only.
   */
  body?: Object3D;
  /** Towards the sun, in world space. Need not be normalised. */
  readonly sunDirection = new Vector3(0.4, 0.5, -0.77);
  /** Linear sunlight, brightness included. */
  readonly sunColor = new Color(1, 0.93, 0.8);
  /** Significant wave height in metres. Change it gradually to bring in weather. */
  waveHeightM: number = SEA_STATES.swell;
  /** Seconds on your simulation's clock. Give physics the same value. */
  time = 0;
  /** Seconds for fine ripples and drifting foam. Defaults to {@link time}; set it to keep a paused sea alive. */
  detailTime?: number;
  /**
   * Radius in metres of the bubble around the viewer that decides whether a pixel starts in air or in water, so the
   * waterline crosses the screen cleanly. Keep it above the camera's near plane.
   */
  viewingRadius = 0.35;
  /** Share of light the air takes per metre, faded to {@link WaterLook.horizon}. 0 leaves haze to your atmosphere. */
  haze = 0.00006;

  /** Most drops per second thrown up by rough flowing water. 0 turns them off. Splashes are separate. */
  sprayRate = 260;

  private readonly look: WaterLook = { ...WATER_LOOKS.realistic };
  private readonly chart: WaterChart;
  private readonly far: Mesh;
  private readonly near: Mesh;
  private readonly waveK: Vector4[];
  private readonly waveA: Vector4[];
  private readonly streams: Stream[] = [];
  private readonly spray = new WaterSpray();
  private readonly drops: Mesh;
  private sprayedAt?: number;
  private sprayDue = 0;
  private randomState = 0x2f6e2b1;
  private readonly offsets = LAYERS.map(() => uniform(new Vector2()));
  private readonly u = {
    toView: uniform(new Matrix3()),
    toBody: uniform(new Matrix3()),
    place: uniform(new Vector3()),
    bodyZ: uniform(new Vector3()),
    sun: uniform(new Vector3()),
    sunColor: uniform(new Color()),
    deep: uniform(new Color()),
    shallow: uniform(new Color()),
    zenith: uniform(new Color()),
    horizon: uniform(new Color()),
    foam: uniform(new Color()),
    river: uniform(new Color()),
    stylized: uniform(0),
    h: uniform(0),
    lens: uniform(0.35),
    haze: uniform(0),
    ripple: uniform(1),
    waveHeight: uniform(1),
    gridScale: uniform(1),
    reach: uniform(REACH),
    straddling: uniform(0),
    submerged: uniform(0),
    /** Half the length of a cylinder with ends. */
    half: uniform(1e9),
    /** Flowing water under the viewer: slope along X, height, slope along Z. Used while `local` is 1. */
    level: uniform(new Vector3()),
    local: uniform(0),
    cycle: uniform(0),
    flows: uniform(0, 'int'),
    flowFrame: uniformArray(Array.from({ length: MAX_FLOWS }, () => new Matrix4())),
    flowSize: uniformArray(Array.from({ length: MAX_FLOWS }, () => new Vector4())),
    sprayTime: uniform(0),
    sprayView: uniform(new Matrix3()),
    sprayFrom: uniform(new Vector3()),
  };
  private readonly sceneColour: Node = viewportSharedTexture();
  private readonly sceneDepth: Node;
  private readonly bodyWorld = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly basis = new Matrix4();
  private readonly eye = new Vector3();
  private readonly ray = new Vector3();
  private readonly ahead = new Vector3();
  private readonly outer: number;
  private disposed = false;

  constructor(
    readonly shape: WaterShape,
    private readonly options: LodWaterOptions = {},
  ) {
    this.swell = new Swell(shape, options.windRad, options.gravity);
    this.chart = new WaterChart(shape);
    this.waveK = this.swell.waves.map(() => new Vector4());
    this.waveA = this.swell.waves.map((w) => new Vector4(0, w.lengthM, w.omega, w.set));
    this.outer = shape.kind === 'plane' ? REACH : Math.min(REACH, 0.5 * shape.radiusM);
    this.sceneDepth = depthCopy(options.reversedDepth === true);
    ripples.map ??= rippleTexture();
    lace.map ??= foamTexture();
    ripples.users++;
    lace.users++;

    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.far = new Mesh(triangle, this.farMaterial());
    this.near = new Mesh(sectorGrid(), this.nearMaterial());
    this.far.name = 'LodWater far';
    this.near.name = 'LodWater near';
    this.drops = new Mesh(this.spray.geometry, this.sprayMaterial());
    this.drops.name = 'LodWater spray';
    this.drops.visible = false;
    // First of the transparent objects: spray, smoke and glass then draw over the water.
    this.far.renderOrder = -20;
    this.near.renderOrder = -19;
    this.drops.renderOrder = -10;
    this.object.name = 'LodWater';
    for (const mesh of [this.far, this.near, this.drops]) {
      mesh.frustumCulled = false;
      mesh.raycast = () => undefined;
      this.object.add(mesh);
    }
    this.setLook('realistic');
  }

  /** Start from a named look, then change any part of it. Parts left out keep their value. */
  setLook(look: WaterLookId | Partial<WaterLook>): void {
    Object.assign(this.look, typeof look === 'string' ? WATER_LOOKS[look] : look);
    const { deep, shallow, zenith, horizon, foam, river, stylized } = this.look;
    this.u.deep.value.set(deep);
    this.u.shallow.value.set(shallow);
    this.u.zenith.value.set(zenith);
    this.u.horizon.value.set(horizon);
    this.u.foam.value.set(foam);
    this.u.river.value.set(river);
    this.u.stylized.value = stylized;
  }

  setSea(state: SeaState): void {
    this.waveHeightM = SEA_STATES[state];
  }

  /**
   * Height of the drawn water above sea level at a point of the body frame, in metres, at {@link time}. Flowing water
   * is included. Where that has run dry the answer lies below the ground.
   */
  heightAt(point: Vec3): number {
    const flow = this.flowAt(point);
    if (!flow) return this.swell.heightAt(point, this.time, this.waveHeightM);
    return flow.share > 0 ? flow.height + flow.share * this.swell.heightAt(point, this.time, this.waveHeightM) : flow.height;
  }

  /** Height, depth and current at a point of the body frame: what a floating thing needs from sea and river alike. */
  sample(point: Vec3): WaterSample {
    const flow = this.flowAt(point);
    return { height: this.heightAt(point), depth: flow ? flow.depth : Infinity, velocity: flow ? flow.velocity : [0, 0, 0] };
  }

  /**
   * Add a square of flowing water, fed by your simulation. Squares may not overlap, and there may be four.
   * See {@link WaterFlow}.
   */
  addFlow(options: WaterFlowOptions): WaterFlow {
    if (this.streams.length >= MAX_FLOWS) throw new RangeError(`Expected at most ${MAX_FLOWS} flows on one body of water`);
    const flow = new WaterFlow(this.shape, options);
    const stream: Stream = {
      flow,
      mesh: undefined as unknown as Mesh,
      waveK: this.swell.waves.map(() => new Vector4()),
      toLocal: uniform(new Matrix3()),
      origin: uniform(new Vector3()),
      turn: uniform(new Vector4()),
      bodyZ: uniform(new Vector3()),
      blend: uniform(1),
    };
    stream.mesh = new Mesh(flow.geometry, this.flowMaterial(stream));
    stream.mesh.name = 'LodWater flow';
    stream.mesh.renderOrder = -18;
    stream.mesh.frustumCulled = false;
    stream.mesh.raycast = () => undefined;
    this.object.add(stream.mesh);
    this.streams.push(stream);
    return flow;
  }

  removeFlow(flow: WaterFlow): void {
    const at = this.streams.findIndex((stream) => stream.flow === flow);
    if (at < 0) return;
    const [{ mesh }] = this.streams.splice(at, 1);
    mesh.removeFromParent();
    (mesh.material as NodeMaterial).dispose();
    flow.dispose();
  }

  /**
   * Something hit the water at a point of the body frame. Throws up drops and mist, and leaves foam on flowing water.
   *
   * @param speed Metres per second into the water.
   * @param radius Size of the thing, in metres.
   */
  splash(point: Vec3, speed: number, radius = 0.5): void {
    const { up } = waterFrame(this.shape, point);
    const [across, along] = tangents(up);
    this.spray.splash(point, up, across, along, speed, radius, this.time, this.random);
    for (const { flow } of this.streams) flow.addFoam(point, radius * 2.2 + 0.12 * speed, Math.min(1, speed / 6));
  }

  /** Prepare for one view. Call after the camera has settled and before rendering. */
  update(camera: Camera): void {
    const u = this.u;
    camera.updateMatrixWorld();
    if (this.body) {
      this.body.updateWorldMatrix(true, false);
      this.bodyWorld.copy(this.body.matrixWorld);
    } else this.bodyWorld.identity();
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse.copy(this.bodyWorld).invert());
    const point = this.eye.toArray() as [number, number, number];
    const chart = this.chart;
    chart.moveTo(point);
    const { x, up, z, altitude: h } = chart;

    // Columns are the tangent axes, so this turns local directions into the body frame.
    this.basis.set(x[0], up[0], z[0], 0, x[1], up[1], z[1], 0, x[2], up[2], z[2], 0, 0, 0, 0, 1);
    u.toBody.value.setFromMatrix4(this.basis);
    this.basis.premultiply(this.bodyWorld);
    u.sun.value.copy(this.sunDirection).transformDirection(this.inverse.copy(this.basis).invert());
    this.basis.premultiply(camera.matrixWorldInverse);
    u.toView.value.setFromMatrix4(this.basis);

    u.place.value.set(point[0] - up[0] * h, point[1] - up[1] * h, point[2] - up[2] * h);
    u.bodyZ.value.set(x[2], up[2], z[2]);
    u.h.value = h;
    u.lens.value = this.viewingRadius;
    u.haze.value = this.haze;
    u.sunColor.value.copy(this.sunColor);
    u.waveHeight.value = this.waveHeightM;
    u.ripple.value = 0.3 + 0.7 * (1 - Math.exp(-0.8 * this.waveHeightM));

    const detail = this.detailTime ?? this.time;
    LAYERS.forEach(([scale, driftU, driftV, turned], i) => {
      const a = turned ? 0.8 * chart.u - 0.6 * chart.v : chart.u;
      const b = turned ? 0.6 * chart.u + 0.8 * chart.v : chart.v;
      this.offsets[i].value.set((a * scale + detail * driftU) % 1, (b * scale + detail * driftV) % 1);
    });

    // Waves shrink to nothing as they fall below a pixel, then the grid is skipped.
    const cylinder = this.shape.kind === 'cylinder' ? this.shape : undefined;
    const half = (cylinder?.lengthM ?? 2e9) / 2;
    /** Metres past the end of a cylinder. */
    const past = cylinder ? Math.max(0, Math.abs(point[2]) - half) : 0;
    u.half.value = half;
    const fade = 1 - smooth(250, 900, Math.abs(h) / (0.4 + 0.3 * this.waveHeightM));
    const amplitudes = Swell.amplitudes(this.waveHeightM);
    this.swell.waves.forEach((wave, i) => {
      this.waveK[i].set(dot(wave.k, x), dot(wave.k, up), dot(wave.k, z), this.swell.phase(wave, point, this.time));
      if (this.shape.kind === 'cylinder') this.waveK[i].set(wave.k[0], 0, wave.k[2], this.waveK[i].w);
      this.waveA[i].x = amplitudes[i % WAVE_COUNT] * fade;
    });
    // From higher up the same grid stretches: coarser triangles over a wider sea.
    u.gridScale.value = Math.max(1, Math.abs(h) / 12);
    this.near.visible = fade > 0 && this.outer > 4 && past < this.outer * u.gridScale.value && !(past > 0 && h < 0);
    u.reach.value = this.near.visible ? Math.min(this.outer, REACH * u.gridScale.value) : 0;
    // Under the viewer: the open sea, or the flowing water it stands in or above.
    const flow = this.flowAt(point);
    const waves = flow && flow.share > 0 ? flow.share * this.swell.heightAt(point, this.time, this.waveHeightM) * fade : 0;
    const level = flow ? (flow.depth > 0.02 ? flow.height + waves : -1e6) : 0;
    const band = this.viewingRadius + 2 * this.waveHeightM + 0.3;
    u.local.value = flow ? 1 : 0;
    u.straddling.value = past === 0 && Math.abs(h - level) < band ? 1 : 0;
    u.submerged.value = past === 0 && h - level <= -band ? 1 : 0;
    // The habitat's hull is opaque: nothing to draw from space outside it, except through an open end.
    this.object.visible = !(cylinder && past === 0 && h < -0.25 * cylinder.radiusM);
    this.placeStreams(point, half, flow, level);
    this.updateSpray(point, camera);
    if (this.near.visible) this.faceSectors(camera as PerspectiveCamera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const { flow } of [...this.streams]) this.removeFlow(flow);
    this.object.removeFromParent();
    for (const mesh of [this.far, this.near, this.drops]) {
      mesh.geometry.dispose();
      (mesh.material as NodeMaterial).dispose();
    }
    for (const shared of [ripples, lace]) {
      if (--shared.users === 0) {
        shared.map?.dispose();
        shared.map = undefined;
      }
    }
  }

  /** Seeded, so a replay throws the same drops. */
  private readonly random = (): number => {
    this.randomState = (this.randomState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.randomState ^ (this.randomState >>> 15), 1 | this.randomState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  private flowAt(point: Vec3): ReturnType<WaterFlow['read']> {
    for (const { flow } of this.streams) {
      const found = flow.read(point);
      if (found) return found;
    }
    return undefined;
  }

  /** Place each square of flowing water in the viewer's tangent frame, and cut the open sea out of it. */
  private placeStreams(point: Vec3, half: number, flow: ReturnType<WaterFlow['read']>, level: number): void {
    const { chart, u } = this;
    const { x, up, z } = chart;
    const toTangent = new Matrix4().set(x[0], x[1], x[2], 0, up[0], up[1], up[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1);
    const surface = u.place.value;
    const fromTangent = toTangent.clone().transpose().setPosition(surface.x, surface.y, surface.z);
    u.cycle.value = ((this.detailTime ?? this.time) / FLOW_CYCLE) % 1;
    let shown = 0;
    for (const stream of this.streams) {
      const { frame, halfX, halfZ, cellM, blend } = stream.flow;
      const e = frame.elements;
      const centre: Vec3 = [e[12], e[13], e[14]];
      const away: Vec3 = [centre[0] - point[0], centre[1] - point[1], centre[2] - point[2]];
      const size = Math.max(halfX, halfZ);
      const visible = Math.hypot(...away) < size * 600 && Math.abs(centre[2]) < half + size;
      stream.mesh.visible = visible;
      if (!visible) continue;
      const turn = toTangent.clone().multiply(frame);
      stream.toLocal.value.setFromMatrix4(turn);
      stream.origin.value.set(dot(away, x), dot(away, up), dot(away, z));
      const t = turn.elements;
      // The axes of a cylinder's tangent frame follow the wall, so there only their direction can differ.
      if (this.shape.kind === 'cylinder') stream.turn.value.set(1, 0, 0, Math.sign(e[10]));
      else stream.turn.value.set(t[0], t[8], t[2], t[10]);
      stream.bodyZ.value.set(e[2], e[6], e[10]);
      stream.blend.value = blend;
      const [fx, fy, fz] = [0, 4, 8].map((o): Vec3 => [e[o], e[o + 1], e[o + 2]]);
      this.swell.waves.forEach((wave, i) => {
        const phase = this.swell.phase(wave, centre, this.time);
        if (this.shape.kind === 'cylinder') stream.waveK[i].set(wave.k[0], 0, wave.k[2] * Math.sign(e[10]), phase);
        else stream.waveK[i].set(dot(wave.k, fx), dot(wave.k, fy), dot(wave.k, fz), phase);
      });
      (u.flowFrame.array[shown] as Matrix4).copy(frame).invert().multiply(fromTangent);
      // The sea stops just inside the outermost cells, so the two overlap by a hair.
      const reach = this.shape.kind === 'plane' ? 1e6 : 0.5 * this.shape.radiusM;
      (u.flowSize.array[shown] as Vector4).set(halfX - 0.35 * cellM, halfZ - 0.35 * cellM, reach, 0);
      shown++;
    }
    u.flows.value = shown;
    if (flow) {
      const at = this.streams.find((stream) => stream.flow.read(point))!.turn.value;
      u.level.value.set(at.x * flow.slopeX + at.y * flow.slopeZ, level, at.z * flow.slopeX + at.w * flow.slopeZ);
    }
  }

  private updateSpray(point: Vec3, camera: Camera): void {
    const { spray, time } = this;
    const passed = Math.min(0.1, Math.max(0, time - (this.sprayedAt ?? time)));
    this.sprayedAt = time;
    for (const { flow } of this.streams) {
      if (passed === 0 || this.sprayRate <= 0) break;
      const middle = flow.toBody(0, 0, 0);
      const size = Math.max(flow.halfX, flow.halfZ);
      const near = 1 - smooth(size + 120, size + 420, Math.hypot(middle[0] - point[0], middle[1] - point[1], middle[2] - point[2]));
      this.sprayDue += this.sprayRate * passed * near * Math.min(1, flow.roughness / 60);
      for (; this.sprayDue >= 1; this.sprayDue--) flow.throwDrop(this.random, (drop) => spray.add(drop, time));
    }
    const alive = spray.alive(time);
    this.drops.visible = alive;
    if (!alive) return;
    const view = this.inverse.copy(camera.matrixWorldInverse).multiply(this.bodyWorld);
    this.u.sprayView.value.setFromMatrix4(view);
    const [x, y, z] = spray.anchor;
    this.u.sprayFrom.value.set(x - point[0], y - point[1], z - point[2]).applyMatrix3(this.u.sprayView.value);
    this.u.sprayTime.value = time - spray.epoch;
  }

  /** Draw only the wedges of the grid the camera can see. */
  private faceSectors(camera: PerspectiveCamera): void {
    const perSector = this.near.geometry.index!.count / (2 * SECTORS);
    const project = camera.projectionMatrixInverse;
    const toLocal = this.inverse.copy(this.basis).invert();
    const ahead = this.ahead.set(0, 0, -1).transformDirection(toLocal);
    const heading = Math.atan2(ahead.z, ahead.x);
    const down = Math.abs(ahead.y);
    let half = 0;
    let steepest = 0;
    for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) {
      const ray = this.ray.set(px, py, 0.5).applyMatrix4(project).normalize().transformDirection(toLocal);
      const turn = Math.atan2(ray.z, ray.x) - heading;
      half = Math.max(half, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
      steepest = Math.max(steepest, Math.acos(Math.min(1, Math.abs(ray.dot(ahead)))));
    }
    // Looking straight up or down inside the view brings every direction on screen.
    if (Math.asin(Math.min(1, down)) + steepest > Math.PI / 2 - 0.02) half = Math.PI;
    const size = (2 * Math.PI) / SECTORS;
    const count = Math.min(SECTORS, Math.ceil((2 * half) / size) + 4);
    const first = Math.floor((heading - half) / size) - 2;
    this.near.geometry.setDrawRange((((first % SECTORS) + SECTORS) % SECTORS) * perSector, count * perSector);
  }

  /** Every pixel: the analytic surface past the grid, and the water around a submerged viewer. */
  private farMaterial(): NodeMaterial {
    const material = waterMaterial('LodWaterFar');
    material.depthTest = material.depthWrite = false;
    const { curvature, axial } = shapeCurvature(this.shape);
    const k = float(curvature);
    const u = this.u;
    const corner = positionGeometry.xy;
    material.vertexNode = vec4(corner, 0.5, 1);
    const point: Node = cameraProjectionMatrixInverse.mul(vec4(corner, 0.5, 1));
    const ray: Node = varying(u.toView.transpose().mul(point.xyz.div(point.w)), 'vWaterRay');

    material.fragmentNode = Fn(() => {
      const v: Node = ray.normalize().toVar();
      const h: Node = u.h;
      const lens: Node = u.lens;
      const a: Node = k.mul(v.dot(v.mul(vec3(1, 1, axial)))).toVar();
      const b: Node = k.mul(h).add(1).mul(v.y).toVar();
      const c: Node = h.mul(k.mul(h).add(2)).toVar();
      const disc: Node = b.mul(b).sub(a.mul(c)).toVar();
      const q: Node = b.negate().sub(select(b.lessThan(0), -1, 1).mul(sqrt(disc.max(0)))).toVar();
      const t0: Node = select(q.equal(0), 0, c.div(q)).toVar();
      const t1: Node = (curvature === 0 ? float(FAR) : select(a.equal(0), FAR, q.div(a))).toVar();
      const t: Node = select(disc.lessThan(0), FAR, select(t0.greaterThan(lens), t0, select(t1.greaterThan(lens), t1, FAR))).toVar();
      const side: Node = a.mul(lens).add(b.mul(2)).mul(lens).add(c).toVar();
      If(u.straddling.greaterThan(0.5), () => {
        const at = v.mul(lens);
        side.assign(h.add(at.y).sub(this.waves(at.xz, float(0.05)).height).mul(2));
      });
      If(u.local.greaterThan(0.5), () => {
        const at = v.mul(lens);
        side.assign(h.add(at.y).sub(u.level.y).sub(u.level.xz.dot(at.xz)).mul(2));
      });
      const ended = this.shape.kind === 'cylinder' && this.shape.lengthM !== undefined;
      const between = (along: Node): Node => u.place.z.add(v.z.mul(along)).abs().lessThan(u.half);
      const wet: Node = (ended ? side.lessThan(0).and(between(lens)) : side.lessThan(0)).toVar();
      if (ended) {
        // From outside, past an end: look for the inner wall, not the outer one that hides it.
        If(wet.not().and(h.lessThan(0)).and(t.lessThan(FAR)), () => {
          t.assign(select(between(t), FAR, t0.max(t1)));
        });
        If(between(t).not(), () => {
          t.assign(FAR);
        });
        t1.assign(select(between(t1), t1, FAR));
      }
      // Inside a lake that stands above the sea, the sea's own surface means nothing.
      If(wet.and(u.local.greaterThan(0.5)).and(h.greaterThan(0)), () => {
        t.assign(FAR);
      });
      // The grid draws the surface inside its reach. Past it, a ray may still meet the far wall of a habitat.
      // The two overlap by a hair, where the waves have already faded to nothing.
      const edge: Node = u.reach.mul(0.985);
      const reach: Node = this.across(v, t).toVar();
      If(reach.lessThan(edge), () => {
        t.assign(select(t1.greaterThan(t).and(this.across(v, t1).greaterThanEqual(edge)), t1, FAR));
      });
      If(wet.not().and(t.greaterThanEqual(FAR)), () => {
        Discard();
      });
      const object: Node = this.sceneDistance(screenUV).toVar();
      If(wet.not().and(object.lessThan(t)), () => {
        Discard();
      });
      const p: Node = v.mul(t.min(4e8)).add(vec3(0, h, 0)).toVar();
      If(wet.not().and(this.flowed(p)), () => {
        Discard();
      });
      const up: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const colour: Node = vec3(0).toVar();
      If(wet, () => {
        colour.assign(this.below(v, t, up, vec2(0), p, object));
      }).Else(() => {
        colour.assign(this.above(v, t, up, vec2(0), p, vec2(0), float(0), object));
      });
      // Multiplied away: this read is what makes the copies.
      const copies = this.sceneColour.r.add(this.sceneDepth.r).mul(0);
      return vec4(this.waterline(colour, side).add(copies), 1);
    })();
    return material;
  }

  /** The displaced surface around the viewer. */
  private nearMaterial(): NodeMaterial {
    const material = waterMaterial('LodWaterNear');
    material.side = DoubleSide;
    material.depthTest = material.depthWrite = true;
    const u = this.u;
    const { curvature, axial } = shapeCurvature(this.shape);
    const k = float(curvature);

    const grid: Node = positionGeometry; // Direction in xy, distance in z.
    const distance: Node = grid.z.mul(u.gridScale).min(u.reach);
    const at: Node = grid.xy.mul(distance);
    const spacing: Node = attribute('spacing', 'float').mul(u.gridScale);
    const rest: Node = this.rest(at);
    const up: Node = vec3(k.mul(rest.x), k.mul(rest.y).add(1), k.mul(rest.z).mul(axial));
    const wave: Node = Fn(() => {
      const w = this.waves(at, spacing, rest);
      const edge = smoothstep(u.reach.mul(0.6), u.reach.mul(0.97), distance).oneMinus();
      return vec4(w.height, w.slope, w.breaking).mul(edge);
    })().toVar('waterWave');
    const offset: Node = rest.add(up.mul(wave.x)).sub(vec3(0, u.h, 0));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(u.toView.mul(offset), 1));
    const vOffset: Node = varying(offset, 'vWaterOffset');
    const vWave: Node = varying(wave, 'vWaterWave');
    const vRest: Node = varying(vec4(at, 0, 0), 'vWaterRest');

    material.fragmentNode = Fn(() => {
      const t: Node = vOffset.length().toVar();
      t.lessThan(u.lens).discard();
      const v: Node = vOffset.div(t).toVar();
      const p: Node = vOffset.add(vec3(0, u.h, 0)).toVar();
      if (this.shape.kind === 'cylinder' && this.shape.lengthM !== undefined) {
        p.z.add(u.place.z).abs().greaterThan(u.half).discard();
      }
      this.flowed(p).discard();
      const localUp: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const object: Node = this.sceneDistance(screenUV).toVar();
      const slope: Node = vWave.yz;
      const colour: Node = vec3(0).toVar();
      // Triangles wind to face the seabed.
      If(u.submerged.greaterThan(0.5).or(u.straddling.greaterThan(0.5).and(frontFacing)), () => {
        colour.assign(this.below(v, t, localUp, slope, p, object));
      }).Else(() => {
        const crest = vWave.x.div(u.waveHeight.add(0.05));
        const foam = this.foam(vRest.xy, vWave.w);
        colour.assign(this.above(v, t, localUp, slope, p, foam, crest, object));
      });
      return vec4(colour, 1);
    })();
    return material;
  }

  /** True where a square of flowing water takes the place of the open sea. */
  private flowed(p: Node): Node {
    const u = this.u;
    return Fn(() => {
      const found = float(0).toVar();
      Loop({ start: 0, end: u.flows, type: 'int' }, ({ i }: { i: Node }) => {
        const q = u.flowFrame.element(i).mul(vec4(p, 1)).xyz.toVar();
        const size = u.flowSize.element(i);
        const x = this.shape.kind === 'cylinder' ? this.around(q.x, q.y) : q.x;
        If(x.abs().lessThan(size.x).and(q.z.abs().lessThan(size.y)).and(q.y.abs().lessThan(size.z)), () => {
          found.assign(1);
        });
      });
      return found;
    })().greaterThan(0.5);
  }

  /** Metres around the wall of a cylinder, from its lowest point in a tangent frame. */
  private around(x: Node, y: Node): Node {
    const r = (this.shape as { radiusM: number }).radiusM;
    return x.atan(float(r).sub(y)).mul(r);
  }

  /** A square of flowing water. Close to the sea it carries the sea's waves and shares every part of its look. */
  private flowMaterial(stream: Stream): NodeMaterial {
    const material = waterMaterial('LodWaterFlow');
    material.side = DoubleSide;
    material.depthTest = material.depthWrite = true;
    const u = this.u;
    const { curvature, axial } = shapeCurvature(this.shape);
    const k = float(curvature);
    const cylinder = this.shape.kind === 'cylinder';

    const rest: Node = positionGeometry;
    const up: Node = attribute('flowUp', 'vec3');
    const chart: Node = attribute('flowChart', 'vec2');
    const state: Node = attribute('flowState', 'vec4');
    const motion: Node = attribute('flowMotion', 'vec4');
    const past: Node = attribute('flowPast', 'vec2');
    const flat: Node = stream.origin.add(stream.toLocal.mul(rest));
    const wave: Node = Fn(() => {
      // Drop the same short waves as the open sea does at this distance.
      const distance = flat.xz.length().toVar();
      const spacing = distance.mul((2 * Math.PI) / SECTORS).max(u.gridScale.mul(NEAR_SPACING)).max(0.9 * stream.flow.cellM);
      const w = this.waves(chart, spacing, rest, stream);
      const edge = smoothstep(u.reach.mul(0.6), u.reach.mul(0.97).max(1), distance).oneMinus();
      return vec4(w.height, w.slope, w.breaking).mul(edge).mul(state.y);
    })().toVar('flowWave');
    const height: Node = mix(past.x, state.x, stream.blend).add(wave.x);
    const offset: Node = flat.add(stream.toLocal.mul(up).mul(height));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(u.toView.mul(offset), 1));
    const vOffset: Node = varying(offset, 'vFlowOffset');
    const vSlope: Node = varying(vec4(motion.xy.add(wave.yz), wave.x, wave.w), 'vFlowSlope');
    const vState: Node = varying(vec4(state.yzw, past.y), 'vFlowState');
    const vMotion: Node = varying(vec4(chart, motion.zw), 'vFlowMotion');
    const turned = (slope: Node): Node => vec2(slope.dot(stream.turn.xy), slope.dot(stream.turn.zw));

    material.fragmentNode = Fn(() => {
      vState.w.lessThan(0.5).discard();
      const t: Node = vOffset.length().toVar();
      t.lessThan(u.lens).discard();
      const v: Node = vOffset.div(t).toVar();
      const p: Node = vOffset.add(vec3(0, u.h, 0)).toVar();
      if (cylinder) p.z.add(u.place.z).abs().greaterThan(u.half).discard();
      const localUp: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const object: Node = this.sceneDistance(screenUV).toVar();
      const slope: Node = turned(vSlope.xy).toVar();
      const colour: Node = vec3(0).toVar();
      const share: Node = vState.x.clamp(0, 1).toVar();
      const speed: Node = vMotion.zw.length().toVar();
      If(u.submerged.greaterThan(0.5).or(u.straddling.greaterThan(0.5).and(frontFacing)), () => {
        colour.assign(this.below(v, t, localUp, slope, p, object));
      }).Else(() => {
        const at = cylinder ? vec2(this.around(p.x, p.y), p.z) : p.xz;
        const caps = this.foam(at, vSlope.w);
        const carried = this.current(vMotion.xy, vMotion.zw, speed, vState.y, t).toVar();
        const foam: Node = vec4(caps.x.max(carried.x), caps.y.max(carried.y), caps.zw).toVar();
        // Still water keeps the sea's ripples. A current replaces them with its own.
        const calm = smoothstep(0.15, 1.6, speed).mul(share.oneMinus()).mul(0.75).oneMinus();
        const small = this.ripple(p, t).mul(calm).add(turned(carried.zw));
        const crest = vSlope.z.div(u.waveHeight.add(0.05));
        colour.assign(this.above(v, t, localUp, slope, p, foam, crest, object, { small, river: vState.z }));
        // A film of water has no edge: it thins out over the ground.
        const thick = object.sub(t);
        colour.assign(mix(reuse(this.sceneColour, screenUV).rgb, colour, smoothstep(0, 0.14, thick)));
      });
      return vec4(colour, 1);
    })();
    return material;
  }

  /**
   * What a current carries past: foam cover in x, bubbles in y, slope of its ripples in zw, along the grid.
   *
   * Two copies of each pattern travel with the water, half a cycle apart. Each starts again while it is invisible, so
   * the pattern moves at the true speed and never stretches far.
   */
  private current(at: Node, velocity: Node, speed: Node, amount: Node, t: Node): Node {
    const u = this.u;
    const uv = at.toVar();
    const dx = dFdx(uv).toVar();
    const dy = dFdy(uv).toVar();
    const out: Node = vec4(0).toVar();
    // Neighbouring places start again at different moments, so the surface never pulses as one.
    const start = texture(ripples.map!, uv.mul(0.017)).b;
    const phase = fract(u.cycle.add(start.mul(3))).toVar();
    const rough = smoothstep(0.12, 2.6, speed).mul(mix(1, 0.4, u.stylized)).toVar();
    const [wide, mid, fine] = FLOW_LAYERS;
    for (const lag of [0, 0.5]) {
      const now = fract(phase.add(lag)).toVar();
      const weight = now.mul(2).sub(1).abs().oneMinus().toVar();
      const q = uv.sub(velocity.mul(now.sub(0.5)).mul(FLOW_CYCLE)).add(lag * 37).toVar();
      If(rough.greaterThan(0.01), () => {
        const read = (scale: number, from: number, to: number) =>
          texture(ripples.map!, q.mul(scale)).grad(dx.mul(scale), dy.mul(scale)).rg.sub(0.5).mul(smoothstep(from, to, t).oneMinus());
        const slope = read(wide, 200, 900).mul(0.9).add(read(mid, 60, 400).mul(0.8)).add(read(fine, 15, 120).mul(0.5));
        out.zw.addAssign(slope.mul(rough).mul(weight));
      });
      If(amount.greaterThan(0.012), () => {
        const cover = this.lace(q.mul(1.5), dx.mul(1.5), dy.mul(1.5), amount);
        out.xy.addAssign(cover.xy.mul(weight));
      });
    }
    return out;
  }

  private sprayMaterial(): NodeMaterial {
    const u = this.u;
    const material = waterMaterial('LodWaterSpray');
    material.blending = NormalBlending;
    material.depthTest = true;
    material.depthWrite = false;
    const corner: Node = positionGeometry.xy;
    const from: Node = attribute('sprayFrom', 'vec4');
    const speed: Node = attribute('spraySpeed', 'vec4');
    const rise: Node = attribute('sprayRise', 'vec4');
    const age: Node = u.sprayTime.sub(from.w);
    const life: Node = rise.w.abs();
    const mist: Node = select(rise.w.lessThan(0), 1, 0);
    const left: Node = age.div(life.max(0.01));
    const placed: Node = Fn(() => {
      const a = age.max(0).toVar();
      const flown = speed.xyz.mul(a).sub(rise.xyz.mul(a.mul(a).mul(4.905)));
      const drag = 2.4;
      const drifted = speed.xyz.mul(a.mul(-drag).exp().oneMinus().div(drag)).sub(rise.xyz.mul(a.mul(a).mul(0.4)));
      const centre = u.sprayFrom.add(u.sprayView.mul(from.xyz.add(select(mist.greaterThan(0.5), drifted, flown)))).toVar();
      // Never thinner than about a pixel. The shader makes up for it by fading.
      const real = speed.w.mul(mist.mul(a).mul(2).add(1)).toVar();
      const size = real.max(centre.length().mul(0.0009)).toVar();
      const going = u.sprayView.mul(speed.xyz.sub(rise.xyz.mul(a.mul(9.81)))).xy.toVar();
      const fast = going.length().toVar();
      const along = select(fast.greaterThan(0.01), going.div(fast.max(0.01)), vec2(0, 1)).toVar();
      const long = size.add(fast.mul(0.014).mul(mist.oneMinus()));
      const spread = along.mul(corner.y.mul(long)).add(vec2(along.y, along.x.negate()).mul(corner.x.mul(size)));
      const there = cameraProjectionMatrix.mul(vec4(centre.add(vec3(spread, 0)), 1));
      const flying = age.greaterThanEqual(0).and(age.lessThan(life)).and(centre.z.lessThan(u.lens.negate()));
      return select(flying, there, vec4(2, 2, 2, 1));
    })();
    material.vertexNode = placed;
    const vCorner: Node = varying(vec4(corner, mist, left), 'vSpray');
    const vFade: Node = varying(
      speed.w.div(speed.w.max(u.sprayFrom.add(u.sprayView.mul(from.xyz)).length().mul(0.0009))),
      'vSprayFade',
    );
    material.fragmentNode = Fn(() => {
      const r = vCorner.xy.length().toVar();
      r.greaterThan(1).discard();
      const drop = smoothstep(0.5, 1, r).oneMinus().mul(0.85);
      const puff = r.oneMinus().pow(1.6).mul(0.2).mul(vCorner.w.oneMinus()).mul(smoothstep(0, 0.12, vCorner.w));
      const alpha = mix(drop, puff, vCorner.z).mul(vFade);
      const lit = u.sunColor.mul(0.62).add(u.zenith.mul(0.25)).add(u.horizon.mul(0.2));
      return vec4(u.foam.mul(lit).mul(this.daylight(vec3(0, 1, 0))), alpha);
    })();
    return material;
  }

  /** Where a point of the flat chart rests on the still surface, in the tangent frame. */
  private rest(at: Node): Node {
    if (this.shape.kind === 'plane') return vec3(at.x, 0, at.y);
    const { curvature } = shapeCurvature(this.shape);
    if (this.shape.kind === 'sphere') {
      const q = at.dot(at);
      return vec3(at.x, q.mul(-curvature).div(sqrt(q.mul(curvature * curvature).oneMinus()).add(1)), at.y);
    }
    const r = this.shape.radiusM;
    const half = at.x.div(2 * r).sin();
    return vec3(at.x.div(r).sin().mul(r), half.mul(half).mul(2 * r), at.y);
  }

  /** Distance over the chart from the viewer to a point `t` along `v`. */
  private across(v: Node, t: Node): Node {
    const p = v.xz.mul(t);
    if (this.shape.kind !== 'cylinder') return p.length();
    // Measure around the wall. The opposite side counts as far away.
    const r = this.shape.radiusM;
    const rise = this.u.h.add(v.y.mul(t));
    return vec2(p.x.atan(float(r).sub(rise)).mul(r), p.y).length();
  }

  /** The same sum as `Swell.heightAt`, with its slope. Waves the local grid spacing cannot carry fade out. */
  private waves(at: Node, spacing: Node, rest: Node = this.rest(at), from: Pick<Stream, 'waveK' | 'bodyZ'> = { waveK: this.waveK, bodyZ: this.u.bodyZ }): { height: Node; slope: Node; breaking: Node } {
    const height = float(0).toVar();
    const slope = vec2(0).toVar();
    // Crest sharpness now and at two earlier moments: foam stays behind as the crest moves on.
    const sharp = vec3(0).toVar();
    const waveK: Node = uniformArray(from.waveK);
    const waveA: Node = uniformArray(this.waveA);
    const sphere = this.shape.kind === 'sphere';
    const share = vec2(1, 0).toVar();
    if (sphere) {
      const { curvature } = shapeCurvature(this.shape);
      const z = rest.mul(curvature).add(vec3(0, 1, 0)).dot(from.bodyZ);
      const first = smoothstep(0.2, 0.7, z.mul(z).oneMinus());
      share.assign(vec2(first, sqrt(first.mul(first).oneMinus().max(0))));
    }
    const place = sphere ? rest : vec3(at.x, 0, at.y);
    Loop(this.waveK.length, ({ i }: { i: Node }) => {
      const wk = waveK.element(i).toVar();
      const wa = waveA.element(i).toVar();
      const size = wk.xyz.length();
      const a = wa.x.mul(smoothstep(4, 8, wa.y.div(spacing))).toVar();
      if (sphere) a.mulAssign(select(wa.w.lessThan(0.5), share.x, share.y));
      const angle = wk.w.add(wk.xyz.dot(place)).toVar();
      const c = angle.cos().toVar();
      const s = angle.sin().toVar();
      const steep = a.mul(size).toVar();
      height.addAssign(a.mul(c).add(a.mul(steep).mul(0.5).mul(c.mul(c).mul(2).sub(1))));
      slope.subAssign(wk.xz.mul(a.mul(s)).mul(steep.mul(c).mul(2).add(1)));
      const ago = wa.z.mul(vec2(0.9, 2.1)).toVar();
      sharp.addAssign(steep.mul(vec3(c, c.mul(ago.cos()).sub(s.mul(ago.sin())))));
    });
    const breaking = smoothstep(vec3(0.185, 0.2, 0.225), vec3(0.4, 0.47, 0.57), sharp).mul(vec3(1, 0.74, 0.5));
    return { height, slope, breaking: breaking.x.max(breaking.y).max(breaking.z) };
  }

  /** Whitecaps: coverage in x, bubbles beneath the surface in y, and the foam's own relief in zw. */
  private foam(at: Node, amount: Node): Node {
    const out: Node = vec4(0).toVar();
    const uv = at.toVar();
    const dx = dFdx(uv).toVar();
    const dy = dFdy(uv).toVar();
    If(amount.greaterThan(0.012), () => {
      out.assign(this.lace(uv, dx, dy, amount, this.offsets[3], this.offsets[4]));
    });
    return out;
  }

  /** The foam pattern at a place, opening from solid cover into holes and threads as `amount` falls. */
  private lace(at: Node, dx: Node, dy: Node, amount: Node, broadLayer: Node = vec2(0), fineLayer: Node = vec2(0)): Node {
    const u = this.u;
    const wide: Node = mix(1, 0.6, u.stylized);
    const s0 = wide.mul(LAYERS[3][0]);
    const s1 = wide.mul(LAYERS[4][0]);
    const broad = texture(lace.map!, at.mul(s0).add(broadLayer.mul(wide))).grad(dx.mul(s0), dy.mul(s0)).toVar();
    const fine = texture(lace.map!, turn(at).mul(s1).add(fineLayer.mul(wide))).grad(turn(dx).mul(s1), turn(dy).mul(s1)).toVar();
    const web = mix(broad.r, fine.r, mix(0.42, 0.16, u.stylized));
    const kept = amount.mul(broad.a.mul(0.9).add(0.35)).min(mix(0.93, 0.66, u.stylized));
    const blur = dx.length().max(dy.length()).mul(wide).mul(1.3).min(0.4);
    const soft = mix(0.13, 0.03, u.stylized).add(blur);
    const edge = kept.oneMinus();
    const cover = smoothstep(edge.sub(soft), edge.add(soft), web).mul(smoothstep(0.012, 0.12, amount));
    return vec4(cover, amount.mul(0.75), broad.gb.sub(0.5).add(fine.gb.sub(0.5).mul(0.42)).mul(cover));
  }

  /** Fine ripples, fading out where they fall below a pixel. */
  private ripple(p: Node, t: Node): Node {
    const [a, b, c, , , d, e] = this.offsets;
    const at = p.xz;
    const map = ripples.map!;
    const strength = this.u.ripple.mul(mix(1, 0.35, this.u.stylized));
    const base: Node = texture(map, at.mul(LAYERS[0][0]).add(a)).toVar();
    const vast: Node = texture(map, turn(at).mul(LAYERS[5][0]).add(d)).toVar();
    // Every tile is the same, and calm water shows it. Patches of stronger and weaker ripples, each set by a layer
    // several times wider, hide the grid without bending the pattern.
    const patchy = (b: Node) => smoothstep(0.32, 0.68, b).mul(1.5).add(0.25);
    const gusts: Node = patchy(texture(map, at.mul(LAYERS[6][0]).add(e)).b).toVar();
    const slope: Node = base.rg.sub(0.5).mul(patchy(vast.b)).mul(smoothstep(150, 900, t).oneMinus());
    const wide: Node = vast.rg.sub(0.5).mul(0.55).mul(gusts).mul(smoothstep(900, 4500, t).oneMinus());
    const mid: Node = texture(map, turn(at).mul(LAYERS[1][0]).add(b)).gr.sub(0.5).mul(0.63).mul(patchy(base.b)).mul(smoothstep(40, 320, t).oneMinus());
    const fine: Node = texture(map, at.mul(LAYERS[2][0]).add(c)).rg.sub(0.5).mul(0.35).mul(patchy(base.b)).mul(smoothstep(8, 60, t).oneMinus());
    return slope.add(wide).add(mid).add(fine).mul(strength).mul(0.62);
  }

  /** Metres from the eye to the scene behind a pixel. */
  private sceneDistance(uv: Node): Node {
    const d: Node = reuse(this.sceneDepth, uv).r;
    const empty = this.options.reversedDepth ? d.lessThanEqual(0) : d.greaterThanEqual(1);
    return select(empty, FAR, (getViewPosition(uv, d, cameraProjectionMatrixInverse)).length());
  }

  private sky(direction: Node, up: Node): Node {
    const rise = direction.dot(up).max(0);
    return mix(this.u.horizon, this.u.zenith, rise.pow(0.55)).mul(this.daylight(up));
  }

  /** 0 at night to 1 in full day, at a place with this vertical. Light bounces around the inside of a habitat. */
  private daylight(up: Node): Node {
    const dark = this.shape.kind === 'cylinder' ? 0.55 : 0.03;
    return mix(dark, 1, smoothstep(-0.14, 0.3, up.dot(this.u.sun)));
  }

  private above(v: Node, t: Node, up: Node, slope: Node, p: Node, foam: Node, crest: Node, object: Node, flow?: { small: Node; river: Node }): Node {
    const u = this.u;
    const cylinder = this.shape.kind === 'cylinder';
    const small: Node = (flow?.small ?? this.ripple(p, t)).toVar();
    const n: Node = tilt(up, slope.add(small), cylinder).toVar();
    const nv: Node = n.dot(v).negate().clamp(0.02, 1).toVar();
    const rough: Node = smoothstep(60, 2500, t).toVar();
    const day: Node = this.daylight(up).toVar();

    // Rough water never becomes a perfect mirror at the horizon, because the waves lean towards the viewer.
    const fresnel: Node = nv.oneMinus().pow(5).mul(mix(0.94, 0.62, rough)).add(0.02).toVar();
    const bounce: Node = v.reflect(n).toVar();
    const lift = bounce.add(up.mul(bounce.dot(up).negate().max(0).mul(2)));
    const sky: Node = this.sky(lift, up);
    const facing: Node = bounce.dot(u.sun).max(0).toVar();
    const glint: Node = facing.pow(mix(900, 70, rough)).mul(mix(9, 0.55, rough)).add(facing.pow(60).mul(0.12));

    const place = u.toBody.mul(p).add(u.place);
    const wide = place.xz.add(place.y.mul(vec2(0.29, 0.67)));
    const variation: Node = texture(ripples.map!, wide.mul(1.3e-7)).b
      .add(texture(ripples.map!, wide.mul(4.7e-6)).b)
      .sub(1)
      .toVar();
    const through: Node = v.dot(u.sun).max(0).pow(3).mul(0.7).add(0.3).mul(crest.mul(0.55).add(0.12).max(0));
    const tone: Node = through.add(variation.mul(0.12)).add(small.y.add(slope.y).mul(0.12)).clamp(0, 1).toVar();
    const steps = tone.mul(2.6).add(0.12).toVar();
    const band = floor(steps).add(smoothstep(0.44, 0.56, fract(steps))).mul(0.34).clamp(0, 1);
    const sunlit = n.dot(u.sun).max(0).mul(0.55).add(0.45);
    const deep: Node = flow ? mix(u.deep, u.river, flow.river.mul(0.75)) : u.deep;
    const body: Node = mix(deep, u.shallow, mix(tone, band, u.stylized)).mul(mix(sunlit, 1, u.stylized)).mul(day).mul(u.sunColor);

    // Bend the view of what lies below, unless that would pick up something in front of the water.
    const depth: Node = object.sub(t).max(0);
    const bent: Node = screenUV.add(n.sub(up).xz.mul(depth.min(3)).mul(0.05).div(t.mul(0.3).add(1))).clamp(0.001, 0.999).toVar();
    const behind: Node = this.sceneDistance(bent).toVar();
    const clear = behind.greaterThan(t);
    const seen: Node = reuse(this.sceneColour, select(clear, bent, screenUV)).rgb;
    const water: Node = select(clear, behind, object).sub(t).max(0);
    const thick = flow ? ABSORPTION.add(vec3(0.16, 0.13, 0.17).mul(flow.river)) : ABSORPTION;
    const light = thick.mul(water.negate()).exp();
    const colour: Node = mix(body, seen, light).toVar();

    // Whiter where bubbles hang below the surface.
    colour.assign(mix(colour, u.shallow.mul(day).mul(1.15), foam.y.mul(0.5)));
    colour.assign(mix(colour, sky, fresnel));
    const crisp = mix(glint, smoothstep(0.985, 0.992, facing).mul(1.2), u.stylized.mul(rough.oneMinus()));
    colour.addAssign(u.sunColor.mul(crisp).mul(day).mul(foam.x.oneMinus()));

    // Bubbles scatter light every way, so foam is matt, lit by most of the sky and never fully dark.
    const relief = tilt(up, slope.sub(foam.zw.mul(0.6)), cylinder);
    const sunny = relief.dot(u.sun).add(0.45).div(1.45).max(0);
    const natural = u.sunColor.mul(sunny).mul(0.72).add(u.zenith.mul(0.32).add(u.horizon.mul(0.1)));
    const graphic = mix(u.horizon, u.sunColor, smoothstep(0.35, 0.5, foam.y));
    const white = u.foam.mul(mix(natural, graphic, u.stylized)).mul(day);
    colour.assign(mix(colour, white, foam.x.mul(0.95)));

    const clearAir = this.shape.kind === 'sphere' ? u.h.max(0).mul(-0.00012).exp() : float(1);
    const mist = t.mul(u.haze).negate().exp().oneMinus().mul(clearAir);
    return mix(colour, u.horizon.mul(day), mist);
  }

  /** The view through water: up to the surface, or to whatever is nearer. */
  private below(v: Node, t: Node, up: Node, slope: Node, p: Node, object: Node): Node {
    const u = this.u;
    const day: Node = this.daylight(vec3(0, 1, 0)).toVar();
    const n: Node = tilt(up, slope.add(this.ripple(p, t)), this.shape.kind === 'cylinder').toVar();
    const path: Node = t.min(object);
    const light = ABSORPTION.mul(path.negate()).exp();
    // Straight up you see out through the surface. Towards the edges it mirrors the water below.
    const open = smoothstep(0.55, 0.78, v.dot(n));
    const bent = screenUV.add(n.sub(up).xz.mul(0.09)).clamp(0.001, 0.999);
    const outside = reuse(this.sceneColour, bent).rgb;
    const dim = u.h.min(0).mul(0.035).exp().mul(day).mul(0.8);
    const glow = (along: Node) => {
      const beam = along.dot(u.sun).max(0).pow(10);
      return mix(u.deep, u.shallow, along.y.mul(0.5).add(0.36).add(beam.mul(0.35)).clamp(0.04, 1)).mul(dim);
    };
    const surface = mix(glow(v.reflect(n)), outside.mul(0.85).add(u.shallow.mul(0.12).mul(day)), open);
    const target = select(object.lessThan(t), reuse(this.sceneColour, screenUV).rgb, surface);
    return mix(glow(v), target, light);
  }

  /** A thin bright meniscus where the surface crosses the viewing bubble. */
  private waterline(colour: Node, side: Node): Node {
    const line = side.div(this.u.lens.mul(2));
    const fringe = fwidth(line).max(0.0015);
    const edge = smoothstep(fringe, fringe.mul(2).add(0.011), line.abs()).oneMinus();
    return mix(colour, this.u.horizon.mul(0.9), edge.mul(0.55).mul(this.u.straddling));
  }
}

/** One square of flowing water and where it is in the viewer's tangent frame. */
interface Stream {
  readonly flow: WaterFlow;
  mesh: Mesh;
  /** The sea's waves in the square's own frame. */
  readonly waveK: Vector4[];
  readonly toLocal: Node;
  readonly origin: Node;
  /** Turns a slope from the grid's axes to the viewer's. */
  readonly turn: Node;
  readonly bodyZ: Node;
  readonly blend: Node;
}

/** Per metre, red first. Clear open ocean, slightly strengthened so depth reads at game distances. */
const ABSORPTION: Node = vec3(0.3, 0.098, 0.052);

const depthCopies = new Map<boolean, Node>();

/** One depth copy per format, shared by all water like three.js's own colour copy. */
function depthCopy(reversed: boolean): Node {
  let copy = depthCopies.get(reversed);
  if (!copy) {
    const map = new DepthTexture(1, 1);
    // It must have the format of the depth buffer it comes from.
    map.type = reversed ? FloatType : UnsignedIntType;
    copy = viewportDepthTexture(screenUV, null, map);
    depthCopies.set(reversed, copy);
  }
  return copy;
}

/**
 * Read an existing copy of the scene. By default every read in a shader makes its own full-screen copy. Here only the
 * two originals copy, once a frame, as part of the first mesh drawn.
 */
function reuse(copy: Node, uv: Node): Node {
  const read = copy.sample(uv);
  read.updateBeforeType = NodeUpdateType.NONE;
  return read;
}

function waterMaterial(name: string): NodeMaterial {
  const material = new NodeMaterial();
  material.name = name;
  // In the transparent queue, so opaque objects are already there to refract. The shader does its own mixing.
  material.transparent = true;
  material.blending = NoBlending;
  material.fog = false;
  material.lights = false;
  return material;
}

function turn(at: Node): Node {
  return vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8)));
}

/** Any two directions along the surface under a vertical. */
function tangents(up: Vec3): [Vec3, Vec3] {
  const x = new Vector3(...up).cross(new Vector3(...(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]) as [number, number, number])).normalize();
  const z = x.clone().cross(new Vector3(...up));
  return [[x.x, x.y, x.z], [z.x, z.y, z.z]];
}

/** Tip the vertical `up` by a slope measured along the tangent axes at that place. */
function tilt(up: Node, slope: Node, cylinder: boolean): Node {
  const across = cylinder ? vec3(up.y, up.x.negate(), 0) : vec3(up.y, up.x.negate(), 0).normalize();
  const along = cylinder ? vec3(0, 0, 1) : across.cross(up);
  return up.sub(across.mul(slope.x)).sub(along.mul(slope.y)).normalize();
}

function smooth(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/** Rings around the viewer in wedges. Triangles keep their shape as they grow with distance. */
function sectorGrid(): BufferGeometry {
  const size = (2 * Math.PI) / SECTORS;
  const rings = [0];
  while (rings[rings.length - 1] < REACH) {
    const r = rings[rings.length - 1];
    rings.push(Math.min(REACH, r + Math.max(NEAR_SPACING, r * size)));
  }
  const n = rings.length;
  const position = new Float32Array((SECTORS + 1) * n * 3);
  const spacing = new Float32Array((SECTORS + 1) * n);
  for (let s = 0; s <= SECTORS; s++) {
    const angle = (s % SECTORS) * size;
    rings.forEach((r, i) => {
      position.set([Math.cos(angle), Math.sin(angle), r], (s * n + i) * 3);
      spacing[s * n + i] = Math.max(NEAR_SPACING, r * size);
    });
  }
  // Every wedge twice, so a view across the seam is still one run of the index.
  const index = new Uint32Array(2 * SECTORS * (n - 1) * 6);
  let at = 0;
  for (let s = 0; s < 2 * SECTORS; s++) {
    const a = (s % SECTORS) * n;
    for (let i = 0; i < n - 1; i++) {
      index.set([a + i, a + i + 1, a + n + i, a + n + i, a + i + 1, a + n + i + 1], at);
      at += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('spacing', new BufferAttribute(spacing, 1));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}
