import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DepthTexture,
  DoubleSide,
  FloatType,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  NormalBlending,
  RGBAFormat,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type ColorRepresentation,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { NodeMaterial, NodeUpdateType } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SEA_STATES, Swell, WAVE_COUNT, type SeaState } from './swell';
import { foamTexture, rippleTexture } from './water-textures';
import { WaterFlow, type WaterFlowOptions, type WaterSample } from './water-flow';
import { WaterSpray } from './water-spray';
import { DRY_KINDS, insideUnit, MAX_DRY, toUnit, type DryVolume } from './water-dry';
import { breakerAt, SHORE_COUNT, SHORE_FOAM_LIFE, SHORE_PERIOD, SHORE_TROUGH, ShoreWork, WaterShore, type WaterShoreOptions } from './water-shore';
import { WAKE_CELL, WAKE_CELLS, WaterWake } from './water-wake';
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
  ivec2,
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
/** Colour left in ground that the waves have wetted. */
const DAMP = 0.62;
/** Metres over which breakers fade out before a square of flowing water. */
const SURF_GAP = 14;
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

  /** Most drops per second thrown up by breakers, and as many by rough flowing water. 0 turns them off. Splashes are separate. */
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
  private readonly wake = new WaterWake();
  private readonly pushes: { point: Vec3; velocity: Vec3; radius: number; seconds: number; draft: number }[] = [];
  private coast?: WaterShore;
  private readonly dry: DryVolume[] = [];
  /** Stands in until there is a shore. */
  private readonly noShore = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
  private readonly shoreMap: Node;
  private readonly wakeMap: Node;
  private sprayedAt?: number;
  private updatedAt?: number;
  private sprayDue = 0;
  private surfDue = 0;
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
    shore: uniform(0),
    shoreFrame: uniform(new Matrix4()),
    /** Cells along X and Z, metres to a cell, and how far below and above the frame still counts. */
    shoreSize: uniform(new Vector4(3, 3, 1, 1)),
    /** Turns a slope from the shore's grid to the viewer's axes. */
    shoreTurn: uniform(new Vector4(1, 0, 0, 1)),
    /** Breakers since the start, wrapped. */
    shoreTurns: uniform(0),
    /** 1 near the water, 0 from too high up to see single waves. */
    fade: uniform(1),
    wake: uniform(0),
    /** From the viewer to the first cell of the wake, in cells. */
    wakeFrom: uniform(new Vector2()),
    dry: uniform(0, 'int'),
    /** 1 while the viewer is in a dry space. */
    indoors: uniform(0),
    dryFrame: uniformArray(Array.from({ length: MAX_DRY }, () => new Matrix4())),
    dryKind: uniformArray(Array.from({ length: MAX_DRY }, () => new Vector4())),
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
    this.noShore.minFilter = this.noShore.magFilter = NearestFilter;
    this.noShore.needsUpdate = true;
    this.shoreMap = texture(this.noShore);
    this.wakeMap = texture(this.wake.map);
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
   * Height of the drawn water above sea level at a point of the body frame, in metres, at {@link time}. Breakers and
   * flowing water are included. Where the ground is dry the answer lies below it. Wakes are left out: see
   * {@link wakeAt}.
   */
  heightAt(point: Vec3): number {
    const flow = this.flowAt(point);
    if (!flow) return this.seaAt(point);
    return flow.share > 0 ? flow.height + flow.share * this.seaAt(point) : flow.height;
  }

  /** Height, depth and current at a point of the body frame: what a floating thing needs from sea and river alike. */
  sample(point: Vec3): WaterSample {
    const flow = this.flowAt(point);
    const height = this.heightAt(point);
    if (flow) return { height, depth: flow.depth, velocity: flow.velocity };
    const ground = this.coast?.read(point);
    return { height, depth: ground ? Math.max(0, height - ground.bed) : Infinity, velocity: [0, 0, 0] };
  }

  /**
   * Height that wakes and ripples add at a point of the body frame. They are for show: they exist only near the viewer
   * and depend on the frame rate, so add them to {@link heightAt} only where that does no harm.
   */
  wakeAt(point: Vec3): number {
    const { x, z } = this.onChart(point);
    return this.wake.heightAt(this.chart.u + x, this.chart.v + z);
  }

  /**
   * Tell the water about the ground near a coast, so that waves turn towards the beach, break and run up the sand.
   * There is one shore at a time. Pass `undefined` to remove it. The rest of the sea stays as it was.
   *
   * Given options, it works everything out in the call, which can take longer than a frame. For a square that follows
   * the viewer, pass a shore from {@link prepareShore} instead.
   */
  setShore(shore: WaterShoreOptions | WaterShore | undefined): WaterShore | undefined {
    const next = !shore || shore instanceof WaterShore ? shore : new WaterShore(this.swell, shore);
    if (next !== this.coast) this.coast?.dispose();
    this.coast = next;
    this.shoreMap.value = next?.map ?? this.noShore;
    return next;
  }

  /**
   * Start working out a shore without using it yet. Call `run(2)` on the result once per frame, and pass what it
   * returns to {@link setShore}. Until then the previous shore stays.
   */
  prepareShore(options: WaterShoreOptions): ShoreWork {
    return new ShoreWork(this.swell, options);
  }

  /** Keep the water out of a space, such as the inside of a hull or a tunnel. Returns a function that lets it back in. */
  addDry(volume: DryVolume): () => void {
    if (this.dry.length >= MAX_DRY) throw new RangeError(`Expected at most ${MAX_DRY} dry spaces on one body of water`);
    if (!volume.size.every((side) => side > 0)) throw new RangeError('Expected a dry space of a positive size');
    this.dry.push(volume);
    return () => {
      const at = this.dry.indexOf(volume);
      if (at >= 0) this.dry.splice(at, 1);
    };
  }

  /** True inside a space from {@link addDry}, for a point of the body frame. */
  isDry(point: Vec3): boolean {
    if (this.dry.length === 0) return false;
    this.placeBody();
    return this.dry.some((volume) =>
      insideUnit(volume.kind, this.ray.set(point[0], point[1], point[2]).applyMatrix4(this.bodyWorld).applyMatrix4(toUnit(volume, this.inverse))),
    );
  }

  /**
   * Something moves through the water: it pushes up a bow wave, leaves a trough, a widening wake and a trail of foam.
   * Call it on every step of your simulation for each thing that floats or wades. Use two or three along a long hull.
   *
   * @param velocity Relative to the water, in metres per second in the body frame.
   * @param radius About half the width of the thing, in metres.
   * @param seconds Length of that step.
   * @param draft How deep it sits. Default half the radius.
   */
  disturb(point: Vec3, velocity: Vec3, radius: number, seconds: number, draft = radius / 2): void {
    this.pushes.push({ point, velocity, radius, seconds, draft });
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
    this.disturb(point, [-up[0] * speed, -up[1] * speed, -up[2] * speed], radius, 0.03);
    for (const { flow } of this.streams) flow.addFoam(point, radius * 2.2 + 0.12 * speed, Math.min(1, speed / 6));
  }

  /** Prepare for one view. Call after the camera has settled and before rendering. */
  update(camera: Camera): void {
    const u = this.u;
    camera.updateMatrixWorld();
    this.placeBody();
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
    u.fade.value = fade;
    this.placeShore(point);
    this.placeDry(point);
    this.updateWake();
    // From higher up the same grid stretches: coarser triangles over a wider sea.
    u.gridScale.value = Math.max(1, Math.abs(h) / 12);
    this.near.visible = fade > 0 && this.outer > 4 && past < this.outer * u.gridScale.value && !(past > 0 && h < 0);
    u.reach.value = this.near.visible ? Math.min(this.outer, REACH * u.gridScale.value) : 0;
    // Under the viewer: the open sea, or the flowing water it stands in or above.
    const flow = this.flowAt(point);
    const waves = flow && flow.share > 0 ? flow.share * this.seaAt(point) * fade : 0;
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
    this.coast?.dispose();
    this.wake.dispose();
    this.noShore.dispose();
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

  private placeBody(): void {
    if (this.body) {
      this.body.updateWorldMatrix(true, false);
      this.bodyWorld.copy(this.body.matrixWorld);
    } else this.bodyWorld.identity();
  }

  /** The sea with its breakers, without flowing water. */
  private seaAt(point: Vec3): number {
    const open = this.swell.heightAt(point, this.time, this.waveHeightM);
    const ground = this.coast?.read(point);
    if (!ground) return open;
    for (const { flow } of this.streams) ground.weight *= smooth(0, SURF_GAP, flow.distance(point));
    const breaker = breakerAt(ground, this.time, this.waveHeightM);
    return open * breaker.open + breaker.level;
  }

  /** Metres over the surface from the viewer, along the tangent axes. */
  private onChart(point: Vec3): { x: number; z: number } {
    const { x, up, z, altitude } = this.chart;
    const away: Vec3 = [point[0] - this.eye.x, point[1] - this.eye.y, point[2] - this.eye.z];
    if (this.shape.kind !== 'cylinder') return { x: dot(away, x), z: dot(away, z) };
    const r = this.shape.radiusM;
    return { x: Math.atan2(dot(away, x), r - altitude - dot(away, up)) * r, z: dot(away, z) };
  }

  private placeShore(point: Vec3): void {
    const { u, coast, chart } = this;
    u.shore.value = 0;
    if (!coast) return;
    const { x, up, z } = chart;
    const e = coast.frame.elements;
    const size = Math.max(coast.halfX, coast.halfZ);
    if (Math.hypot(e[12] - point[0], e[13] - point[1], e[14] - point[2]) > 3 * size + 30_000) return;
    u.shore.value = 1;
    const surface = u.place.value;
    const fromTangent = new Matrix4().set(x[0], up[0], z[0], surface.x, x[1], up[1], z[1], surface.y, x[2], up[2], z[2], surface.z, 0, 0, 0, 1);
    u.shoreFrame.value.copy(coast.frame).invert().multiply(fromTangent);
    const reach = this.shape.kind === 'plane' ? 1e6 : 0.5 * this.shape.radiusM;
    u.shoreSize.value.set(coast.cellsX, coast.cellsZ, coast.cellM, reach);
    const t = u.shoreFrame.value.elements;
    if (this.shape.kind === 'cylinder') u.shoreTurn.value.set(1, 0, 0, Math.sign(e[10]));
    else u.shoreTurn.value.set(t[0], t[2], t[8], t[10]);
    u.shoreTurns.value = (this.time / SHORE_PERIOD) % SHORE_COUNT;
  }

  private placeDry(point: Vec3): void {
    const { u, dry, chart } = this;
    u.dry.value = dry.length;
    const { x, up, z } = chart;
    const toWorld = new Matrix4()
      .set(x[0], up[0], z[0], point[0], x[1], up[1], z[1], point[1], x[2], up[2], z[2], point[2], 0, 0, 0, 1)
      .premultiply(this.bodyWorld);
    dry.forEach((volume, i) => {
      toUnit(volume, u.dryFrame.array[i] as Matrix4).multiply(toWorld);
      (u.dryKind.array[i] as Vector4).x = DRY_KINDS[volume.kind];
    });
    // A little larger than the space, so that the shader decides at the walls.
    u.indoors.value = dry.some(({ kind, size }, i) => {
      const eye = this.ray.setFromMatrixPosition(u.dryFrame.array[i] as Matrix4);
      return insideUnit(kind, eye.multiplyScalar(1 / (1 + 0.1 / Math.min(...size))));
    })
      ? 1
      : 0;
  }

  private updateWake(): void {
    const { wake, chart, u } = this;
    const passed = Math.min(0.1, Math.max(0, this.time - (this.updatedAt ?? this.time)));
    this.updatedAt = this.time;
    // A little ahead of the viewer, where there is more of it to see.
    const ahead = this.ahead.set(0, 0, -1).transformDirection(this.inverse.copy(this.basis).invert());
    wake.follow(chart.u + 26 * ahead.x, chart.v + 26 * ahead.z);
    for (const { point, velocity, radius, seconds, draft } of this.pushes) {
      const { x, z } = this.onChart(point);
      const { up } = this.shape.kind === 'cylinder' ? waterFrame(this.shape, point) : chart;
      const around: Vec3 = this.shape.kind === 'cylinder' ? [up[1], -up[0], 0] : chart.x;
      const vy = dot(velocity, up);
      wake.push({ x: chart.u + x, z: chart.v + z, vx: dot(velocity, around), vz: dot(velocity, chart.z), vy, radius, draft, seconds });
    }
    this.pushes.length = 0;
    wake.step(passed);
    u.wake.value = wake.awake ? 1 : 0;
    u.wakeFrom.value.set(chart.u / WAKE_CELL - wake.originX, chart.v / WAKE_CELL - wake.originZ);
  }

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
      (u.flowSize.array[shown] as Vector4).set(halfX - 0.35 * cellM, halfZ - 0.35 * cellM, reach, 0.35 * cellM);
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
    this.throwSurf(point, passed);
    const alive = spray.alive(time);
    this.drops.visible = alive;
    if (!alive) return;
    const view = this.inverse.copy(camera.matrixWorldInverse).multiply(this.bodyWorld);
    this.u.sprayView.value.setFromMatrix4(view);
    const [x, y, z] = spray.anchor;
    this.u.sprayFrom.value.set(x - point[0], y - point[1], z - point[2]).applyMatrix3(this.u.sprayView.value);
    this.u.sprayTime.value = time - spray.epoch;
  }

  /** Drops from crests that are breaking near the viewer. */
  private throwSurf(point: Vec3, passed: number): void {
    const { coast, waveHeightM: wave, time, random } = this;
    if (!coast || passed === 0 || this.sprayRate <= 0 || wave < 0.4) return;
    const here = coast.locate(point);
    if (!here || this.u.h.value > 90) return;
    this.surfDue = Math.min(40, this.surfDue + this.sprayRate * passed);
    for (let n = 0; n < 90 && this.surfDue >= 1; n++) {
      const x = here.x + (random() - 0.5) * 110;
      const z = here.z + (random() - 0.5) * 110;
      const at = coast.at(x, z);
      if (!at || at.bed > 0) continue;
      const { level, broken, phase, front } = breakerAt(at, time, wave);
      if (broken < 0.5 || phase < 0.6 * front || phase > 1.25 * front || level < 0.15 || level < at.bed + 0.15) continue;
      const [dx, dz] = coast.towards(x, z);
      const e = coast.frame.elements;
      const from = coast.toBody(x, z, level);
      const { up } = waterFrame(this.shape, from);
      for (let k = 0; k < 5 && this.surfDue >= 1; k++, this.surfDue--) {
        const mist = random() < 0.35 ? 1 : 0;
        const lift = (0.6 + 1.5 * random()) * Math.sqrt(9.81 * Math.min(2.5, level)) * 0.55;
        const go = 1 + 2.2 * random();
        const [vx, vz] = [dx * go + (random() - 0.5) * 1.4, dz * go + (random() - 0.5) * 1.4];
        this.spray.add(
          {
            from: [0, 1, 2].map((a) => from[a] + (random() - 0.5) * 1.2 * (1 - Math.abs(up[a]))) as unknown as Vec3,
            velocity: [0, 1, 2].map((a) => e[a] * vx + e[8 + a] * vz + up[a] * lift) as unknown as Vec3,
            up,
            life: mist ? 0.8 + random() : Math.max(0.25, (2 * lift) / 9.81),
            size: mist ? 0.25 + 0.35 * Math.min(2, level) * random() : 0.014 + 0.035 * random() * random(),
            mist,
          },
          time,
        );
      }
    }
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
        side.assign(h.add(at.y).sub(this.surface(at.xz, float(0.05), at.mul(vec3(1, 0, 1))).height).mul(2));
      });
      If(u.local.greaterThan(0.5), () => {
        const at = v.mul(lens);
        side.assign(h.add(at.y).sub(u.level.y).sub(u.level.xz.dot(at.xz)).sub(this.wakeOver(at).x).mul(2));
      });
      const ended = this.shape.kind === 'cylinder' && this.shape.lengthM !== undefined;
      const between = (along: Node): Node => u.place.z.add(v.z.mul(along)).abs().lessThan(u.half);
      const wet: Node = (ended ? side.lessThan(0).and(between(lens)) : side.lessThan(0)).toVar();
      // From inside a dry space, the water starts where the view leaves it, if that is below the surface.
      const start: Node = this.dryUntil(v).toVar();
      If(start.greaterThan(0), () => {
        const out = v.mul(start).add(vec3(0, h, 0)).toVar();
        const rise = this.altitude(out).toVar();
        const level = float(0).toVar();
        If(rise.abs().lessThan(u.waveHeight.mul(1.5).add(0.5)), () => {
          level.assign(this.surface(out.xz, start.mul(0.02).add(0.05), out.mul(vec3(1, 0, 1))).height);
        });
        wet.assign(rise.lessThan(level));
        side.assign(1e3);
      });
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
      const object: Node = this.sceneDistance(screenUV).toVar();
      If(start.greaterThan(0).and(object.lessThan(start)), () => {
        Discard();
      });
      // Ground in front of the sea: dry, or darkened where a wave has just been.
      const damp: Node = float(0).toVar();
      If(wet.not().and(object.lessThan(t).or(t.greaterThanEqual(FAR))), () => {
        damp.assign(this.dampness(v, object));
        If(damp.lessThan(0.004), () => {
          Discard();
        });
      });
      const p: Node = v.mul(t.min(4e8)).add(vec3(0, h, 0)).toVar();
      If(wet.not().and(damp.equal(0)).and(this.flowed(p).or(this.insideDry(v.mul(t)))), () => {
        Discard();
      });
      const up: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const colour: Node = vec3(0).toVar();
      If(wet, () => {
        colour.assign(this.below(v, t, up, vec2(0), p, object, start));
      }).ElseIf(damp.greaterThan(0), () => {
        // A film of water on the ground: darker, and shiny at a low angle.
        const ground = reuse(this.sceneColour, screenUV).rgb.mul(mix(1, DAMP, damp));
        const shine = v.dot(vec3(0, 1, 0)).negate().clamp(0, 1).oneMinus().pow(5).mul(0.6).add(0.02).mul(damp);
        colour.assign(mix(ground, this.sky(v.reflect(vec3(0, 1, 0)), vec3(0, 1, 0)), shine));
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
    const coast = this.coastAt(rest, 'near');
    const wave: Node = Fn(() => {
      const w = this.surface(at, spacing, rest, coast);
      const edge = smoothstep(u.reach.mul(0.6), u.reach.mul(0.97), distance).oneMinus();
      return vec4(w.height, w.slope, w.breaking).mul(edge);
    })().toVar('waterWave');
    const offset: Node = rest.add(up.mul(wave.x)).sub(vec3(0, u.h, 0));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(u.toView.mul(offset), 1));
    const vOffset: Node = varying(offset, 'vWaterOffset');
    const vWave: Node = varying(wave, 'vWaterWave');
    const vRest: Node = varying(vec4(at, coast.spot.xy), 'vWaterRest');
    const vGround: Node = varying(coast.ground, 'vWaterGround');
    const vLean: Node = varying(vec4(coast.lean, coast.spot.z, spacing), 'vWaterLean');

    material.fragmentNode = Fn(() => {
      const t: Node = vOffset.length().toVar();
      t.lessThan(u.lens).discard();
      const v: Node = vOffset.div(t).toVar();
      const p: Node = vOffset.add(vec3(0, u.h, 0)).toVar();
      if (this.shape.kind === 'cylinder' && this.shape.lengthM !== undefined) {
        p.z.add(u.place.z).abs().greaterThan(u.half).discard();
      }
      this.flowed(p).discard();
      this.insideDry(vOffset).discard();
      const start: Node = this.dryUntil(v).toVar();
      const localUp: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const object: Node = this.sceneDistance(screenUV).toVar();
      const surf = this.surf(vGround, vLean, vRest.zw);
      const slope: Node = vWave.yz.add(surf.slope).toVar();
      const colour: Node = vec3(0).toVar();
      // Triangles wind to face the seabed.
      If(u.submerged.greaterThan(0.5).or(u.straddling.greaterThan(0.5).and(frontFacing)), () => {
        colour.assign(this.below(v, t, localUp, slope, p, object, start));
      }).Else(() => {
        const crest = vWave.x.div(u.waveHeight.add(0.05));
        const foam = this.foam(vRest.xy.sub(surf.slide), vWave.w.max(surf.foam));
        const damp = mix(1, DAMP, vLean.z);
        colour.assign(this.above(v, t, localUp, slope, p, foam, crest, object, { damp }));
        // The wash thins out over the sand instead of ending in a line.
        If(vLean.z.greaterThan(0), () => {
          const film = smoothstep(0, 0.09, object.sub(t)).max(vLean.z.oneMinus());
          colour.assign(mix(reuse(this.sceneColour, screenUV).rgb.mul(damp), colour, film));
        });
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
    const wake: Node = Fn(() => this.wakeOver(flat.add(vec3(0, u.h, 0))))().toVar('flowWake');
    const height: Node = mix(past.x, state.x, stream.blend).add(wave.x).add(wake.x);
    const offset: Node = flat.add(stream.toLocal.mul(up).mul(height));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(u.toView.mul(offset), 1));
    const vOffset: Node = varying(offset, 'vFlowOffset');
    const vSlope: Node = varying(vec4(motion.xy.add(wave.yz), wave.x, wave.w), 'vFlowSlope');
    const vState: Node = varying(vec4(state.yzw, past.y), 'vFlowState');
    const vMotion: Node = varying(vec4(chart, motion.zw), 'vFlowMotion');
    const vWake: Node = varying(wake.yzw, 'vFlowWake');
    const turned = (slope: Node): Node => vec2(slope.dot(stream.turn.xy), slope.dot(stream.turn.zw));

    material.fragmentNode = Fn(() => {
      vState.w.lessThan(0.5).discard();
      this.insideDry(vOffset).discard();
      const t: Node = vOffset.length().toVar();
      t.lessThan(u.lens).discard();
      const v: Node = vOffset.div(t).toVar();
      const p: Node = vOffset.add(vec3(0, u.h, 0)).toVar();
      if (cylinder) p.z.add(u.place.z).abs().greaterThan(u.half).discard();
      const localUp: Node = vec3(k.mul(p.x), k.mul(p.y).add(1), k.mul(p.z).mul(axial)).normalize().toVar();
      const object: Node = this.sceneDistance(screenUV).toVar();
      const start: Node = this.dryUntil(v).toVar();
      const slope: Node = turned(vSlope.xy).add(vWake.xy).toVar();
      const colour: Node = vec3(0).toVar();
      const share: Node = vState.x.clamp(0, 1).toVar();
      const speed: Node = vMotion.zw.length().toVar();
      If(u.submerged.greaterThan(0.5).or(u.straddling.greaterThan(0.5).and(frontFacing)), () => {
        colour.assign(this.below(v, t, localUp, slope, p, object, start));
      }).Else(() => {
        const at = cylinder ? vec2(this.around(p.x, p.y), p.z) : p.xz;
        const caps = this.foam(at, vSlope.w.max(vWake.z));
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

  /**
   * Everything that moves the open sea at a place: its waves, breakers near a coast, and wakes. `slope` leaves out the
   * breakers, whose steep fronts need it for each pixel.
   */
  private surface(at: Node, spacing: Node, rest: Node, coast = this.coastNow(rest)): { height: Node; slope: Node; breaking: Node } {
    const { height, slope, breaking } = this.waves(at, spacing, rest);
    const u = this.u;
    If(coast.spot.z.greaterThan(0), () => {
      const b = this.breaker(coast.ground, coast.spot, spacing);
      height.assign(height.mul(b.open).add(b.level.mul(u.fade)));
      slope.mulAssign(b.open);
      breaking.mulAssign(b.open);
    });
    const wake = this.wakeOver(rest).toVar();
    height.addAssign(wake.x);
    slope.addAssign(wake.yz);
    breaking.assign(breaking.max(wake.w));
    return { height, slope, breaking };
  }

  /** Height, slope and foam of the wakes over a point in the tangent frame. */
  private wakeOver(p: Node): Node {
    const u = this.u;
    return Fn(() => {
      const out = vec4(0).toVar();
      If(u.wake.greaterThan(0.5), () => {
        const x = this.shape.kind === 'cylinder' ? this.around(p.x, p.y) : p.x;
        const cell = vec2(x, p.z).div(WAKE_CELL).add(u.wakeFrom).toVar();
        const edge = cell.x.min(cell.y).min(float(WAKE_CELLS - 1).sub(cell.x.max(cell.y))).toVar();
        If(edge.greaterThan(1), () => {
          const [a, b, c, d, f] = this.four(this.wakeMap, cell);
          out.assign(mix(mix(a, b, f.x), mix(c, d, f.x), f.y).mul(smoothstep(1, 14, edge)));
        });
      });
      return out;
    })();
  }

  /** The four cells around a place, and where it lies between them. */
  private four(map: Node, cell: Node): [Node, Node, Node, Node, Node] {
    const low = floor(cell).toVar();
    const at = ivec2(low).toVar();
    const read = (i: number, j: number) => map.load(at.add(ivec2(i, j))).toVar();
    return [read(0, 0), read(1, 0), read(0, 1), read(1, 1), cell.sub(low).toVar()];
  }

  /** Where a point of the tangent frame lies on the shore's grid: metres from the middle, and its weight. */
  private shoreSpot(p: Node): Node {
    const u = this.u;
    const q = u.shoreFrame.mul(vec4(p, 1)).xyz.toVar();
    const spot = vec2(this.shape.kind === 'cylinder' ? this.around(q.x, q.y) : q.x, q.z).toVar();
    const size = u.shoreSize;
    const cell = spot.div(size.z).add(size.xy.sub(1).mul(0.5)).toVar();
    const edge = cell.x.min(cell.y).min(size.x.sub(1).sub(cell.x)).min(size.y.sub(1).sub(cell.y)).div(size.x.min(size.y).mul(0.1));
    const near = u.shore.greaterThan(0.5).and(q.y.abs().lessThan(size.w));
    const weight = select(near, smoothstep(0, 1, edge), 0).toVar();
    If(weight.greaterThan(0), () => {
      // Flowing water has a shoreline of its own.
      Loop({ start: 0, end: u.flows, type: 'int' }, ({ i }: { i: Node }) => {
        const o = u.flowFrame.element(i).mul(vec4(p, 1)).xyz.toVar();
        const flow = u.flowSize.element(i);
        const away = vec2(this.shape.kind === 'cylinder' ? this.around(o.x, o.y) : o.x, o.z).abs().sub(flow.xy.add(flow.w));
        weight.mulAssign(select(o.y.abs().lessThan(flow.z), smoothstep(0, SURF_GAP, away.x.max(away.y)), 1));
      });
    });
    return vec3(spot, weight);
  }

  /** Bed, delay, exposure and climb (see `WaterShore`), then how the delay grows along the viewer's axes. */
  private shoreGround(spot: Node): { ground: Node; lean: Node } {
    const { shoreSize: size, shoreTurn } = this.u;
    const [a, b, c, d, f] = this.four(this.shoreMap, spot.xy.div(size.z).add(size.xy.sub(1).mul(0.5)).clamp(vec2(0), size.xy.sub(1.001)));
    const x = mix(b.y.sub(a.y), d.y.sub(c.y), f.y);
    const z = mix(c.y.sub(a.y), d.y.sub(b.y), f.x);
    const along = vec2(x, z).div(size.z).toVar();
    return {
      ground: mix(mix(a, b, f.x), mix(c, d, f.x), f.y),
      lean: vec2(along.dot(shoreTurn.xy), along.dot(shoreTurn.zw)),
    };
  }

  /** The shore under a vertex, shared by its position and what it passes on to the pixels. */
  private coastAt(p: Node, name: string): { spot: Node; ground: Node; lean: Node } {
    const spot = Fn(() => this.shoreSpot(p))().toVar(`${name}Spot`);
    const read = (part: 'ground' | 'lean') =>
      Fn(() => {
        const out = vec4(0).toVar();
        If(spot.z.greaterThan(0), () => {
          const found = this.shoreGround(spot);
          out.assign(part === 'ground' ? found.ground : vec4(found.lean, 0, 0));
        });
        return out;
      })().toVar(`${name}${part}`);
    return { spot, ground: read('ground'), lean: read('lean').xy };
  }

  /** The shore at a place, worked out inside a shader function. */
  private coastNow(p: Node): { spot: Node; ground: Node; lean: Node } {
    const spot = this.shoreSpot(p).toVar();
    const ground = vec4(0).toVar();
    const lean = vec2(0).toVar();
    If(spot.z.greaterThan(0), () => {
      const found = this.shoreGround(spot);
      ground.assign(found.ground);
      lean.assign(found.lean);
    });
    return { spot, ground, lean };
  }

  /** The formula of `breakerAt`, with what the pixels need besides. Fronts too thin for the local spacing widen. */
  private breaker(ground: Node, spot: Node, spacing: Node) {
    const wave = this.u.waveHeight;
    const depth = ground.x.negate().max(0).toVar();
    const height = wave.mul(0.85).mul(ground.z).toVar();
    const wash = ground.w.mul(height).toVar();
    const shallow = smoothstep(wave.mul(0.8), wave.mul(4).add(0.1), depth).oneMinus().toVar();
    const grown = height.mul(shallow.mul(0.3).add(1)).toVar();
    const take = smoothstep(wave.mul(2.2).add(0.5), wave.mul(5).add(2), depth).oneMinus().mul(spot.z).toVar();
    const beach = smoothstep(0, height.mul(0.24).add(0.05), depth).oneMinus().toVar();
    const steepness = ground.w.div(1.9);
    const left = sqrt(depth.add(0.2)).sub(Math.sqrt(0.2)).mul(2 / Math.sqrt(9.81)).div(steepness.mul(steepness));
    const turns = this.u.shoreTurns.sub(ground.y.add(left.mul(beach)).div(SHORE_PERIOD)).toVar();
    const n = floor(turns).toVar();
    const phase = turns.sub(n).toVar();
    const sizeOf = (count: Node) => {
      const k = count.sub(floor(count.div(SHORE_COUNT)).mul(SHORE_COUNT)).toVar();
      const ripple = spot.x.mul(0.041).add(k.mul(1.9)).sin().mul(spot.y.mul(0.037).sub(k.mul(2.7)).cos());
      return k.mul(2.4).sin().mul(0.16).add(ripple.mul(0.2)).add(0.82);
    };
    const size = sizeOf(n).toVar();
    const before = sizeOf(n.sub(1)).toVar();
    const broken = smoothstep(0.85, 1.3, grown.div(depth.mul(0.72).add(wash.mul(0.3)).add(0.02))).toVar();
    const pace = depth.max(0.4).mul(9.81).sqrt().mul(SHORE_PERIOD);
    const front = mix(mix(0.42, 0.085, broken), 0.24, beach).max(spacing.mul(2.2).div(pace)).min(0.5).toVar();
    const rising = phase.lessThan(front);
    const x = select(rising, phase.div(front), phase.oneMinus().div(front.oneMinus())).toVar();
    const s = x.mul(Math.PI).cos().mul(-0.5).add(0.5).toVar();
    const sharp = shallow.add(1).toVar();
    const crest = s.max(1e-5).pow(sharp).toVar();
    const tall = take.mul(grown.min(depth.mul(0.72).add(wash))).toVar();
    return {
      level: tall.mul(size.mul(crest).sub(SHORE_TROUGH)),
      open: mix(1, smoothstep(0.3, 2, depth).mul(0.14), take),
      /** Change of level with phase. */
      rate: tall.mul(size).mul(sharp).mul(s.max(1e-5).pow(sharp.sub(1))).mul(x.mul(Math.PI).sin()).mul(Math.PI / 2)
        .mul(select(rising, front.reciprocal(), front.oneMinus().reciprocal().negate())),
      /** Highest the water has lately reached. */
      top: tall.mul(size.mul(select(rising, crest, 1)).max(mix(before, before.min(size), phase)).sub(SHORE_TROUGH)),
      broken: broken.mul(take), beach, front, phase, rising, x, size, before, wash,
    };
  }

  /** What breakers add to a pixel: slope, foam, and how far the water here has carried its foam. */
  private surf(ground: Node, lean: Node, spot: Node): { slope: Node; foam: Node; slide: Node } {
    const u = this.u;
    const slope = vec2(0).toVar();
    const foam = float(0).toVar();
    const slide = vec2(0).toVar();
    If(lean.z.greaterThan(0), () => {
      const b = this.breaker(ground, vec3(spot, lean.z), lean.w);
      slope.assign(lean.xy.mul(b.beach.oneMinus()).mul(b.rate).div(-SHORE_PERIOD).mul(u.fade));
      slope.divAssign(slope.length().div(1.6).add(1)); // No steeper than a tumbling front.
      // Each breaker leaves foam where it passed, which fades. The next one adds to it.
      const fresh = (since: Node) => since.mul(-SHORE_PERIOD / SHORE_FOAM_LIFE).exp();
      const since = b.phase.sub(b.front);
      const left = b.before.mul(fresh(since.add(1)));
      const now = b.size.mul(select(b.rising, smoothstep(0.3, 0.85, b.x), fresh(since.max(0))));
      // The wash pushes a line of foam ahead of it.
      const water = b.level.sub(ground.x);
      const lip = smoothstep(0.02, b.wash.mul(0.35).add(0.05), water).oneMinus().mul(b.beach).mul(select(b.phase.lessThan(b.front.add(0.12)), 0.85, 0.35));
      foam.assign(b.broken.mul(left.max(now)).max(lip.mul(lean.z)).mul(u.waveHeight.mul(1.5).add(0.15).min(1)).mul(u.fade).clamp(0, 1));
      // Foam rides in with a crest and out with the trough. On the sand it follows the wash.
      const steep = ground.w.div(1.9);
      const reach = mix(u.waveHeight.mul(0.9).tanh().mul(1.1), b.wash.div(steep.mul(steep)).mul(0.35).min(2.2), b.beach);
      const swing = b.phase.sub(0.12).mul(2 * Math.PI).add(b.beach.mul(Math.PI / 2)).sin();
      slide.assign(lean.xy.div(lean.xy.length().max(1e-4)).mul(reach.mul(swing)).mul(lean.z));
    });
    return { slope, foam, slide };
  }

  /** How wet recent waves have left the ground that a view ends on, 0 to 1. */
  private dampness(v: Node, object: Node): Node {
    const u = this.u;
    return Fn(() => {
      const out = float(0).toVar();
      If(u.shore.greaterThan(0.5).and(object.lessThan(4000)), () => {
        const p = v.mul(object).add(vec3(0, u.h, 0)).toVar();
        const height = this.altitude(p).toVar();
        // Deeper than any trough there is always water in front.
        const possible = height.lessThan(u.waveHeight.mul(1.5).add(0.3)).and(height.greaterThan(u.waveHeight.mul(-0.6).sub(0.2)));
        If(possible.and(this.insideDry(v.mul(object)).not()), () => {
          const spot = this.shoreSpot(p).toVar();
          If(spot.z.greaterThan(0), () => {
            const { ground } = this.shoreGround(spot);
            const top = this.breaker(ground.toVar(), spot, float(0)).top;
            const uneven = texture(ripples.map!, spot.xy.mul(0.06)).level(0).b.sub(0.5).mul(0.12);
            out.assign(smoothstep(-0.02, 0.1, height.sub(top).add(uneven)).oneMinus().mul(spot.z).mul(u.fade));
          });
        });
      });
      return out;
    })();
  }

  /** Metres above sea level of a point in the tangent frame, exact close to the surface. */
  private altitude(p: Node): Node {
    const { curvature, axial } = shapeCurvature(this.shape);
    const rise = p.dot(p.mul(vec3(1, 1, axial))).mul(curvature).add(p.y.mul(2));
    return rise.div(sqrt(rise.mul(curvature).add(1).max(0)).add(1));
  }

  /** True inside a dry space, for an offset from the viewer. */
  private insideDry(offset: Node): Node {
    const u = this.u;
    return Fn(() => {
      const found = float(0).toVar();
      Loop({ start: 0, end: u.dry, type: 'int' }, ({ i }: { i: Node }) => {
        const q = u.dryFrame.element(i).mul(vec4(offset, 1)).xyz.toVar();
        const kind = u.dryKind.element(i).x;
        const box = q.x.abs().max(q.y.abs()).max(q.z.abs());
        const size = select(kind.lessThan(0.5), box, select(kind.lessThan(1.5), q.length(), q.xy.length().max(q.z.abs())));
        If(size.lessThan(1), () => {
          found.assign(1);
        });
      });
      return found;
    })().greaterThan(0.5);
  }

  /** How far a view from inside a dry space runs before it leaves the last one it passes into. 0 from anywhere else. */
  private dryUntil(v: Node): Node {
    const u = this.u;
    return Fn(() => {
      const out = float(0).toVar();
      // Spaces may be in any order, so go round often enough to follow a chain of them.
      Loop({ start: 0, end: select(u.indoors.greaterThan(0.5), u.dry.mul(u.dry.min(4)), 0), type: 'int', name: 'n' }, ({ n }: { n: Node }) => {
        const i = n.mod(u.dry).toVar();
        const m = u.dryFrame.element(i).toVar();
        const o = m.mul(vec4(0, 0, 0, 1)).xyz.toVar();
        const d = m.mul(vec4(v, 0)).xyz.toVar();
        const kind = u.dryKind.element(i).x.toVar();
        const near = float(-FAR).toVar();
        const far = float(FAR).toVar();
        const slab = (from: Node, along: Node) => {
          const safe = select(along.abs().lessThan(1e-7), 1e-7, along).toVar();
          const a = from.negate().sub(1).div(safe).toVar();
          const b = from.negate().add(1).div(safe).toVar();
          near.assign(near.max(a.min(b)));
          far.assign(far.min(a.max(b)));
        };
        const round = (from: Node, along: Node) => {
          const a = along.dot(along).max(1e-12).toVar();
          const b = from.dot(along).toVar();
          const gap = b.mul(b).sub(a.mul(from.dot(from).sub(1))).toVar();
          const root = sqrt(gap.max(0)).toVar();
          near.assign(select(gap.lessThan(0), FAR, near.max(b.negate().sub(root).div(a))));
          far.assign(select(gap.lessThan(0), -FAR, far.min(b.negate().add(root).div(a))));
        };
        If(kind.lessThan(0.5), () => {
          slab(o.x, d.x);
          slab(o.y, d.y);
          slab(o.z, d.z);
        }).ElseIf(kind.lessThan(1.5), () => {
          round(o, d);
        }).Else(() => {
          round(o.xy, d.xy);
          slab(o.z, d.z);
        });
        If(near.lessThan(out.add(0.01)).and(far.greaterThan(out)).and(near.lessThan(far)), () => {
          out.assign(far);
        });
      });
      return out;
    })();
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
    return vec4(cover, amount.mul(0.75), broad.gb.sub(0.5).add(turnBack(fine.gb.sub(0.5)).mul(0.42)).mul(cover));
  }

  /** Fine ripples, fading out where they fall below a pixel. */
  private ripple(p: Node, t: Node): Node {
    const [a, b, c, , , d, e] = this.offsets;
    const at = p.xz;
    const map = ripples.map!;
    const strength = this.u.ripple.mul(mix(1, 0.35, this.u.stylized));
    // Gusts: from high up the widest layer repeats many times in one view.
    const gusts: Node = texture(map, at.mul(LAYERS[6][0]).add(e)).b.sub(0.5).mul(1.2).add(1);
    const slope: Node = texture(map, at.mul(LAYERS[0][0]).add(a)).rg.sub(0.5).mul(smoothstep(200, 1300, t).oneMinus());
    const wide: Node = turnBack(texture(map, turn(at).mul(LAYERS[5][0]).add(d)).rg.sub(0.5)).mul(0.55).mul(gusts).mul(smoothstep(1500, 7000, t).oneMinus());
    const mid: Node = turnBack(texture(map, turn(at).mul(LAYERS[1][0]).add(b)).rg.sub(0.5)).mul(0.63).mul(smoothstep(80, 700, t).oneMinus());
    const fine: Node = texture(map, at.mul(LAYERS[2][0]).add(c)).rg.sub(0.5).mul(0.35).mul(smoothstep(20, 180, t).oneMinus());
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

  private above(v: Node, t: Node, up: Node, slope: Node, p: Node, foam: Node, crest: Node, object: Node, extra: { small?: Node; river?: Node; damp?: Node } = {}): Node {
    const u = this.u;
    const cylinder = this.shape.kind === 'cylinder';
    const small: Node = (extra.small ?? this.ripple(p, t)).toVar();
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
    const deep: Node = extra.river ? mix(u.deep, u.river, extra.river.mul(0.75)) : u.deep;
    const body: Node = mix(deep, u.shallow, mix(tone, band, u.stylized)).mul(mix(sunlit, 1, u.stylized)).mul(day).mul(u.sunColor);

    // Bend the view of what lies below, unless that would pick up something in front of the water.
    const depth: Node = object.sub(t).max(0);
    const bent: Node = screenUV.add(n.sub(up).xz.mul(depth.min(3)).mul(0.05).div(t.mul(0.3).add(1))).clamp(0.001, 0.999).toVar();
    const behind: Node = this.sceneDistance(bent).toVar();
    const clear = behind.greaterThan(t);
    const seen: Node = reuse(this.sceneColour, select(clear, bent, screenUV)).rgb.mul(extra.damp ?? 1);
    const water: Node = select(clear, behind, object).sub(t).max(0);
    const thick = extra.river ? ABSORPTION.add(vec3(0.16, 0.13, 0.17).mul(extra.river)) : ABSORPTION;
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

  /** The view through water: up to the surface, or to whatever is nearer. The first `start` metres are dry. */
  private below(v: Node, t: Node, up: Node, slope: Node, p: Node, object: Node, start: Node): Node {
    const u = this.u;
    const day: Node = this.daylight(vec3(0, 1, 0)).toVar();
    const n: Node = tilt(up, slope.add(this.ripple(p, t)), this.shape.kind === 'cylinder').toVar();
    const path: Node = t.min(object).sub(start).max(0);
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

/** A slope read from a turned pattern, in the axes from before the turn. Without this, ripples lean along their crests. */
function turnBack(slope: Node): Node {
  return vec2(slope.x.mul(0.8).add(slope.y.mul(0.6)), slope.y.mul(0.8).sub(slope.x.mul(0.6)));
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
