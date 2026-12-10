import {
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Vector3Tuple,
} from 'three';
import {
  CommandBatch,
  Core,
  DEBUG,
  EVENT_FLAMEOUT,
  EVENT_STAGED,
  FLIGHT_TANKS,
  STAGE_ALTITUDE,
  STEP_SECONDS,
  World,
  beamIsLive,
  ownNodes,
  prepareTwoStageFlight,
  terrainTriangles,
  type TwoStageFlight,
} from '@daxur-studios/ribcage';
import { createDebugView, type DebugView } from '@daxur-studios/ribcage/three';
import type { IDemoSubject } from 'triangular-engine/demo-kit';

export type RibcageFollow = 'upper' | 'lower';

export interface RibcageFlightEvents {
  staged: number;
  flameout: [number, number];
}

export const RIBCAGE_WASM_URL = '/ribcage/beam_core.wasm';

/**
 * The ribcage two-stage flight as a demo-app scene: owns the world, steps it one fixed step at a time, draws each
 * stage's beams, the terrain and ribcage's debug view, and reports the followed stage as an `IDemoSubject`.
 * Staging fires like `runTwoStageFlight`: once the decoupler's bottom ring is `STAGE_ALTITUDE` metres up.
 */
export class RibcageFlightScene {
  readonly root = new Group();
  readonly upperMesh: LineSegments;
  readonly lowerMesh: LineSegments;
  readonly debug: DebugView;
  readonly events: RibcageFlightEvents = { staged: -1, flameout: [-1, -1] };

  readonly #world: World;
  readonly #flight: TwoStageFlight;
  readonly #upperNodes: number[];
  readonly #lowerNodes: number[];
  readonly #upperSet: Set<number>;
  readonly #decouplerBottom: number[];
  readonly #flames: [Mesh, Mesh];
  #step = 0;
  #positions: Float64Array;
  #previous = new Map<RibcageFollow, Vector3Tuple>();
  #velocity = new Map<RibcageFollow, Vector3Tuple>();

