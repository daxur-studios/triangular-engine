import { bindSkin, gaze, runFrame, walkFrame, type Gait } from './walk.ts';
import { skin } from './skin.ts';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { layout, type Point } from './layout.ts';
import { studio } from './studio.ts';

export type Parts = Record<string, T.BufferGeometry>;
export interface Options {
  girth: number;
  size: number;
  fur: string;
  tux: boolean;
  muzzle: boolean;
  running: boolean;
  gear: boolean;
}
const vector = (p: Point) => new T.Vector3(...p);

export function kitty(parts: Parts, { girth, size, fur, tux, muzzle, running, gear }: Options) {
  const root = new T.Group();
  const { width, height, middle, faceOrigin, legs } = layout(girth, running);
  const { paint, block, glass, blockers } = studio(size, tux, girth);
  const coat = paint(fur, 0, .028);
  const ivory = paint('#fff5e6');
  const eyes = paint('#fffaf1', 0, .12);
  const ink = paint('#181519', 0, .035);
  const wire = paint(tux ? '#eee2ce' : '#62483d');
  const orange = paint('#f68635', 0, .08);
  const metal = paint('#92877e', 0, .11);
  const dark = paint('#615852');
  const ball = new T.SphereGeometry(1, 56, 36);
  function put(g: T.BufferGeometry, m: T.Material, pos: Point, parent = root) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(...pos);
    parent.add(mesh);
    return mesh;
  }
  function oval(m: T.Material, pos: Point, radii: Point, parent = root) {
    const mesh = put(ball, m, pos, parent);
    mesh.scale.set(...radii);
    return mesh;
  }
  function box(m: T.Material, pos: Point, dimensions: Point, round: number, parent = root) {
    return put(new RoundedBoxGeometry(...dimensions, 5, round), m, pos, parent);
  }
  function curve(m: T.Material, radius: number, path: Point[], parent = root) {
    const line = new T.CatmullRomCurve3(path.map(vector));
    put(new T.TubeGeometry(line, 48, radius, 28), m, [0, 0, 0], parent);
    for (const p of [path[0], path[path.length - 1]]) oval(m, p, [radius, radius, radius], parent);
  }

  const body = parts['body' + Math.round(10 * girth)];
  const surface = put(skin(body, girth, running, gear), paint(fur, 1, .028), [0, middle, 0]);
  const deform = bindSkin(surface.geometry, middle, gear, legs);
  const boots: T.Group[] = [];
  const legShadows = new Map<T.Vector4, { index: number; weight: number }>();
  for (const z of [-96, -18, 46]) block(0, middle, z, Math.min(width, height) * .92);
  for (const [index, { bend, paw, front, side }] of legs.entries()) {
    legShadows.set(block(...bend, 23), { index, weight: .5 });
    legShadows.set(block(...paw, 24), { index, weight: 1 });
    if (!gear) continue;
    const boot = new T.Group();
    root.add(boot);
    boots.push(boot);
    const foot = put(parts.paw, ivory, paw, boot);
    foot.scale.set(.88, 1, .88);
    if (running) foot.rotation.x = side === 1 ? (front ? .48 : .92) : (front ? -.38 : .08);
    // The soft sole covers the loft pole and gives a flat contact patch.
    const sole = oval(dark, paw, [31, 7, 30], boot);
    sole.rotation.copy(foot.rotation);
    sole.translateY(-23);
  }
  const tail: Point[] = [[0, middle + 16, -169], [0, middle + 40, -229],
    [-3, middle + 119, -259], [0, middle + 162, -291], [5, middle + 172, -327], [8, middle + 164, -352]];
  const tailPivot = new T.Group();
  root.add(tailPivot);
  tailPivot.position.set(...tail[0]);
  curve(coat, 19, tail.map(p => vector(p).sub(tailPivot.position).toArray()), tailPivot);
  const pupils: { pivot: T.Group; side: number }[] = [];
  const forward = new T.Vector3(0, 0, 1);
  block(...tail[1], 20);

  const face = new T.Group();
  root.add(face);
  face.position.set(...faceOrigin);
  face.rotation.set(-.15, .19, 0, 'YXZ');
  const faceBlock = (point: Point, r: number) => {
    const p = vector(point).applyQuaternion(face.quaternion).add(face.position);
    block(p.x, p.y, p.z, r);
  };
  block(...faceOrigin, 96);
  for (const s of [-1, 1]) {
    const ear = put(parts.ear, paint(fur, 3, .023), [57*s, 56, 10], face);
    ear.scale.set(s * .84, .85, .81);
    ear.rotation.y = s * .13;
    faceBlock([59*s, 89, 1], 25);
    const eye: Point = [56*s, 13, 90];
    oval(eyes, eye, [33, 34, 33], face);
    faceBlock(eye, 33);
    const pivot = new T.Group();
    pivot.position.set(...eye);
    pivot.quaternion.setFromUnitVectors(forward, gaze(0, s, 0));
    face.add(pivot);
    pupils.push({ pivot, side: s });
    oval(ink, [0, 0, 32], [10.2, 10.4, 4.3], pivot);
    oval(eyes, [0, 3, 35.7], [1.25, 1.25, 1.25], pivot);
    if (muzzle) {
      oval(ivory, [13*s, -26, 99], [18, 19, 13], face).rotation.z = s*.36;
      faceBlock([13*s, -24, 99], 16);
    } else {
      curve(ink, 2.1, [[0, -18, 105], [0, -27, 103], [9*s, -33, 100], [17*s, -30, 100]], face);
    }
    for (const j of [0, 1]) {
      curve(wire, muzzle ? 1.55 : 2.35, [[36*s, -25-8*j, 85], [54*s, -25-13*j, 100], [84*s, -27-22*j, 109]], face);
      if (muzzle) curve(wire, 1.25, [[(29+j*10)*s, 56, 90-6*j], [(40+15*j)*s, 80-12*j, 100], [(60+15*j)*s, 97-19*j, 98]], face);
    }
  }
  const nose = new T.Shape();
  nose.moveTo(-12, 4);
  nose.bezierCurveTo(-12, 12, 12, 12, 12, 4);
  nose.bezierCurveTo(12, 1, 4, -8, 0, -8);
  nose.bezierCurveTo(-4, -8, -12, 1, -12, 4);
  put(new T.ExtrudeGeometry(nose, { depth: 3, bevelSegments: 6, bevelThickness: 4, bevelSize: 1 }),
    muzzle ? paint('#ed91a1') : ink, [0, -15, muzzle ? 109 : 103], face).scale.setScalar(.9);
  faceBlock([0, -15, 105], 10);

  if (gear) {
    const helmet = new T.Group();
    helmet.position.copy(face.position);
    helmet.position.y += 16;
    helmet.position.z += 29;
    helmet.rotation.x = -.42;
    helmet.scale.setScalar(.92 + Math.max(0, girth-1)*.27);
    root.add(helmet);
    put(parts.visor, glass, [0, 0, 0], helmet);
    // Gasket occupies the gap between the glass rim and the coat.
    put(new T.RingGeometry(87, 123, 128), dark, [0, 0, -111], helmet);
    put(new T.RingGeometry(87, 119, 128), dark, [0, 0, -119], helmet).rotation.y = Math.PI;
    for (const s of [-1, 1]) {
      const contact = new T.Vector3(s*103, 0, -110).applyQuaternion(helmet.quaternion).add(helmet.position);
      block(contact.x, contact.y, contact.z, 26);
    }
    for (const [z, r, t, m] of [[-108, 124, 12, metal], [-118, 117, 10, dark], [-101, 131, 4, dark]] as const) {
      put(new T.TorusGeometry(r, t, 36, 128), m, [0, 0, z], helmet);
    }
    const belt = put(new T.TorusGeometry(1, .055, 24, 128), orange, [0, middle, -58]);
    belt.scale.set(width+2, height+2, 228);
    const pack = middle + height + 42;
    for (const s of [-1, 1]) {
      const side = width+8;
      block(s*width*.9, middle+height*.41, -58, 23);
      const tank: Point = [s*42, pack, -82];
      put(parts.tank, orange, tank).rotation.x = Math.PI / 2;
      oval(orange, [s*42, pack, -12], [38, 38, 14]);
      block(...tank, 43);
      for (const [z, r, len, m] of [[-171, 34, 23, metal], [-187, 30, 11, dark], [-197, 32, 12, metal]] as const) {
        const nozzle = new T.CylinderGeometry(r, r, len, 64);
        put(nozzle, m, [s*42, pack, z]).rotation.x = Math.PI/2;
        put(new T.TorusGeometry(r-3, 3, 12, 64), m, [s*42, pack, z-len/2+1]);
      }
      box(metal, [s*83, pack, -89], [8, 32, 51], 4);
      for (const dz of [-81, -97]) box(dark, [s*87, pack, dz], [5, 17, 9], 2);
      for (const offset of [-1, 1]) {
        curve(metal, 7, [[s*49, pack-28, -58+offset*46], [s*width*.79, middle+height*.74, -58+offset*42],
          [s*width*.96, middle+height*.49, -58+offset*23], [s*side, middle+height*.41, -58]]);
      }
      box(orange, [s*side, middle+height*.3, -58], [16, 38, 23], 6);
      box(metal, [s*(side+6), middle+8, -58], [13, 30, 34], 5);
      box(dark, [s*(side+13), middle+8, -58], [3, 15, 18], 1.5);
      box(orange, [s*(side+15), middle+8, -58], [2, 10, 14], 1);
    }
  }
  root.scale.setScalar(size);
  // Keep the rigid fittings in the same moving frame as the upper skin.
  const fittings = root.children.filter(o => o !== surface && !boots.includes(o as T.Group))
    .map(o => ({ o, position: o.position.clone(), rotation: o.quaternion.clone() }));
  const lights = blockers().map(b => ({ b, rest: new T.Vector3(b.x, b.y, b.z), leg: legShadows.get(b) }));
  const pivot = new T.Vector3(0, middle, 0);
  const motion = new T.Matrix4();
  const rotation = new T.Quaternion();
  const point = new T.Vector3();
  function pose(phase: number | null, wobble = 1, eyes = .75, gait: Gait = 'walk') {
    const sample = gait === 'run' ? runFrame : walkFrame;
    const frame = phase === null || running ? null : sample(phase, girth, wobble, gear);
    motion.identity();
    rotation.identity();
    if (frame) {
      rotation.setFromEuler(new T.Euler(frame.pitch, frame.yaw, frame.roll, 'YXZ'));
      motion.makeRotationFromQuaternion(rotation);
      motion.setPosition(point.copy(pivot).applyQuaternion(rotation).negate().add(pivot).add(frame.shift));
    }
    deform(frame, motion, gait);
    for (const { o, position, rotation: rest } of fittings) {
      o.position.copy(position).applyMatrix4(motion);
      o.quaternion.multiplyQuaternions(rotation, rest);
    }
    if (frame) {
      tailPivot.rotateY(frame.tailYaw);
      tailPivot.rotateX(frame.tailPitch);
    }
    for (const { pivot, side } of pupils) {
      pivot.quaternion.setFromUnitVectors(forward, gaze(phase ?? 0, side, frame ? eyes : 0));
    }
    for (const [i, boot] of boots.entries()) {
      boot.rotation.x = frame?.ankle[i] ?? 0;
      point.set(...legs[i].paw);
      boot.position.copy(point).applyQuaternion(boot.quaternion).negate().add(point);
      if (frame) boot.position.add(frame.offsets[i]);
    }
    for (const { b, rest, leg } of lights) {
      point.copy(rest).applyMatrix4(motion);
      if (leg && frame) point.lerp(rest, leg.weight).addScaledVector(frame.offsets[leg.index], leg.weight);
      b.set(point.x, point.y, point.z, b.w);
    }
    return frame;
  }
  return Object.assign(root, { pose });
}
