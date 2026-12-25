import * as T from 'three';
import type { FlowFields, LodWater, WaterFlow } from '../../projects/triangular-engine/lod-water/public-api';
import { LAND_SIZE, ROCKS, SPRING, riverZ, landHeight } from '../../projects/demo-app/src/app/pages/lod-water/river-land';

/** What the test page needs from a flow simulation. `sim.ts` connects one from a local checkout. */
export interface RiverSim extends FlowFields {
  /** Advance one 60 Hz step. `at` answers for the drawn water, in land metres. */
  step(at: (x: number, z: number) => { height: number; vx: number; vz: number }): void;
  /** True when that step moved the flowing water. */
  readonly flowed: boolean;
  /** Corners of each crate, eight points of three numbers, in land metres. */
  crates(): Float64Array;
  /** Splashes in the last step: x, y, z, speed. */
  readonly splashes: readonly (readonly [number, number, number, number])[];
  drop(x: number, y: number, z: number): void;
  /** Stand something in the river: upright posts of x, z, radius and height of the top. None clears it. */
  block(posts: readonly (readonly [number, number, number, number])[]): void;
  settle(seconds: number, onTick: () => void): void;
  /** Cubic metres added, held and given to the sea. */
  balance(): { supplied: number; toSea: number; volume: number };
}
export type RiverSimFactory = (bed: Float32Array, spring: readonly number[], rate: number) => RiverSim;

const HALF = LAND_SIZE / 2;
/** Where the gate stands along the river. */
const GATE_X = 78;

/** The island, its flowing water and its crates, on any of the three worlds. */
export class River {
  readonly land: T.Mesh;
  readonly flow: WaterFlow;
  readonly sim: RiverSim;
  readonly crates: T.InstancedMesh;
  readonly rocks = new T.Group();
  private owed = 0;
  private sinceTick = 0;
  clock = 0;
  readonly gate: T.Mesh;
  private lowered = 0;
  gateDown = false;
  private before = new Float64Array(0);