  private constructor(core: Core) {
    this.#flight = prepareTwoStageFlight();
    const craft = this.#flight.craft;
    this.#world = new World(core);
    this.#world.apply(this.#flight.setup);

    const d = craft.decouplers![0]!;
    this.#decouplerBottom = d.bottom;
    this.#lowerNodes = [...new Set([...ownNodes(craft, 'engine'), ...ownNodes(craft, 'tank0'), ...d.bottom])];
    this.#upperNodes = [...new Set([...ownNodes(craft, 'engine1'), ...ownNodes(craft, 'tank1'), ...ownNodes(craft, 'pod'), ...d.top])];
    this.#upperSet = new Set(this.#upperNodes);

    this.root.name = 'ribcage-flight';
    this.root.add(this.#terrainMesh());
    this.upperMesh = this.#beamMesh('ribcage-upper-stage', '#ffd9a0');
    this.lowerMesh = this.#beamMesh('ribcage-lower-stage', '#9fb6d0');
    this.#flames = [this.#flame(), this.#flame()];
    this.root.add(this.upperMesh, this.lowerMesh, ...this.#flames);

    this.debug = createDebugView(this.root as never, this.#world, { overlay: false });
    this.debug.setMask(DEBUG.colliders);

    this.#positions = this.#world.positions();
    this.#syncMeshes();
  }

  static async load(wasmUrl = RIBCAGE_WASM_URL): Promise<RibcageFlightScene> {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error(`ribcage wasm ${wasmUrl}: HTTP ${response.status}`);
    const core = await Core.load(await response.arrayBuffer());
    return new RibcageFlightScene(core);
  }

  get step(): number { return this.#step; }
  get timeS(): number { return this.#step * STEP_SECONDS; }

  advance(count: number): void {
    for (let i = 0; i < count; i++) this.#stepOnce();
    this.#syncMeshes();
  }

  advanceTo(step: number): void {
    this.advance(Math.max(0, step - this.#step));
  }

  /**
   * The world box the camera should keep in view: the whole stack before staging, then the followed stage.
   * Tests project its corners to check the craft is on screen and big enough.
   */
  framedBounds(follow: RibcageFollow): { min: Vector3Tuple; max: Vector3Tuple } {
    if (this.events.staged < 0) return this.#bounds([...this.#upperNodes, ...this.#lowerNodes]);
    return this.#bounds(follow === 'upper' ? this.#upperNodes : this.#lowerNodes);
  }

  subject(follow: RibcageFollow): IDemoSubject {
    const box = this.#bounds(follow === 'upper' ? this.#upperNodes : this.#lowerNodes);
    const stack = this.framedBounds(follow);
    const centre: Vector3Tuple = [(stack.min[0] + stack.max[0]) / 2, (stack.min[1] + stack.max[1]) / 2, (stack.min[2] + stack.max[2]) / 2];
    const sizeM = Math.max(2, Math.hypot(stack.max[0] - stack.min[0], stack.max[1] - stack.min[1], stack.max[2] - stack.min[2]));
    const velocityMps = this.#velocity.get(follow) ?? [0, 0, 0];
    const fuel = this.#world.tankFuel();
    const thrust = this.#thrustDirection(follow === 'upper' ? 1 : 0);
    return {
      positionM: centre,
      velocityMps,
      timeS: this.timeS,
      label: follow === 'upper' ? 'Upper stage' : 'Spent stage',
      sizeM,
      vectors: { velocity: velocityMps, thrust: thrust ?? undefined, gravity: [0, -1, 0] },
      telemetry: {
        t: `${this.timeS.toFixed(1)} s`,
        alt: `${box.min[1].toFixed(0)} m`,
        speed: `${Math.hypot(...velocityMps).toFixed(1)} m/s`,
        [`fuel ${FLIGHT_TANKS[0]!.part}`]: `${(fuel[0] ?? 0).toFixed(0)} kg`,
        [`fuel ${FLIGHT_TANKS[1]!.part}`]: `${(fuel[1] ?? 0).toFixed(0)} kg`,
        stage: this.events.staged < 0 ? 'lower burning' : this.events.flameout[1] < 0 ? 'upper burning' : 'coast',
      },
    };
  }

  dispose(): void {
    this.debug.dispose();
    this.root.removeFromParent();
    this.root.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
    this.#world.free();
  }

  #stepOnce(): void {
    if (this.events.staged < 0) {
      let y = 0;
      for (const n of this.#decouplerBottom) y += this.#positions[3 * n + 1]!;
      if (y / this.#decouplerBottom.length >= STAGE_ALTITUDE) {
        const batch = new CommandBatch();
        this.#flight.staging.stage(batch, this.#positions);
        this.#world.apply(batch);
        this.events.staged = this.#step;
      }
    }
    this.#world.step();
    for (const e of this.#world.events()) {
      if (e.kind === EVENT_FLAMEOUT) {
        if (e.index === this.#flight.engines[0]) this.events.flameout[0] = this.#step;
        if (e.index === this.#flight.engines[1]) this.events.flameout[1] = this.#step;
      }
      if (e.kind === EVENT_STAGED && this.events.staged < 0) this.events.staged = this.#step;
    }
    this.#positions = this.#world.positions();
    this.#step++;
    for (const follow of ['upper', 'lower'] as const) {
      const box = this.framedBounds(follow);
      const c: Vector3Tuple = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
      const before = this.#previous.get(follow);
      if (before) this.#velocity.set(follow, [(c[0] - before[0]) / STEP_SECONDS, (c[1] - before[1]) / STEP_SECONDS, (c[2] - before[2]) / STEP_SECONDS]);
      this.#previous.set(follow, c);
    }
  }

  #bounds(nodes: readonly number[]): { min: Vector3Tuple; max: Vector3Tuple } {
    const min: Vector3Tuple = [Infinity, Infinity, Infinity];
    const max: Vector3Tuple = [-Infinity, -Infinity, -Infinity];
    const p = this.#positions;
    for (const n of nodes) {
      for (let k = 0; k < 3; k++) {
        const v = p[3 * n + k]!;
        if (v < min[k]!) min[k] = v;
        if (v > max[k]!) max[k] = v;
      }
    }
    return { min, max };
  }

  #thrustDirection(which: 0 | 1): Vector3Tuple | null {
    if (!this.#burning(which)) return null;
    const t = this.#flight.craft.thrusters[this.#flight.engines[which]]!;
    const p = this.#positions;
    const dir: Vector3Tuple = [p[3 * t.head]! - p[3 * t.tail]!, p[3 * t.head + 1]! - p[3 * t.tail + 1]!, p[3 * t.head + 2]! - p[3 * t.tail + 2]!];
    const l = Math.hypot(...dir) || 1;
    return [dir[0] / l, dir[1] / l, dir[2] / l];
  }

  #burning(which: 0 | 1): boolean {
    if (this.events.flameout[which] >= 0) return false;
    return which === 0 ? this.events.staged < 0 : this.events.staged >= 0;
  }

  #syncMeshes(): void {
    const snap = this.#world.snapshot();
    for (const mesh of [this.upperMesh, this.lowerMesh]) {
      const attr = mesh.geometry.getAttribute('position') as BufferAttribute;
      (attr.array as Float32Array).set(snap.positions.subarray(0, attr.array.length));
      attr.needsUpdate = true;
    }
    const upper: number[] = [];
    const lower: number[] = [];
    const { ends, flags } = snap.beams;
    for (let b = 0; b < flags.length; b++) {
      if (!beamIsLive(flags[b]!)) continue;
      const a = ends[2 * b]!;
      const c = ends[2 * b + 1]!;
      (this.#upperSet.has(a) && this.#upperSet.has(c) ? upper : lower).push(a, c);
    }
    this.upperMesh.geometry.setIndex(upper);
    this.lowerMesh.geometry.setIndex(lower);
    for (const mesh of [this.upperMesh, this.lowerMesh]) {
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
    for (const which of [0, 1] as const) this.#placeFlame(which);
    this.debug.update();
  }

  #placeFlame(which: 0 | 1): void {
    const flame = this.#flames[which];
    const dir = this.#thrustDirection(which);
    flame.visible = dir !== null;
    if (!dir) return;
    const t = this.#flight.craft.thrusters[this.#flight.engines[which]]!;
    const p = this.#positions;
    const tail = new Vector3(p[3 * t.tail]!, p[3 * t.tail + 1]!, p[3 * t.tail + 2]!);
    const back = new Vector3(...dir).negate();
    const length = which === 0 ? 7 : 4;
    const width = which === 0 ? 1 : 0.7;
    flame.scale.set(width, length, width);
    flame.position.copy(tail).addScaledVector(back, length / 2);
    // Cone apex points +Y; point it along the exhaust direction.
    flame.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), back.clone().negate()));
  }

  #beamMesh(name: string, color: string): LineSegments {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.#positions?.length ?? this.#world.positions().length), 3).setUsage(DynamicDrawUsage));
    const mesh = new LineSegments(geometry, new LineBasicMaterial({ color }));
    mesh.name = name;
    mesh.frustumCulled = false;
    return mesh;
  }

  #flame(): Mesh {
    const flame = new Mesh(
      new ConeGeometry(1, 1, 16, 1, true),
      new MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false }),
    );
    flame.name = 'ribcage-exhaust';
    flame.visible = false;
    return flame;
  }

  #terrainMesh(): Mesh {
    const { positions, indices } = terrainTriangles(this.#flight.field);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: '#4f5d3a', roughness: 1, side: DoubleSide }));
    mesh.name = 'ribcage-terrain';
    return mesh;
  }
}
