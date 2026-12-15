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
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {uniform} from 'three/tsl';
import { Coast, projectedPosition } from './coast';
import { depth, local, roof, width, wrap } from './dock';
import { gauge, rail, railEnd, railRadius, shoe, Shuttle } from './shuttle';

// Each section is a rectangular prism. A dark foundation reaches through the relief.
type Section = [number, number, number, number, number, number, string];
const hall: Section[] = [
  [0, 0, 0, width, 0, depth, '#384d63'],
  [0, 0, 0, width, 42, depth, '#ffe6ac'],
  [0, 42, 0, width, 116, depth, '#215374'],
  [0, 158, 0, width, 62, depth, '#ff772e'],
  [0, roof, 0, width - 68, 6, depth - 64, '#ffad45'],
  [0, roof + 6, 0, 160, 14, depth - 95, '#fff2cf'],
  [0, roof + 20, 0, 86, 2, 2*railEnd, '#263746'],
];
for (const side of [-1, 1]) {
  hall.push([side*gauge,rail-railRadius,0,4,railRadius*2,railEnd*2,'#b4d9ea']);
  hall.push([0,roof+20,side*railEnd,114,12,10,'#e63441']);
  for(let z=-375;z<=375;z+=50)
    hall.push([side*56,roof+20,z,8,2,23,'#ff9028']);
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
  sections=hall,
) {
  const cut = site.s < 0 ? -halfWrap : halfWrap;
  const angle = (cut - site.s) / radius;
  const slope =
    Math.abs(angle) < Math.PI / 2
      ? Math.tan(angle)
      : Math.sign(angle) * Infinity;
  for (const [x, base, z, w, rise, d, paint] of sections) {
    // A zero rise denotes the skirt from sea level to the bottom of the frame.
    const h = rise || site.h,
      y = rise ? base : -h;
    const steps = sectionSteps(w,d);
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
            Math.abs(signed(a))>1e-7 &&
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

// Keep sagitta below a centimetre along the runner surfaces in planning view.
function sectionSteps(width:number,length:number){
  return Math.ceil(length/(width<=160 ? 12 : 80));
}

/** Reuse the terrain shader. Only project a CPU copy of the triangles for a pick. */
export class DockView {
  private readonly points: Address[] = [];
  private readonly geometry = new BufferGeometry();
  private readonly vertices = hall.reduce((n,section)=>n+sectionSteps(section[3],section[5])*2*11*4,0);
  private readonly xyz = new Float32BufferAttribute(this.vertices * 3, 3);
  private readonly rgb = new Float32BufferAttribute(this.vertices * 3, 3);
  readonly mesh = new Mesh(
    this.geometry,
    new MeshBasicNodeMaterial({ vertexColors: true, side: DoubleSide }),
  );
  private readonly pickMesh = new Mesh(
    new BufferGeometry(),
    new MeshBasicMaterial({ side: DoubleSide }),
  );
  private readonly projected = new Float32BufferAttribute(this.vertices * 3, 3);
  private previous?: Address;
  private flat = -1;
  private selected = false;
  private shift=0;
  private readonly offset=uniform(0);
  private cutStation=NaN;

  constructor(bend: Coast['bend']) {
    this.mesh.material.positionNode = projectedPosition(bend, false,this.offset);
    this.geometry.setAttribute('position', this.xyz);
    this.geometry.setAttribute('color', this.rgb);
    const indices = [];
    for (let i = 0; i < this.vertices; i += 4)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geometry.setIndex(indices);
    this.pickMesh.geometry.setIndex(this.geometry.index);
    this.pickMesh.geometry.setAttribute('position', this.projected);
    this.mesh.frustumCulled = false;
  }

  update(site: Address, flat: number, selected: boolean, shift=0, sections=hall) {
    this.flat = flat;
    this.shift=shift;
    // Outside the angular footprint no faces need cutting. Slide the intact
    // geometry on the GPU, including when moving the seam past the old cut.
    const station=wrap(site.s-shift);
    const reach=radius*Math.atan2(depth/2,radius-site.h-roof-100);
    const cut=halfWrap-Math.abs(station)<=reach?station:0;
    this.offset.value=station-cut;
    if (this.previous !== site || selected !== this.selected || cut!==this.cutStation || sections!==hall) {
      this.cutStation=cut;
      this.selected = selected;
      this.points.length = 0;
      const color = new Color();
      panels({...site,s:cut}, (face, paint, light) => {
        color
          .set(selected && paint.startsWith('#ff') ? '#50ffe1' : paint)
          .multiplyScalar(light);
        for (const p of face) {
          this.xyz.setXYZ(this.points.length, p.x, p.h, p.s);
          this.rgb.setXYZ(this.points.length, color.r, color.g, color.b);
          this.points.push(p);
        }
      },sections);
      this.rgb.clearUpdateRanges();
      this.rgb.addUpdateRange(0, this.points.length * 3);
      this.rgb.needsUpdate = true;
      this.xyz.clearUpdateRanges();
      this.xyz.addUpdateRange(0, this.points.length * 3);
      this.xyz.needsUpdate = true;
      this.geometry.setDrawRange(0, this.points.length * 1.5);
      this.previous = site;
    }
  }

  pick(caster: Raycaster) {
    const v = new Vector3();
    for (let i = 0; i < this.points.length; i++) {
      const point=this.points[i];
      project({...point,s:point.s+this.offset.value}, this.flat, v);
      this.projected.setXYZ(i, v.x, v.y, v.z);
    }
    this.pickMesh.geometry.setDrawRange(0, this.geometry.drawRange.count);
    this.pickMesh.geometry.boundingSphere = null;
    const hit = caster.intersectObject(this.pickMesh, false)[0];
    if (!hit) return;
    const k = 1 - this.flat,
      { x, y, z } = hit.point;
    const s = k ? (radius * Math.atan2(k * z, radius - k * y)) / k : z;
    const h =
      (2 * radius * y - k * (y * y + z * z)) /
      (radius + Math.hypot(radius - k * y, k * z));
    return { x, s: wrap(s+this.shift), h, distance: hit.distance };
  }
  dispose() {
    this.mesh.removeFromParent();
    this.pickMesh.geometry.dispose();
    this.pickMesh.material.dispose();
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Split even the moving chassis when a radial cut passes through it. */
export function carriage(shuttle:Shuttle) {
  const {x,y,z}=shuttle.centre;
  const sections:Section[]=[
    [x,y,z,54,10,86,'#122337'],
    [x,y+10,z,50,12,84,'#e73543'],
    [x,y+22,z-6,42,12,55,'#9fe5ff'],
    [x,y+34,z-8,44,4,47,'#ff3441'],
    [x,y+38,z-8,12,1,46,'#fff5df'],
    [x,y+22,z+31,30,2,7,'#ffffad'],
    [x,y+22,z-37,32,2,6,'#771834'],
  ];
  for(const p of shuttle.feet){
    sections.push([p.x,p.y-shoe,p.z,14,shoe,18,'#10192b']);
    sections.push([p.x,p.y,p.z,17,5,20,'#ffd54a']);
  }
  return sections;
}
