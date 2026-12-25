import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Material,
} from 'three';
import type { LodWater, Vec3 } from 'triangular-engine/lod-water';

/** Cells and metres along each side of the coast. */
const SIZE = 288;
/** Half the width and length of the boat's round. */
const LOOP = [21, 34] as const;
/** Middle of the tunnel under the bay, and its depth. */
export const TUNNEL = { x: -72, z: -6, y: -3.6, radius: 2.4, length: 46 } as const;

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the sea meets the land along the coast. */
export function shorelineX(z: number): number {
  return 24 + 17 * Math.sin(z / 41 + 0.4) + 5 * Math.sin(z / 17 + 1);
}

/** Ground above sea level in metres: sandy bays between rocky points, and an islet. The sea is towards -X. */
export function coastHeight(x: number, z: number): number {
  const inland = x - shorelineX(z);
  const rocky = smooth(0.55, 0.95, Math.sin(z / 41 + 0.4 + Math.PI));
  const rough = 0.5 * Math.sin(x / 3.1 + z / 4.3) * Math.cos(z / 2.9 - x / 5.7) + 0.35 * Math.sin(x / 7.7 - z / 6.1);
  const dune = 3.1 * smooth(14, 34, inland) + 7 * smooth(45, 120, inland) + 0.5 * smooth(20, 50, inland) * Math.sin(x / 9 + z / 13);
  const sand = inland > 0 ? 0.095 * Math.min(inland, 22) + dune : Math.max(0.075 * inland, 0.045 * inland - 1.4);
  const rock = inland > 0 ? 0.55 * Math.min(inland, 9) + 1.4 * rough + dune : 0.3 * Math.max(inland, -11) + 0.05 * Math.min(0, inland + 11) + 0.9 * rough;
  const islet = Math.hypot(x + 46, z - 52);
  const ground = mix(sand, rock, rocky);
  return Math.max(ground, 3.4 - 0.42 * islet + 0.7 * rough, -13);
}

/** A bay with sand and rocks, a boat with an open hull, and a glass tunnel on the seabed. */
export class Coast {
  readonly group = new Group();
  readonly boat = new Group();
  private readonly release: (() => void)[] = [];
  private readonly toBody: (x: number, z: number, h: number) => Vec3;
  private angle = 2.2;
  private readonly last = new Vector3();