  constructor(readonly water: LodWater, body: T.Object3D, frame: T.Matrix4, factory: RiverSimFactory, shoreFrame: T.Matrix4) {
    const n = LAND_SIZE;
    this.flow = water.addFlow({ cellsX: n, cellsZ: n, frame });
    const bed = new Float32Array(n * n);
    const spring: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        bed[i + j * n] = landHeight(i + 0.5, j + 0.5);
        if (Math.hypot(i + 0.5 - SPRING.x, j + 0.5 - SPRING.z) < SPRING.radius) spring.push(i + j * n);
      }
    }
    this.sim = factory(bed, spring, 14);
    this.land = this.ground();
    this.crates = new T.InstancedMesh(new T.BoxGeometry(0.9, 0.9, 0.9), crateMaterial(), 24);
    this.crates.frustumCulled = false;
    this.crates.count = 0;
    this.boulders();
    body.add(this.land, this.crates, this.rocks);
    this.sim.settle(260, () => this.flow.set(this.sim, 1 / 30));
    this.plant();
    // The rest of the island's coast, and the bed under its surf.
    const [cellsX, cellsZ] = [326, 424];
    const coast = Float32Array.from({ length: cellsX * cellsZ }, (_, c) => landHeight(-139.5 + (c % cellsX), -149.5 + Math.floor(c / cellsX)));
    water.setShore({ cellsX, cellsZ, frame: shoreFrame, bed: coast });
    this.gate = new T.Mesh(new T.BoxGeometry(1.4, 5, 21), new T.MeshStandardMaterial({ color: 0x9a8f7f, roughness: 0.9 }));
    this.rocks.add(this.gate);
    this.moveGate(1);
  }

  /** A stone gate across the river. The water it holds back is the simulation's, not a picture of it. */
  private moveGate(seconds: number): void {
    this.lowered = T.MathUtils.clamp(this.lowered + (this.gateDown ? seconds : -seconds) / 1.6, 0, 1);
    const [x, z] = [GATE_X, riverZ(GATE_X)];
    const foot = new T.Vector3(...this.at(x, z, 0));
    const up = new T.Vector3(...this.at(x, z, 1)).sub(foot).normalize();
    const along = new T.Vector3(...this.at(x + 1, z, 0)).sub(foot).normalize();
    this.gate.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(along, up, along.clone().cross(up)));
    this.gate.position.copy(foot).addScaledVector(up, 7.4 - 5.2 * this.lowered);
    this.gate.visible = this.lowered > 0;
    this.sim.block(this.lowered < 0.9 ? [] : Array.from({ length: 21 }, (_, i) => [x, z - 10 + i, 0.9, 4.6] as const));
  }

  at(x: number, z: number, h: number) {
    return this.flow.toBody(x - HALF, z - HALF, h);
  }

  advance(seconds: number): void {
    this.owed += seconds;
    while (this.owed >= 1 / 60 - 1e-9) {
      this.owed -= 1 / 60;
      this.clock += 1 / 60;
      this.water.time = this.clock;
      this.moveGate(1 / 60);
      this.sim.step((x, z) => {
        const { height, velocity } = this.water.sample(this.at(x, z, 0));
        // Back from the body to the grid. The grid's axes are the first and third columns of its frame.
        const e = this.flow.frame.elements;
        return {
          height,
          vx: velocity[0] * e[0] + velocity[1] * e[1] + velocity[2] * e[2],
          vz: velocity[0] * e[8] + velocity[1] * e[9] + velocity[2] * e[10],
        };
      });
      this.ripple();
      for (const [x, y, z, speed] of this.sim.splashes) this.water.splash(this.at(x, z, y), speed, 0.6);
      if (this.sim.flowed) {
        this.flow.set(this.sim, 1 / 30);
        this.sinceTick = 0;
      } else this.sinceTick++;
    }
    // Two steps to a tick: show the state half-way, then the whole of it.
    this.flow.blend = Math.min(1, (this.sinceTick + 1 + this.owed * 60) / 2);
    this.pose();
  }

  /** Each floating crate pushes the water it moves through. */
  private ripple(): void {
    const p = this.sim.crates();
    const e = this.flow.frame.elements;
    for (let c = 0; c < p.length / 24; c++) {
      const middle = (from: Float64Array, axis: number) => {
        let sum = 0;
        for (let k = 0; k < 8; k++) sum += from[24 * c + 3 * k + axis] / 8;
        return sum;
      };
      if (this.before.length < 24 * (c + 1)) continue;
      const [x, y, z] = [0, 1, 2].map((a) => middle(p, a));
      const { height, velocity, depth } = this.water.sample(this.at(x, z, 0));
      if (depth < 0.1 || Math.abs(y - height) > 0.6) continue;
      const [vx, vz] = [(x - middle(this.before, 0)) * 60, (z - middle(this.before, 2)) * 60];
      const drift = [0, 1, 2].map((a) => e[a] * vx + e[8 + a] * vz - velocity[a]) as [number, number, number];
      this.water.disturb(this.at(x, z, height), drift, 0.55, 1 / 60, 0.3);
    }
    this.before = Float64Array.from(p);
  }

  private pose(): void {
    const p = this.sim.crates();
    const count = p.length / 24;
    const point = (i: number) => new T.Vector3(...this.at(p[3 * i], p[3 * i + 2], p[3 * i + 1]));
    const m = new T.Matrix4();
    for (let c = 0; c < count; c++) {
      const corners = Array.from({ length: 8 }, (_, k) => point(8 * c + k));
      const middle = corners.reduce((sum, v) => sum.add(v), new T.Vector3()).multiplyScalar(1 / 8);
      const axis = (bit: number) =>
        corners.reduce((sum, v, k) => sum.addScaledVector(v, k & bit ? 1 : -1), new T.Vector3()).normalize();
      const x = axis(1);
      const y = axis(2);
      const z = x.clone().cross(y).normalize();
      this.crates.setMatrixAt(c, m.makeBasis(x, z.clone().cross(x), z).setPosition(middle));
    }
    this.crates.count = count;
    this.crates.instanceMatrix.needsUpdate = true;
  }

  /** Conifers on dry, level ground, for a sense of size. */
  private plant(): void {
    const cones = [0, 1, 2].map((i) => new T.ConeGeometry(1.5 - 0.4 * i, 2.3, 7).translate(0, 2.2 + 1.35 * i, 0));
    const trunk = new T.CylinderGeometry(0.16, 0.22, 1.6, 6).translate(0, 0.6, 0);
    const places: T.Matrix4[] = [];
    const m = new T.Matrix4();
    for (let n = 0; n < 900 && places.length < 170; n++) {
      const random = (k: number) => Math.abs(Math.sin(n * 91.7 + k * 47.3) * 43758.5453) % 1;
      const [x, z] = [-50 + 135 * random(1), -8 + 145 * random(2)];
      const h = landHeight(x, z);
      const steep = Math.hypot(landHeight(x + 1, z) - h, landHeight(x, z + 1) - h);
      const clear = Math.min(Math.abs(z - riverZ(x)), x > 34 && x < 78 ? Math.abs(z - riverZ(55)) - 14 : Infinity);
      if (h < 3.6 || steep > 0.4 || (x > -4 && clear < 12 + 14 * random(4))) continue;
      const foot = new T.Vector3(...this.at(x, z, h - 0.2));
      const up = new T.Vector3(...this.at(x, z, h + 1)).sub(foot).normalize();
      const size = 0.8 + 0.7 * random(3);
      const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), up);
      places.push(m.compose(foot, turn, new T.Vector3(size, size * 1.15, size)).clone());
    }
    const leaf = new T.MeshStandardMaterial({ color: 0x2f5a34, roughness: 1, flatShading: true });
    const bark = new T.MeshStandardMaterial({ color: 0x5b4632, roughness: 1 });
    for (const [geometry, material] of [...cones.map((c) => [c, leaf] as const), [trunk, bark] as const]) {
      const mesh = new T.InstancedMesh(geometry, material, places.length);
      places.forEach((p, i) => mesh.setMatrixAt(i, p));
      mesh.frustumCulled = false;
      this.rocks.add(mesh);
    }
  }

  private boulders(): void {
    const stone = new T.MeshStandardMaterial({ color: 0x77716a, roughness: 0.95, flatShading: true });
    ROCKS.forEach(([x, z, radius, tall], n) => {
      const geometry = new T.IcosahedronGeometry(1, 3);
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
        const bump = 1 + 0.16 * Math.sin(3.1 * a + n * 2.3) * Math.cos(2.7 * c - n) + 0.09 * Math.sin(6.3 * b + 4.9 * a + n);
        p.setXYZ(i, a * bump * radius * 1.15, b * bump * tall * 0.95, c * bump * radius * 1.05);
      }
      geometry.computeVertexNormals();
      const rock = new T.Mesh(geometry, stone);
      const up = this.at(x, z, 1);
      const base = this.at(x, z, landHeight(x + radius * 1.4, z) + 0.1 * tall);
      const foot = this.at(x, z, 0);
      rock.quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        new T.Vector3(up[0] - foot[0], up[1] - foot[1], up[2] - foot[2]).normalize(),
      );
      rock.position.set(...base);
      this.rocks.add(rock);
    });
  }

  private ground(): T.Mesh {
    const [x0, x1, z0, z1] = [-140, 186, -150, 274];
    const nx = x1 - x0;
    const nz = z1 - z0;
    const position = new Float32Array(nx * nz * 3);
    const colour = new Float32Array(nx * nz * 3);
    const c = new T.Color();
    const [grass, moss, sand, rock, mud] = ['#5c7f3a', '#7d9448', '#c9b27f', '#7c7468', '#6d6048'].map((v) => new T.Color(v));
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i + 0.5;
        const z = z0 + j + 0.5;
        const h = landHeight(x, z);
        const steep = Math.hypot(landHeight(x + 0.5, z) - landHeight(x - 0.5, z), landHeight(x, z + 0.5) - landHeight(x, z - 0.5));
        const speck = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        const noise = speck - Math.floor(speck);
        c.copy(grass).lerp(moss, 0.5 + 0.5 * Math.sin(x / 9 + Math.sin(z / 6)));
        c.lerp(sand, 1 - T.MathUtils.smoothstep(h, 1, 2.4));
        c.lerp(rock, T.MathUtils.smoothstep(steep, 0.45, 0.95));
        const cell = Math.floor(x) + Math.floor(z) * LAND_SIZE;
        if (x > 0 && z > 0 && x < LAND_SIZE && z < LAND_SIZE && this.sim.depth[cell] > 0.02 && h > 0) c.lerp(mud, 0.6);
        c.multiplyScalar(0.86 + 0.28 * noise);
        position.set(this.at(x, z, h), (i + j * nx) * 3);
        colour.set([c.r, c.g, c.b], (i + j * nx) * 3);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = i + j * nx;
        index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colour, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  }

  dispose(): void {
    this.water.removeFlow(this.flow);
    this.water.setShore(undefined);
    this.rocks.removeFromParent();
    for (const mesh of [this.land, this.crates, ...(this.rocks.children as T.Mesh[])]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as T.Material).dispose();
    }
  }
}

function crateMaterial(): T.Material {
  return new T.MeshStandardMaterial({ color: 0xe8762c, roughness: 0.7 });
}
