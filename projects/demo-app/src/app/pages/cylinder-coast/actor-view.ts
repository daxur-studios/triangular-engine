import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Vector3,
} from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, uniform, varying } from 'three/tsl';
import { Coast, projectedPosition } from './coast';
import { wrap, local } from './dock';
import { halfWrap, radius } from './habitat';
import { lapStrip, lapStripOffset } from './lap-airspace';
import { Airplane, airfield, strip, stripWidth } from './airfield';
import { Boat } from './boat';
import { launches } from './waterway';
import { Pedestrian } from './pedestrian';

export type Actor = Airplane | Pedestrian | Boat;
export function actorSite(actor: Actor, x: number, y: number, z: number) {
  const scale = actor.scale;
  if (actor instanceof Airplane && actor.exercise === 'Lap')
    return local(actor.origin, x / scale, y / scale, z / scale);
  return actor instanceof Airplane
    ? local(actor.origin, (z - strip / 2) / scale, y / scale, -x / scale)
    : local(actor.origin, x / scale, y / scale, z / scale);
}

/** One deforming mesh. Triangles span continuous stations before clipping
 * both map lips, just like the rover. All coordinates below are in metres. */
export class ActorView {
  readonly root = new Group();
  private readonly g = new BufferGeometry();
  private readonly offsets = [uniform(0), uniform(0)];
  private readonly xyz = new Float32BufferAttribute(30000, 3);
  private readonly rgb = new Float32BufferAttribute(30000, 3);
  private readonly meshes: Mesh<BufferGeometry, MeshBasicNodeMaterial>[];
  private count = 0;
  private split = false;
  private station = 0;
  private stripOffset = 0;
  private drawingStrip = false;
  private drawingLap = false;
  private readonly tint = new Color();
  constructor(
    coast: Coast,
    readonly actor: Actor,
  ) {
    this.g.setAttribute('position', this.xyz);
    this.g.setAttribute('color', this.rgb);
    this.meshes = this.offsets.map((offset) => {
      const material = new MeshBasicNodeMaterial({
        vertexColors: true,
        side: DoubleSide,
      });
      material.outputNode = coast.weather.objectLight(offset);
      material.positionNode = projectedPosition(coast.bend, false, offset);
      material.maskNode = varying(attribute('position', 'vec3').z)
        .add(offset)
        .abs()
        .lessThanEqual(halfWrap);
      const mesh = new Mesh(this.g, material);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    });
  }
  private point(i: number) {
    return new Vector3().fromArray(this.actor.positions, 3 * i);
  }
  private vertex(p: Vector3) {
    const scale = this.actor.scale;
    const pivot = (radius - airfield.h) * scale;
    const along = lapStripOffset + (p.z - strip / 2) * lapStrip / strip;
    const { x, h, s } = this.drawingLap
      ? { x: airfield.x + p.x / scale, h: radius - Math.hypot(pivot, along) / scale + p.y / scale,
          s: airfield.s + radius * Math.atan2(along, pivot) }
      : this.drawingStrip
      ? local(airfield, (p.z - strip / 2) / scale, p.y / scale, -p.x / scale)
      : actorSite(this.actor, p.x, p.y, p.z);
    const delta = this.drawingLap
      ? this.stripOffset + (s - airfield.s)
      : this.drawingStrip
      ? s - airfield.s + this.stripOffset
      : s - this.station;
    this.xyz.setXYZ(this.count, x, h, delta);
    this.rgb.setXYZ(this.count++, this.tint.r, this.tint.g, this.tint.b);
    const v = this.offsets[0].value + delta;
    if (Math.abs(v) > halfWrap) {
      this.split = true;
      this.offsets[1].value =
        this.offsets[0].value - Math.sign(v) * 2 * halfWrap;
    }
  }
  private quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
    this.vertex(a);
    this.vertex(b);
    this.vertex(c);
    this.vertex(a);
    this.vertex(c);
    this.vertex(d);
  }
  private tube(a: Vector3, b: Vector3, r: number, color: string, n = 8) {
    const axis = b.clone().sub(a).normalize();
    const u = new Vector3(
      Math.abs(axis.x) < 0.9 ? 1 : 0,
      Math.abs(axis.x) < 0.9 ? 0 : 1,
      0,
    )
      .cross(axis)
      .normalize();
    const v = axis.clone().cross(u);
    const radial = (i: number) =>
      u
        .clone()
        .multiplyScalar(r * Math.cos((i * 2 * Math.PI) / n))
        .addScaledVector(v, r * Math.sin((i * 2 * Math.PI) / n));
    for (let i = 0; i < n; i++) {
      const p = radial(i),
        q = radial(i + 1);
      this.tint
        .set(color)
        .multiplyScalar(0.66 + (0.32 * p.y) / r + (0.15 * p.x) / r);
      this.quad(
        a.clone().add(p),
        a.clone().add(q),
        b.clone().add(q),
        b.clone().add(p),
      );
      for (const end of [a, b]) {
        this.vertex(end);
        this.vertex(end.clone().add(p));
        this.vertex(end.clone().add(q));
      }
    }
  }
  private boat(a: Boat) {
    const right = this.point(1).sub(this.point(0)).normalize();
    const up = this.point(2).sub(this.point(0)).normalize();
    const bow = this.point(4).sub(this.point(0)).normalize();
    const at = (x: number, y: number, z: number) =>
      new Vector3(a.x, a.y, a.z)
        .addScaledVector(right, x)
        .addScaledVector(up, y)
        .addScaledVector(bow, z);
    const box = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
      paint: string,
    ) => {
      const corners = Array.from({ length: 8 }, (_, i) =>
        at(
          x + (i & 1 ? w : -w) / 2,
          y + (i & 2 ? h : -h) / 2,
          z + (i & 4 ? l : -l) / 2,
        ),
      );
      for (const [i, j, k, m, light] of [
        [0, 4, 6, 2, 0.9],
        [1, 3, 7, 5, 0.72],
        [0, 1, 5, 4, 0.42],
        [2, 6, 7, 3, 1],
        [0, 2, 3, 1, 0.64],
        [4, 5, 7, 6, 0.85],
      ]) {
        this.tint.set(paint).multiplyScalar(light);
        this.quad(corners[i], corners[j], corners[k], corners[m]);
      }
    };
    // Deck, gunwales, cabin glass, roof, antenna and safety ring.
    box(0, 0, 0, 2.2, 0.78, 4.8, '#123853');
    box(0, 0.21, 0, 2.22, 0.14, 4.82, '#f5662c');
    box(0, 0.39, 0, 2.22, 0.08, 4.82, '#fff4cf');
    for (let i = -5; i <= 5; i++)
      box(i * 0.18, 0.43, 0, 0.17, 0.025, 4.48, '#c78a51');
    box(0, 0.76, 0.46, 1.65, 0.68, 2.12, '#ffe5be');
    box(0, 1.36, 0.46, 1.62, 0.57, 2.06, '#174664');
    for (const x of [-0.8, 0.8]) {
      for (const z of [-0.54, 0.4, 1.46])
        box(x, 1.36, z, 0.09, 0.58, 0.1, '#fff3db');
      for (const z of [-1.62, -0.2, 1.32])
        this.tube(at(x * 1.4, 0.04, z), at(x * 1.4, 0.42, z), 0.115, '#293744');
    }
    box(0, 1.7, 0.46, 1.95, 0.15, 2.36, '#ff6b21');
    box(0, 1.81, 0.46, 1.6, 0.08, 2, '#fff3db');
    this.tube(at(0, 1.8, 0.26), at(0, 2.46, 0.26), 0.04, '#19324a');
    this.tube(at(0, 2.46, 0.26), at(0, 2.62, 0.26), 0.105, '#ffbd38');
    const ring = (i: number) =>
      at(
        0.28 * Math.cos((i * Math.PI) / 8),
        0.84 + 0.28 * Math.sin((i * Math.PI) / 8),
        -0.68,
      );
    for (let i = 0; i < 16; i++)
      this.tube(ring(i), ring(i + 1), 0.067, i % 4 ? '#ff5420' : '#ffffff', 5);
    for (const x of [-0.98, 0.98]) {
      for (const z of [-2.2, -0.7, 1.7, 2.2])
        this.tube(at(x, 0.43, z), at(x, 0.79, z), 0.03, '#e2eced');
      this.tube(at(x, 0.79, -2.2), at(x, 0.79, 2.2), 0.035, '#e2eced');
    }
    this.tube(at(-0.98, 0.79, -2.2), at(0.98, 0.79, -2.2), 0.035, '#e2eced');

    // Shore markers stay fixed in the chart, including when the hull turns.
    const r = radius * a.scale;
    const water = (x: number, h: number, s: number) => {
      const angle = (s - a.origin.s)/radius;
      return new Vector3((x-a.origin.x)*a.scale,
        r-(r-h)*Math.cos(angle), (r-h)*Math.sin(angle));
    };
    for (const site of Object.values(launches)) {
      if (Math.hypot(site.x-a.axial,site.s-a.station)*a.scale>160) continue;
      for (const side of [-1,1]) {
        const s = site.s + side*7/a.scale;
        const post = (h:number) => water(site.x,h,s);
        this.tube(post(-0.3),post(1.2),0.16,'#24405a');
        this.tube(post(1.2),post(1.5),0.17,'#fff9d8');
        this.tube(post(1.5),post(1.85),0.17,side>0?'#ff5420':'#12da98');
      }
    }
    // A fixed lattice of tracers, each advancing with the local water.
    this.tint.set('#c2f4ef');
    for (let i=-6;i<=6;i++) for (let j=-6;j<=6;j++) {
      const u = Math.floor(a.axial*a.scale/4)+i;
      const v = Math.floor(a.station*a.scale/4)+j;
      const seed = Math.sin(u*71+v*19)*192;
      const x = (u*4+seed%1.8)/a.scale, s = (v*4+seed%2.3)/a.scale;
      if (a.shore.bed(x,s)*a.scale > -0.5) continue;
      const flow = a.river.sample(x,s);
      const t = (a.step/60+Math.abs(seed))%2-1;
      const corner = (side:number, dt:number) => water(
        x+((t+dt)*flow.x+dt*0.7)/a.scale,0.055,
        s+((t+dt)*flow.s+side)/a.scale);
      this.quad(corner(0,0),corner(0.04,0),corner(0.04,0.38),corner(0,0.38));
    }
  }
  private walker(a: Pedestrian) {
    const at = (i: number) => this.point(i);
    const midpoint = (i: number) => at(i).lerp(at(i + 1), 0.5);
    const bottom = at(0).lerp(at(5), 0.5),
      top = at(2).lerp(at(7), 0.5);
    const up = top.clone().sub(bottom).normalize(),
      head = at(a.body.head);
    this.tube(bottom, top, 0.197, '#ff7727', 12);
    this.tube(
      head.clone().addScaledVector(up, -0.144),
      head.clone().addScaledVector(up, 0.14),
      0.16,
      '#f4f9ff',
      12,
    );
    this.tube(
      head.clone().addScaledVector(up, -0.05),
      head.clone().addScaledVector(up, 0.064),
      0.166,
      '#1a445b',
      12,
    );
    for (let i = 0; i < 2; i++) {
      const arm = a.body.armHinges[i];
      this.tube(midpoint(arm.shoulder), midpoint(arm.elbow), 0.074, '#fff1cc');
      this.tube(midpoint(arm.elbow), at(a.body.hands[i]), 0.068, '#f08544');
      // Walker exposes the hinge numbers. Two three-node frames per hinge.
      const joint = (id: number) => midpoint(a.body.feet[7] + 1 + 6 * id);
      const knee = joint(a.body.knees[i]),
        ankle = joint(a.body.ankles[i]);
      this.tube(joint(a.body.hips[i]), knee, 0.091, '#274262');
      this.tube(knee, ankle, 0.079, '#efe5cc');
      this.tube(
        midpoint(a.body.feet[i * 4]),
        midpoint(a.body.feet[i * 4 + 2]),
        0.061,
        '#182536',
      );
    }
  }
  private airplane(a: Airplane) {
    const mark = (
      x: number,
      z: number,
      w: number,
      d: number,
      y: number,
      color: string,
    ) => {
      this.tint.set(color);
      const count = this.drawingLap ? Math.ceil(d / 40) : 1;
      for (let i = 0; i < count; i++) {
        const lo = z - d / 2 + d * i / count, hi = z - d / 2 + d * (i + 1) / count;
        this.quad(
          new Vector3(x - w / 2, y, lo), new Vector3(x + w / 2, y, lo),
          new Vector3(x + w / 2, y, hi), new Vector3(x - w / 2, y, hi),
        );
      }
    };
    this.drawingStrip = true;
    this.drawingLap = a.exercise === 'Lap';
    mark(0, strip / 2, stripWidth, strip, 0, '#354757');
    for (const side of [-1, 1]) {
      mark(56 * side, strip / 2, 1.5, strip, 0.012, '#ffb139');
      mark(22 * side, strip / 2, 0.55, strip, 0.014, '#c7dce1');
      for (let i = 0; i < 6; i++)
        for (const z of [36, strip - 36])
          mark((4 + i * 3) * side, z, 1.6, 40, 0.014, '#faf6dc');
    }
    for (let z = 80; z < strip - 60; z += 36)
      mark(0, z, 1.1, 18, 0.022, '#f8fbf6');
    // The elevated strip drops away to the landscape at both edges.
    this.tint.set('#263b4f');
    if (!this.drawingLap) for (const side of [-1, 1]) {
      const x = (side * stripWidth) / 2;
      this.quad(
        new Vector3(x, 0, 0),
        new Vector3(x, 0, strip),
        new Vector3(x, -airfield.h * a.scale, strip),
        new Vector3(x, -airfield.h * a.scale, 0),
      );
    }
    this.drawingStrip = this.drawingLap = false;
    const pts = a.craft.nodes.map((_, i) => this.point(i));
    const paint = pts.map(() => '#dfebf3');
    for (const t of a.craft.tree)
      for (const i of t.nodeOf) {
        const x = Math.abs(a.craft.nodes[i].x);
        paint[i] =
          t.type === 'wheel'
            ? '#152232'
            : t.id === 'fin' || x > 11
              ? '#ff631c'
              : t.id === 'nose'
                ? '#54ddee'
                : t.type === 'wing'
                  ? '#f7f4da'
                  : '#577488';
      }
    const face = (i: number, j: number, k: number) => {
      const p = pts[i],
        q = pts[j],
        r = pts[k];
      const n = q.clone().sub(p).cross(r.clone().sub(p)).normalize();
      this.tint
        .set(paint[i])
        .multiplyScalar(0.55 + 0.44 * Math.abs(n.y) + 0.15 * n.x);
      this.vertex(p);
      this.vertex(q);
      this.vertex(r);
      this.tint.set('#223341');
      if (a.clearance < 80) {
        const heights = [p, q, r].map((v) => a.ground.height(v.x, v.z));
        if (Math.max(...heights) - Math.min(...heights) < 4)
          for (const [i, v] of [p, q, r].entries())
            this.vertex(new Vector3(v.x, heights[i] + 0.055, v.z));
      }
    };
    for (const {
      nodes: [i, j, k],
    } of a.craft.hull)
      face(i, j, k);
    for (const [i, j, k, l] of a.craft.quads) {
      face(i, j, k);
      face(i, k, l);
    }
    // Follow the loaded suspension. Wheel axes rotate with the live bogies.
    const partCentre = (id: string) => {
      const nodes = a.craft.tree.find((t) => t.id === id)!.nodeOf;
      return nodes
        .reduce((sum, i) => sum.add(pts[i]), new Vector3())
        .multiplyScalar(1 / nodes.length);
    };
    for (const id of ['main', 'aft']) {
      const left = partCentre(id + 'WheelL'),
        right = partCentre(id + 'WheelR');
      const axle = right.clone().sub(left).normalize();
      const mount = partCentre(id + 'Bracket');
      this.tube(left, right, 0.085, '#aebcc8');
      this.tube(mount, left.clone().lerp(right, 0.5), 0.11, '#303e53');
      for (const hub of [left, right]) {
        this.tube(
          hub.clone().addScaledVector(axle, -0.15),
          hub.clone().addScaledVector(axle, 0.15),
          0.6,
          '#142031',
          14,
        );
        this.tube(
          hub.clone().addScaledVector(axle, -0.16),
          hub.clone().addScaledVector(axle, 0.16),
          0.31,
          '#93b4c9',
          10,
        );
      }
    }
    // The open trusses have no hull. Use their live centre lines.
    for (const part of a.craft.tree) {
      if (part.type !== 'truss') continue;
      const ids = part.nodeOf;
      const middle = (ring: number[]) =>
        ring
          .reduce((s, i) => s.add(pts[i]), new Vector3())
          .multiplyScalar(1 / ring.length);
      for (let i = 4; i < ids.length; i += 4)
        this.tube(
          middle(ids.slice(i - 4, i)),
          middle(ids.slice(i, i + 4)),
          0.42,
          part.id === 'tail' ? '#ed672b' : '#80afcc',
        );
    }
  }
  update(shift: number) {
    const a = this.actor;
    this.station = a.origin.s;
    const centre = (this.offsets[0].value = wrap(this.station - shift));
    // The strip stays attached to the original shore as the plane changes basis.
    const distance = wrap(airfield.s - this.station);
    this.stripOffset =
      Math.abs(distance) < halfWrap / 2
        ? distance
        : wrap(airfield.s - shift) - centre;
    this.count = 0;
    this.split = false;
    if (a instanceof Airplane) this.airplane(a);
    else if (a instanceof Boat) this.boat(a);
    else this.walker(a);
    if (this.count > this.xyz.count)
      throw Error('Actor vertex capacity exceeded');
    this.g.setDrawRange(0, this.count);
    for (const attr of [this.xyz, this.rgb]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * 3);
      attr.needsUpdate = true;
    }
    this.meshes[1].visible = this.split;
  }
  dispose() {
    this.root.removeFromParent();
    this.g.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
    this.actor.dispose();
  }
}