  constructor(private readonly water: LodWater, private readonly body: Object3D, private readonly frame: Matrix4) {
    const bed = new Float32Array(SIZE * SIZE);
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) bed[i + j * SIZE] = coastHeight(i - (SIZE - 1) / 2, j - (SIZE - 1) / 2);
    const shore = water.setShore({ cellsX: SIZE, cellsZ: SIZE, frame, bed })!;
    this.toBody = (x, z, h) => shore.toBody(x, z, h);
    this.group.add(this.ground(), this.rocks(), this.tunnel(), this.boat);
    this.buildBoat();
    body.add(this.group);
    this.advance(0.001);
  }

  /** Where the boat is, in metres over the surface. */
  where(): [number, number] {
    return [-68 + LOOP[0] * Math.cos(this.angle), -8 + LOOP[1] * Math.sin(this.angle)];
  }

  /** Sail the boat on its loop. It rides the same water you see. */
  advance(seconds: number, speed = 6.5): void {
    if (seconds <= 0) return;
    const [rx, rz] = LOOP;
    this.angle += (seconds * speed) / Math.hypot(rx * Math.sin(this.angle), rz * Math.cos(this.angle));
    const [x, z] = this.where();
    const heading = new Vector3(-rx * Math.sin(this.angle), 0, rz * Math.cos(this.angle)).normalize();
    const side = new Vector3(heading.z, 0, -heading.x);
    const level = (along: number, across: number) =>
      this.water.heightAt(this.toBody(x + heading.x * along + side.x * across, z + heading.z * along + side.z * across, 0));
    const [bow, stern, left, right] = [level(3, 0), level(-3, 0), level(0, -1.4), level(0, 1.4)];
    const middle = new Vector3(...this.toBody(x, z, (bow + stern + left + right) / 4));
    const ahead = new Vector3(...this.toBody(x + heading.x * 3, z + heading.z * 3, bow + 0.25 * Math.min(1, speed / 6)));
    const up = new Vector3(...this.toBody(x, z, 10)).sub(new Vector3(...this.toBody(x, z, 0))).normalize();
    const across = new Vector3(...this.toBody(x + side.x, z + side.z, (right - left) / 2.8)).sub(new Vector3(...this.toBody(x, z, 0)));
    const forward = ahead.sub(middle).normalize();
    const right_ = across.addScaledVector(forward, -across.dot(forward)).normalize();
    const top = forward.clone().cross(right_).normalize();
    if (top.dot(up) < 0) top.negate();
    // The bow points along +Z.
    this.boat.matrix.makeBasis(top.clone().cross(forward), top, forward).setPosition(middle);
    this.boat.matrixAutoUpdate = false;
    this.boat.matrixWorldNeedsUpdate = true;
    const velocity = middle.clone().sub(this.last).divideScalar(seconds);
    velocity.addScaledVector(up, -velocity.dot(up));
    this.last.copy(middle);
    if (velocity.length() > 30) return; // Just placed.
    for (const [along, radius] of [[2.6, 0.9], [0.6, 1.4], [-1.8, 1.3]]) {
      this.water.disturb(this.toBody(x + heading.x * along, z + heading.z * along, 0), velocity.toArray(), radius, seconds, 0.35);
    }
  }

  dispose(): void {
    for (const free of this.release) free();
    this.water.setShore(undefined);
    this.group.removeFromParent();
    this.group.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      (object.material as Material).dispose();
    });
  }

  private place(object: Object3D, x: number, z: number, h: number): Object3D {
    const at = new Vector3(...this.toBody(x, z, h));
    const up = new Vector3(...this.toBody(x, z, h + 10)).sub(at).normalize();
    const along = new Vector3(...this.toBody(x + 0.5, z, h)).sub(at).normalize();
    const back = along.clone().cross(up).normalize();
    object.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(up.clone().cross(back), up, back));
    object.position.copy(at);
    return object;
  }

  private ground(): Mesh {
    const n = 440;
    const position = new Float32Array(n * n * 3);
    const colour = new Float32Array(n * n * 3);
    const [sand, pale, grass, dark, stone] = ['#d3b982', '#e2cd9c', '#6d8a45', '#4f7238', '#7b746b'].map((c) => new Color(c));
    const c = new Color();
    const at = (i: number) => (i - (n - 1) / 2) * 0.75;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, z] = [at(i), at(j)];
        const h = coastHeight(x, z);
        const steep = Math.hypot(coastHeight(x + 0.5, z) - coastHeight(x - 0.5, z), coastHeight(x, z + 0.5) - coastHeight(x, z - 0.5));
        const speck = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
        c.copy(sand).lerp(pale, 0.5 + 0.5 * Math.sin(x / 5 + Math.sin(z / 4)));
        c.lerp(grass, smooth(2.6, 3.8, h + 0.6 * Math.sin(x / 2.3 + z / 3.1)));
        c.lerp(dark, 0.6 * smooth(5, 9, h) * (0.5 + 0.5 * Math.sin(x / 7 - z / 9)));
        c.lerp(stone, smooth(0.32, 0.55, steep));
        c.multiplyScalar(0.92 + 0.13 * speck);
        position.set(this.toBody(x, z, h), 3 * (i + j * n));
        colour.set([c.r, c.g, c.b], 3 * (i + j * n));
      }
    }
    const index = new Uint32Array((n - 1) * (n - 1) * 6);
    let o = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = i + j * n;
      index.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o);
      o += 6;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('color', new BufferAttribute(colour, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  }

  private rocks(): InstancedMesh {
    const geometry = new IcosahedronGeometry(1, 2);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
      const bump = 1 + 0.17 * Math.sin(3.3 * a + 1) * Math.cos(2.9 * c) + 0.1 * Math.sin(6.1 * b + 4.7 * a);
      p.setXYZ(i, a * bump, b * bump, c * bump);
    }
    geometry.computeVertexNormals();
    const places: Matrix4[] = [];
    const holder = new Object3D();
    for (let i = 0; i < 700 && places.length < 90; i++) {
      const random = (k: number) => Math.abs(Math.sin(i * 91.7 + k * 47.3) * 43758.5453) % 1;
      const z = -130 + 260 * random(1);
      const x = shorelineX(z) - 9 + 16 * random(2);
      if (Math.sin(z / 41 + 0.4 + Math.PI) < 0.35 && random(5) > 0.05) continue;
      this.place(holder, x, z, coastHeight(x, z));
      const size = 0.35 + 1.7 * random(3) ** 3;
      holder.scale.set(size * 1.2, size * 0.85, size);
      holder.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 6 * random(4)));
      holder.updateMatrix();
      places.push(holder.matrix.clone());
    }
    const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ color: 0x6f6961, roughness: 0.95, flatShading: true }), places.length);
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Ribs, a floor and light strips. The space between the ribs is glass: open to the view, closed to the water. */
  private tunnel(): Object3D {
    const { x, z, y, radius, length } = TUNNEL;
    const tube = new Group();
    const steel = new MeshStandardMaterial({ color: 0xb9c4cb, roughness: 0.5, metalness: 0.3, side: DoubleSide });
    const floor = new MeshStandardMaterial({ color: 0x565d63, roughness: 0.9 });
    const lamp = new MeshStandardMaterial({ color: 0xfff0cf, emissive: 0xffdf9e, emissiveIntensity: 1.6 });
    const crate = new MeshStandardMaterial({ color: 0xe8762c, roughness: 0.7 });
    const add = (geometry: BufferGeometry, material: Material, px: number, py: number, pz: number, turn = 0) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(px, py, pz);
      mesh.rotation.x = turn;
      tube.add(mesh);
    };
    for (let i = 0; i <= 12; i++) {
      add(new CylinderGeometry(radius + 0.16, radius + 0.16, 0.3, 40, 1, true), steel, 0, 0, (i / 12 - 0.5) * length, Math.PI / 2);
    }
    for (const a of [0.15, 0.85]) add(new BoxGeometry(0.16, 0.16, length), steel, Math.cos(a * Math.PI) * radius, Math.sin(a * Math.PI) * radius, 0);
    add(new BoxGeometry(3.5, 0.2, length), floor, 0, -1.55, 0);
    for (const s of [-1, 1]) add(new BoxGeometry(0.08, 0.05, length - 1), lamp, 1.6 * s, -1.42, 0);
    for (const [px, pz] of [[-1, -9], [1.05, 2], [-0.9, 13]]) add(new BoxGeometry(0.8, 0.8, 0.8), crate, px, -1.05, pz);
    for (const s of [-1, 1]) add(new CylinderGeometry(radius + 0.16, radius + 0.16, 0.25, 40), steel, 0, 0, (s * length) / 2, Math.PI / 2);
    this.place(tube, x, z, y);
    this.release.push(this.water.addDry({ kind: 'cylinder', object: tube, size: [2 * radius, 2 * radius, length] }));
    return tube;
  }

  /** An open boat: you can look down into it and see the boards, not the sea. */
  private buildBoat(): void {
    const paint = new MeshStandardMaterial({ color: 0xd2452d, roughness: 0.55, side: DoubleSide });
    const wood = new MeshStandardMaterial({ color: 0xa87848, roughness: 0.85, side: DoubleSide });
    const ivory = new MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.6 });
    const sections = 24;
    /** Half the width and the keel along the length. */
    const half = (t: number) => 1.45 * (1 - Math.max(0, (t - 0.45) / 0.55) ** 2.3);
    const keel = (t: number) => -0.75 + 0.95 * Math.max(0, (t - 0.6) / 0.4) ** 2.2;
    const rail = (t: number) => 0.62 + 0.45 * Math.max(0, (t - 0.5) / 0.5) ** 2;
    const shell = (inset: number, material: Material) => {
      const position: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= sections; i++) {
        const t = i / sections;
        for (const [side, level] of [[-1, 1], [-0.86, 0], [0, -0.12], [0.86, 0], [1, 1]]) {
          const w = Math.max(0.02, half(t) - inset);
          position.push(side * w, mix(keel(t) + inset, rail(t), Math.max(0, level)) + Math.min(0, level), -3.6 + 7.4 * t);
        }
      }
      for (let i = 0; i < sections; i++) for (let k = 0; k < 4; k++) {
        const a = i * 5 + k;
        index.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      this.boat.add(new Mesh(geometry, material));
    };
    shell(0, paint);
    shell(0.09, wood);
    const box = (w: number, h: number, d: number, y: number, z: number, material: Material) => {
      const mesh = new Mesh(new BoxGeometry(w, h, d), material);
      mesh.position.set(0, y, z);
      this.boat.add(mesh);
    };
    box(2.9, 1.35, 0.1, -0.06, -3.6, paint);
    box(2.3, 0.08, 5, -0.5, -0.9, wood);
    for (const z of [-2.3, -0.4]) box(2.6, 0.09, 0.5, 0.12, z, wood);
    box(1.1, 1.1, 0.9, 0.15, 1.2, ivory);
    // The hull is not a box: boxes and an ellipsoid for the bow, each just inside the boards.
    for (const [kind, z, length, width] of [['box', -1.6, 3.9, 2.78], ['box', 0.9, 1.4, 2.62], ['ellipsoid', 1.3, 4.9, 2.6]] as const) {
      const middle = new Object3D();
      middle.position.set(0, 0.55, z);
      this.boat.add(middle);
      this.release.push(this.water.addDry({ kind, object: middle, size: [width, 2.3, length] }));
    }
  }
}
