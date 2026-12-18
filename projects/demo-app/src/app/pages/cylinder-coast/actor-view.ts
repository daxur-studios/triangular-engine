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
import { Pedestrian } from './pedestrian';

export type Actor = Airplane | Pedestrian;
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
