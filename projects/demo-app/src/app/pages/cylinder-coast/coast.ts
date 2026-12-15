import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cos,
  float,
  positionLocal,
  sin,
  uniform,
  vec3,
} from 'three/tsl';
import {
  Address,
  dx,
  dz,
  halfLength,
  halfWrap,
  height,
  nx,
  nz,
  project,
  radius,
  site,
} from './habitat';

const cells = 48,
  stride = cells + 1;
const palette = [
  '#092d57',
  '#116390',
  '#13a5ae',
  '#6cd4bd',
  '#ffedbd',
  '#d9c27f',
  '#a5b962',
  '#549458',
  '#28695a',
  '#36584e',
  '#798072',
  '#b7b499',
  '#f5efd9',
].map((c) => new Color(c));
const levels = [-155, -68, -23, -2, 0, 8, 20, 48, 100, 175, 235, 340, 470];

function paint(h: number, x: number, s: number, out: Color) {
  let i = 1;
  while (i < levels.length - 1 && h > levels[i]) i++;
  const t = (h - levels[i - 1]) / (levels[i] - levels[i - 1]);
  out.copy(palette[i - 1]).lerp(palette[i], Math.max(0, Math.min(t, 1)));
  const grain = Math.sin(x * 0.747 + 443 * Math.cos((s / radius) * 417));
  if (h < 0) return out.multiplyScalar(1 + 0.035 * grain);
  const slope = (height(x - 15, s - 10) - height(x + 15, s + 10)) / 36;
  return out.multiplyScalar(0.98 + 0.53 * Math.tanh(2 * slope) + grain * 0.085);
}

// Each coarse quad gets the same boundary vertices as its neighbours, including
// any full resolution shoreline quad. Keep every shoreline triangle unchanged.
export function indices(samples: Float32Array, fine: boolean) {
  const result: number[] = [];
  const detailed = (p: number) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const v = samples[p + j * stride + i];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    return lo <= 12 && hi >= -12;
  };
  for (let j = 0; j < cells; j += 2)
    for (let i = 0; i < cells; i += 2) {
      const p = j * stride + i,
        bottom = p + 2 * stride;
      if (fine || detailed(p)) {
        for (const a of [p, p + 1, p + stride, p + stride + 1])
          result.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
        continue;
      }
      const edges = [
        i === 0 || detailed(p - 2),
        j === cells - 2 || detailed(bottom),
        i === cells - 2 || detailed(p + 2),
        j === 0 || detailed(p - 2 * stride),
      ];
      if (!edges.some(Boolean)) {
        result.push(p, bottom, p + 2, p + 2, bottom, bottom + 2);
        continue;
      }
      const corners = [p, bottom, bottom + 2, p + 2, p],
        center = p + stride + 1;
      for (let k = 0; k < 4; k++) {
        const a = corners[k],
          b = corners[k + 1],
          mid = (a + b) / 2;
        if (edges[k]) result.push(center, a, mid, center, mid, b);
        else result.push(center, a, b);
      }
    }
  return result;
}

function patch(i0: number, j0: number, material: MeshBasicNodeMaterial) {
  const xyz: number[] = [],
    rgb: number[] = [],
    samples = new Float32Array(stride * stride);
  const colour = new Color();
  let peak = 0;
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const x = (i0 + i) * dx - halfLength,
        s = (j0 + j) * dz - halfWrap,
        h = height(x, s);
      peak = Math.max(peak, h);
      samples[j * stride + i] = h;
      xyz.push(x, Math.max(0, h), s);
      paint(h, x, s, colour);
      rgb.push(colour.r, colour.g, colour.b);
    }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  const coarse = indices(samples, false);
  geo.setIndex(coarse.concat(indices(samples, true)));
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  const pivot = site(i0 + cells / 2, j0 + cells / 2);
  pivot.h = 0;
  // Chord <= arc, even partway open. Height can add at most peak metres.
  const bound = new Sphere(
    new Vector3(),
    (Math.hypot(dx, dz) * cells) / 2 + peak,
  );
  return { mesh, pivot, bound, split: coarse.length };
}

function blockGeometry() {
  const box = new BoxGeometry();
  const colors = [];
  for (let i = 0; i < 24; i++) {
    const v = [0.72, 0.5, 1, 0.4, 0.95, 0.64][i >> 2];
    colors.push(v, v, v);
  }
  box.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return box;
}

function villages() {
  const lots: { base: Address; w: number; h: number; d: number; c: string }[] =
    [];
  const block = (base: Address, w: number, h: number, d: number, c: string) =>
    lots.push({ base, w, h, d, c });
  for (let i = 4; i < nx - 4; i += 2)
    for (let j = 4; j < nz - 4; j += 2) {
      const a = site(i, j);
      if (a.h < 12 || a.h > 65 || Math.sin(i * 0.17) + Math.cos(j * 0.22) < 1.3)
        continue;
      const h = 30 + 47 * (1 + Math.sin(47 * i + 31 * j));
      block({ ...a, h: a.h - 14 }, 48, h + 14, 42, '#f3e6ca');
      block(
        { ...a, h: a.h + h },
        52,
        9,
        46,
        (i + j) % 6 ? '#ae4c37' : '#354453',
      );
    }
  // Survey beacons and alignment bands on both open rims.
  for (const row of [nz / 2 + 8, 8]) {
    const base = site(nx / 2, row);
    for (let n = 0; n < 8; n++)
      block(
        { ...base, h: base.h + n * 42 },
        65,
        42,
        65,
        n % 2 ? '#ff5935' : '#fffcdd',
      );
  }
  for (const side of [-1, 1])
    for (let j = 0; j < nz; j += 4) {
      const a = site(side < 0 ? 0 : nx, j + 2);
      block(
        { ...a, h: -55 },
        130,
        a.h + 98,
        4 * dz + 1,
        j % 20 ? '#698290' : '#ffbb54',
      );
    }
  return lots;
}

