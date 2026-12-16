import {
  BoxGeometry,
  Color,
  ConeGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  Sphere,
  Vector3,
} from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  positionWorld,
  float,
  length,
  mix,
  smoothstep,
  texture,
  uniform,
  varying,
  vec3,
} from 'three/tsl';
import { partsOf, type Part, type Shape } from '../planet-showcase/valley';
import { pigment } from '../planet-showcase/valley-floor';
import { randomStream, type Feature } from '../planet-showcase/valley-layout';
import { dx, dz, halfLength, halfWrap, nx, nz, project } from './habitat';
import { shoulder } from './route';

import type { Weather } from './weather';

const width = 4096,
  rows = 2560,
  tile = 16;
const start = 900,
  end = 1550;
type Tree = {
  x: number;
  s: number;
  h: number;
  w: number;
  pine: boolean;
  tint: Color;
};
type Stand = { x: number; s: number; trees: Tree[] };
const numberNode = () => uniform(0);
type Scalar = ReturnType<typeof numberNode>;

/** Same diagonal as the fine wall mesh. Coordinates are fractions of a quad. */
export function soil(
  a: number,
  b: number,
  c: number,
  d: number,
  u: number,
  v: number,
) {
  return u + v <= 1
    ? a + (b - a) * u + (c - a) * v
    : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

function feature(pine: boolean, tone: number): Feature {
  return {
    id: 'tree',
    x: 0,
    z: 0,
    band: 2,
    kind: pine ? 'pine' : 'tree',
    width: 1,
    depth: 1,
    height: pine ? 1.79 : 1.32,
    tone,
  };
}

// Build the showcase's tree only once per species. Pack the trunk, three
// crowns and their facet shading together, so a grove needs no per-part draws.
function treeGeometry(pine: boolean) {
  const tree = feature(pine, 0.5),
    ink = new Color(pigment(tree));
  const parts = new Map<Shape, Part[]>();
  partsOf(tree, parts);
  const pos: number[] = [],
    rgb: number[] = [],
    p = new Vector3(),
    normal = new Vector3();
  const light = new Vector3(-0.52, 0.8, 0.28).normalize();
  for (const [shape, list] of parts) {
    const geo =
      shape === 'box'
        ? new BoxGeometry()
        : shape === 'cone'
          ? new ConeGeometry(0.5, 1, 7)
          : new IcosahedronGeometry(0.54);
    const { position, normal: n } = geo.attributes;
    for (const { matrix, color } of list) {
      const c =
        shape === 'box'
          ? color.clone().multiplyScalar(-1)
          : new Color(color.r / ink.r, color.g / ink.g, color.b / ink.b);
      for (let j = 0; j < (geo.index?.count ?? position.count); j++) {
        const i = geo.index?.getX(j) ?? j;
        p.fromBufferAttribute(position, i).applyMatrix4(matrix);
        pos.push(p.x, p.y, p.z);
        const f =
          0.57 +
          0.67 * Math.max(0, normal.fromBufferAttribute(n, i).dot(light));
        rgb.push(c.r * f, c.g * f, c.b * f);
      }
    }
    geo.dispose();
  }
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('tone', new Float32BufferAttribute(rgb, 3));
  geo.instanceCount = 0;
  return geo;
}

export class Woodland {
  readonly root = new Group();
  readonly models = uniform(1);
  readonly enabled = uniform(1);
  readonly map = new DataTexture(new Uint8Array(width * rows * 4), width, rows);
  readonly stands: Stand[] = [];
  private readonly bounds = new Sphere(
    new Vector3(),
    (Math.hypot(dx, dz) * tile) / 2 + 510,
  );
  private readonly batches: ReturnType<Woodland['batch']>[] = [];
  count = 0;
  submitted = 0;
  constructor() {
    this.map.wrapT = RepeatWrapping;
    this.map.generateMipmaps = true;
    this.map.minFilter = LinearMipmapLinearFilter;
    this.map.magFilter = LinearFilter;
  }
  private stamp(t: Tree) {
    const x = ((t.x / halfLength + 1) * width) / 2 - 0.5,
      y = ((t.s / halfWrap + 1) * rows) / 2 - 0.5;
    const r = ((t.w * width) / (2 * halfLength)) * 0.73;
    const data = this.map.image.data!;
    for (let j = Math.ceil(y - r); j <= y + r; j++)
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const dx = (i - x) / r,
          dy = (j - y) / r;
        const d = dx * dx + dy * dy;
        if (d >= 1) continue;
        const k = 4 * (((j + rows) % rows) * width + i);
        const a = Math.min(1, (1 - d) * 2.5),
          f = (1 - 0.52 * d - 0.37 * dx + 0.16 * dy) * 255 * a;
        data[k] = data[k] * (1 - a) + t.tint.r * f;
        data[k + 1] = data[k + 1] * (1 - a) + t.tint.g * f;
        data[k + 2] = data[k + 2] * (1 - a) + t.tint.b * f;
        data[k + 3] = data[k + 3] * (1 - a) + 255 * a;
      }
  }
  plant(ground: (i: number, j: number) => number) {
    const random = randomStream(913);
    for (let j = -nz / 2; j < nz / 2; j += tile)
      for (let i = -nx / 2; i < nx / 2; i += tile) {
        const trees: Tree[] = [];
        for (let a = i; a < i + tile; a++)
          for (let b = j; b < j + tile; b++) {
            if (Math.abs(a) > nx / 2 - 4) continue;
            const u = random(),
              v = random(),
              x = (a + u) * dx,
              s = (b + v) * dz;
            const h = soil(
              ground(a, b),
              ground(a + 1, b),
              ground(a, b + 1),
              ground(a + 1, b + 1),
              u,
              v,
            );
            if (h < 16 || h > 320) continue;
            // Match the occupied plot mask of the villages.
            const col = Math.round(a / 2 + u / 2) * 2 + nx / 2,
              row = Math.round((b + v) / 2) * 2 + nz / 2;
            if (Math.sin(col * 0.17) + Math.cos(row * 0.22) > 1.3) continue;
            const t = (s * Math.PI) / halfWrap;
            const density =
              Math.sin(x / 427 + 1.4 * Math.cos(11 * t)) +
              Math.cos(17 * t + x / 654) +
              Math.sin(x / 125 + 47 * t) * 0.63;
            if (density < random() * 1.45 - 0.49) continue;
            const pine = random() < 0.16 + h / 430;
            const tree = {
              x,
              s,
              h,
              w: 17 + random() * 19,
              pine,
              tint: new Color(pigment(feature(pine, random()))),
            };
            trees.push(tree);
            this.stamp(tree);
            this.count++;
          }
        if (trees.length)
          this.stands.push({
            x: (i + tile / 2) * dx,
            s: (j + tile / 2) * dz,
            trees,
          });
      }
    this.map.needsUpdate = true;
  }

  // Both representations read the same clearance mask. Moving the road or dock
  // changes uniforms, never the tree catalogue or the mip chain.
  private cleared(
    p: Node<'vec3'>,
    road: Scalar,
    dock: ReturnType<typeof dockUniform>,
  ) {
    const d = p.x.sub(dock.x).abs();
    const ds = p.z
      .sub(dock.y)
      .add(halfWrap)
      .mod(2 * halfWrap)
      .sub(halfWrap)
      .abs();
    return p.x
      .sub(road)
      .abs()
      .lessThan(shoulder + 45)
      .or(d.lessThan(700).and(ds.lessThan(780)));
  }
  readonly dock = dockUniform();
  paint(
    p: Node<'vec3'>,
    base: Node<'vec3'>,
    range: Node<'float'>,
    road: Scalar,
  ) {
    const tex = texture(
      this.map,
      p.xz.div(vec3(2 * halfLength, 1, 2 * halfWrap).xz).add(0.5),
    );
    const near = float(1)
      .sub(smoothstep(start, end, range))
      .mul(this.models);
    const mask = this.cleared(p, road, this.dock).select(
      float(0),
      this.enabled,
    );
    const shade = mix(tex.rgb, base.mul(tex.a).mul(0.34), near);
    return base.add(shade.sub(base.mul(tex.a)).mul(mask));
  }

  build(
    shifts: Scalar[],
    road: Scalar,
    weather: Weather,
    projectNode: (p: Node<'vec3'>, shift: Scalar) => Node<'vec3'>,
  ) {
    for (const shift of shifts)
      for (const pine of [false, true]) {
        this.batches.push(this.batch(shift, pine, road, weather, projectNode));
      }
  }
  private batch(
    shift: Scalar,
    pine: boolean,
    road: Scalar,
    weather: Weather,
    projectNode: (p: Node<'vec3'>, shift: Scalar) => Node<'vec3'>,
  ) {
    const geo = treeGeometry(pine);
    const material = new MeshBasicNodeMaterial();
    const origin = attribute('tree', 'vec4');
    const size = origin.w;
    const raw = attribute('position', 'vec3');
    const pivot = origin.xyz;
    const range = length(cameraPosition.sub(projectNode(pivot, shift)));
    const scale = float(1).sub(smoothstep(start, end, range));
    const wall = pivot.add(raw.mul(size.mul(scale)));
    material.positionNode = projectNode(wall, shift);
    const p = varying(wall);
    const front = weather.facesCamera(pivot.z.add(shift));
    material.maskNode = p.z
      .add(shift)
      .abs()
      .lessThanEqual(halfWrap)
      .and(varying(front.select(float(1),float(0))).greaterThan(0.5))
      .and(this.cleared(varying(pivot), road, this.dock).not());
    const c = attribute('tone', 'vec3');
    const albedo = varying(
      c.r.lessThan(0).select(c.negate(), c.mul(attribute('ink', 'vec3'))),
    );
    material.colorNode = weather.haze(
      albedo.mul(weather.light(p)),
      length(cameraPosition.sub(positionWorld)),
      p,
    );
    const mesh = new Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.root.add(mesh);
    return { mesh, shift, pine, keys: '', capacity: 0 };
  }
  update(camera: Vector3, flat: number) {
    this.submitted = 0;
    this.root.visible = !!this.enabled.value && !!this.models.value;
    if (!this.root.visible) return;
    for (const batch of this.batches) {
      const { mesh, shift, pine } = batch;
      let keys = '';
      const active: Stand[] = [];
      for (let i = 0; i < this.stands.length; i++) {
        const stand = this.stands[i],
          s = stand.s + shift.value;
        if (
          Math.abs(s) > halfWrap + (tile * dz) / 2 + 26 ||
          Math.abs(stand.x - camera.x) > end + (tile * dx) / 2 + 26
        )
          continue;
        project({ x: stand.x, s, h: 450 }, flat, this.bounds.center);
        if (this.bounds.distanceToPoint(camera) > end + 40) continue;
        active.push(stand);
        keys += i + ',';
      }
      const geo = mesh.geometry;
      if (keys !== batch.keys) {
        batch.keys = keys;
        const list = active.flatMap((g) =>
          g.trees.filter((t) => t.pine === pine),
        );
        if (list.length > batch.capacity) {
          batch.capacity = 2 ** Math.ceil(Math.log2(list.length));
          geo.dispose();
          geo.setAttribute(
            'tree',
            new InstancedBufferAttribute(
              new Float32Array(batch.capacity * 4),
              4,
            ),
          );
          geo.setAttribute(
            'ink',
            new InstancedBufferAttribute(
              new Float32Array(batch.capacity * 3),
              3,
            ),
          );
        }
        geo.instanceCount = list.length;
        if (list.length) {
          const { tree, ink } = geo.attributes;
          list.forEach(({ x, h, s, w, tint }, i) => {
            tree.setXYZW(i, x, h, s, w);
            ink.setXYZ(i, tint.r, tint.g, tint.b);
          });
          tree.needsUpdate = ink.needsUpdate = true;
        }
      }
      mesh.visible = geo.instanceCount > 0;
      this.submitted += geo.instanceCount;
    }
  }
  dispose() {
    this.map.dispose();
    for (const { mesh } of this.batches) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
function dockUniform() {
  return uniform(new Vector3());
}
