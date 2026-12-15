import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from 'three';
import { Address, halfWrap, project, radius } from './habitat';
import { depth, local, roof, width, wrap } from './dock';

// Each section is a rectangular prism. A dark foundation reaches through the relief.
type Section = [number, number, number, number, number, number, string];
const hall: Section[] = [
  [0, 0, 0, width, 0, depth, '#384d63'],
  [0, 0, 0, width, 42, depth, '#ffe6ac'],
  [0, 42, 0, width, 116, depth, '#215374'],
  [0, 158, 0, width, 62, depth, '#ff772e'],
  [0, roof, 0, width - 68, 6, depth - 64, '#ffad45'],
  [0, roof + 6, 0, 160, 14, depth - 95, '#fff2cf'],
];
for (const side of [-1, 1]) {
  for (let i = 0; i < 4; i++)
    hall.push([
      side * (170 + i * 125),
      roof + 6,
      0,
      86,
      10,
      depth - 210,
      '#214c72',
    ]);
  for (let i = -3; i <= 3; i++)
    hall.push([i * 205, 42, side * (depth / 2 - 12), 20, 116, 32, '#ffca79']);
}

type Quad = [Address, Address, Address, Address];
/** Split in the physical tangent frame. The seam is a radial plane, so its
 * intersection with each storey depends on height. A cut never changes the frame. */
export function panels(
  site: Address,
  draw: (face: Quad, paint: string, light: number) => void,
) {
  const cut = site.s < 0 ? -halfWrap : halfWrap;
  const angle = (cut - site.s) / radius;
  const slope =
    Math.abs(angle) < Math.PI / 2
      ? Math.tan(angle)
      : Math.sign(angle) * Infinity;
  for (const [x, base, z, w, rise, d, paint] of hall) {
    // A zero rise denotes the skirt from sea level to the bottom of the frame.
    const h = rise || site.h,
      y = rise ? base : -h;
    const steps = Math.ceil(d / 80);
    for (let i = 0; i < steps; i++) {
      const z0 = z - d / 2 + (i * d) / steps,
        z1 = z - d / 2 + ((i + 1) * d) / steps;
      const bottom = (radius - site.h - y) * slope,
        top = (radius - site.h - y - h) * slope;
      for (const side of [-1, 1]) {
        if (
          side < 0 ? Math.max(bottom, top) <= z0 : Math.min(bottom, top) >= z1
        )
          continue;
        const offset = cut + side * halfWrap;
        type Corner = { y: number; z: number };
        const box = [
          { y, z: z0 },
          { y: y + h, z: z0 },
          { y: y + h, z: z1 },
          { y, z: z1 },
        ];
        const polygon: Corner[] = [];
        const signed = (p: Corner) =>
          side * (p.z - (radius - site.h - p.y) * slope);
        for (let j = 0; j < 4; j++) {
          const a = box[j],
            b = box[(j + 1) % 4],
            da = signed(a),
            db = signed(b);
          if (da >= 0) polygon.push(a);
          if (da * db < 0) {
            const t = da / (da - db);
            polygon.push({
              y: a.y + t * (b.y - a.y),
              z: a.z + t * (b.z - a.z),
            });
          }
        }
        const end = (at: number) =>
          polygon.map((v) => {
            const p = local(site, at, v.y, v.z);
            p.s -= offset;
            return p;
          });
        const left = end(x - w / 2),
          right = end(x + w / 2);
        for (let j = 0; j < polygon.length; j++) {
          const n = (j + 1) % polygon.length,
            a = polygon[j],
            b = polygon[n];
          if (a.y === y && b.y === y) continue;
          if (
            a.z === b.z &&
            !(a.z === 0 && slope === 0) &&
            ((a.z === z0 && i > 0) || (a.z === z1 && i < steps - 1))
          )
            continue;
          draw(
            [left[j], right[j], right[n], left[n]],
            paint,
            a.y === b.y ? 1 : 0.72,
          );
        }
        for (let j = 1; j < polygon.length - 1; j++)
          for (const row of [left, right])
            draw(
              [row[0], row[j], row[j + 1], row[j + 1]],
              paint,
              row === left ? 0.57 : 0.78,
            );
      }
    }
  }
}

/** The same projected triangles drive both the visible hall and pointer picking. */
export class DockView {
  private readonly points: Address[] = [];
  private readonly geometry = new BufferGeometry();
  private readonly vertices = hall.reduce(
    (n, section) => n + Math.ceil(section[5] / 80) * 2 * 11 * 4,
    0,
  );
  private readonly xyz = new Float32BufferAttribute(this.vertices * 3, 3);
  private readonly rgb = new Float32BufferAttribute(this.vertices * 3, 3);
  readonly mesh = new Mesh(
    this.geometry,
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
  );
  private previous?: Address;
  private flat = -1;
  private selected = false;

  constructor() {
    this.geometry.setAttribute('position', this.xyz);
    this.geometry.setAttribute('color', this.rgb);
    const indices = [];
    for (let i = 0; i < this.vertices; i += 4)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geometry.setIndex(indices);
    this.mesh.frustumCulled = false;
  }

  update(site: Address, flat: number, selected: boolean) {
    if (
      this.previous === site &&
      flat === this.flat &&
      selected === this.selected
    )
      return;
    if (this.previous !== site || selected !== this.selected) {
      this.selected = selected;
      this.points.length = 0;
      const color = new Color();
      panels(site, (face, paint, light) => {
        color
          .set(selected && paint.startsWith('#ff') ? '#50ffe1' : paint)
          .multiplyScalar(light);
        for (const p of face) {
          this.rgb.setXYZ(this.points.length, color.r, color.g, color.b);
          this.points.push(p);
        }
      });
      this.rgb.clearUpdateRanges();
      this.rgb.addUpdateRange(0, this.points.length * 3);
      this.rgb.needsUpdate = true;
      this.geometry.setDrawRange(0, this.points.length * 1.5);
      this.previous = site;
    }
    this.flat = flat;
    const v = new Vector3();
    for (let i = 0; i < this.points.length; i++) {
      project(this.points[i], flat, v);
      this.xyz.setXYZ(i, v.x, v.y, v.z);
    }
    this.xyz.clearUpdateRanges();
    this.xyz.addUpdateRange(0, this.points.length * 3);
    this.xyz.needsUpdate = true;
    this.geometry.boundingSphere = null;
  }

  pick(caster: Raycaster) {
    const hit = caster.intersectObject(this.mesh, false)[0];
    if (!hit) return;
    const k = 1 - this.flat,
      { x, y, z } = hit.point;
    const s = k ? (radius * Math.atan2(k * z, radius - k * y)) / k : z;
    const h =
      (2 * radius * y - k * (y * y + z * z)) /
      (radius + Math.hypot(radius - k * y, k * z));
    return { x, s: wrap(s), h, distance: hit.distance };
  }
  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