// After Three applies the instance matrix, bend at the rigid centre and
// rotate the remaining tangent offset. Terrain bends at each vertex instead.
function projectedPosition(k: ReturnType<typeof curvature>, rigid: boolean) {
  const s = rigid ? attribute('station', 'float') : positionLocal.z;
  const tangent = positionLocal.z.sub(s);
  const a = s.mul(k).div(radius);
  const r = float(radius).div(k.max(1e-7));
  const h = positionLocal.y;
  const halfSin = sin(a.mul(0.5));
  return vec3(
    positionLocal.x,
    halfSin
      .mul(halfSin)
      .mul(r)
      .mul(2)
      .add(h.mul(cos(a)))
      .add(tangent.mul(sin(a))),
    k.equal(0).select(
      positionLocal.z,
      r
        .sub(h)
        .mul(sin(a))
        .add(tangent.mul(cos(a))),
    ),
  );
}
const curvature = () => uniform(1);

/** GPU terrain and independently transformed rigid instances use the same body coordinates. */
export class Coast {
  readonly root = new Group();
  readonly bend = uniform(1);
  private readonly rigidBend = curvature();
  cpuInstances = false;
  readonly patches: ReturnType<typeof patch>[] = [];
  private readonly surface = new MeshBasicNodeMaterial({ vertexColors: true });
  private readonly lots = villages();
  readonly town = new InstancedMesh(
    blockGeometry(),
    new MeshBasicNodeMaterial({ vertexColors: true }),
    this.lots.length,
  );
  private readonly helper = new Object3D();
  private readonly frustum = new Frustum();
  private readonly vp = new Matrix4();
  private previous = -1;
  readonly probe = new Mesh(
    new SphereGeometry(43, 20, 12),
    new MeshBasicMaterial({ color: 0xff1962 }),
  );
  readonly pin = new Mesh(
    new BoxGeometry(34, 450, 34),
    new MeshBasicMaterial({ color: 0xffda39 }),
  );
  readonly marker = new Mesh(
    new SphereGeometry(78, 16, 10),
    new MeshBasicMaterial({ color: 0xffda12 }),
  );
  anchor = site(nx / 2 + 12, nz / 2 + 12);
  fine = 0;
  visible = 0;
  triangles = 0;

  constructor() {
    this.surface.positionNode = projectedPosition(this.bend, false);
    this.town.geometry.setAttribute(
      'station',
      new InstancedBufferAttribute(
        Float32Array.from(this.lots, (lot) => lot.base.s),
        1,
      ),
    );
    this.town.material.positionNode = projectedPosition(this.rigidBend, true);
    for (let j = 0; j < nz; j += cells)
      for (let i = 0; i < nx; i += cells) {
        const tile = patch(i, j, this.surface);
        this.patches.push(tile);
        this.root.add(tile.mesh);
      }
    this.town.frustumCulled = false;
    this.lots.forEach((lot, i) => this.town.setColorAt(i, new Color(lot.c)));
    this.root.add(this.town, this.probe, this.pin, this.marker);
  }

  update(
    camera: PerspectiveCamera,
    pixels: number,
    flat: number,
    flight: Address,
    reference: boolean,
  ) {
    this.bend.value = 1 - flat;
    this.rigidBend.value = this.cpuInstances ? 0 : 1 - flat;
    // Keep the CPU version as an independent reference for pixel comparisons.
    const layout = this.cpuInstances ? flat : 1;
    if (layout !== this.previous) {
      this.lots.forEach(({ base, w, h, d }, i) => {
        const o = this.helper;
        project({ ...base, h: base.h + h / 2 }, layout, o.position);
        o.rotation.x = (-(1 - layout) * base.s) / radius;
        o.scale.set(w, h, d);
        o.updateMatrix();
        this.town.setMatrixAt(i, o.matrix);
      });
      this.town.instanceMatrix.needsUpdate = true;
      this.previous = layout;
    }
    project(flight, flat, this.probe.position);
    this.probe.rotation.x = (-(1 - flat) * flight.s) / radius;
    project(
      { ...this.anchor, h: this.anchor.h + 225 },
      flat,
      this.pin.position,
    );
    project(
      { ...this.anchor, h: this.anchor.h + 450 },
      flat,
      this.marker.position,
    );
    this.marker.rotation.x = this.pin.rotation.x =
      (-(1 - flat) * this.anchor.s) / radius;
    this.vp.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(
      this.vp,
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    this.visible = this.fine = this.triangles = 0;
    for (const { mesh, pivot, bound, split } of this.patches) {
      project(pivot, flat, bound.center);
      mesh.visible = reference || this.frustum.intersectsSphere(bound);
      if (!mesh.visible) continue;
      this.visible++;
      const distance = Math.max(1, bound.distanceToPoint(camera.position));
      const fine =
        !reference &&
        (dx * pixels * camera.projectionMatrix.elements[5]) / (2 * distance) >
          6;
      const count = fine ? cells * cells * 6 : split;
      mesh.geometry.setDrawRange(fine ? split : 0, count);
      this.triangles += count / 3;
      if (fine) this.fine++;
    }
  }

  dispose() {
    for (const { mesh } of this.patches) mesh.geometry.dispose();
    this.surface.dispose();
    for (const mesh of [this.town, this.probe, this.pin, this.marker]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.town.dispose();
    this.root.removeFromParent();
  }
}
