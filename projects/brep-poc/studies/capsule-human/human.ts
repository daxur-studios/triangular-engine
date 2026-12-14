import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Group,
  LatheGeometry,
  Mesh,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clay, eyelid, shadows } from './clay.ts';
import { hinge, idle } from './idle.ts';
import { bend, bootContact, motion, type Action } from './action.ts';
import type { parts } from './parts.ts';

export type Data = Record<keyof typeof parts, [string, string, string]>;
export type Style = 'shaggy' | 'pigtails';
export type Profile = 'capsule' | 'neck';
type P = [number, number, number];
const pi = Math.PI;
const skin = '#ffb889',
  suit = '#fff2e2',
  trim = '#635452',
  sole = '#86746d',
  orange = '#fa8434';
const vector = (p: P) => new Vector3(...p);

export function solid([points, normals, index]: Data['neck']) {
  const decode = (s: string) =>
    Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  return new BufferGeometry()
    .setAttribute(
      'position',
      new BufferAttribute(new Float32Array(decode(points)), 3),
    )
    .setAttribute(
      'normal',
      new BufferAttribute(new Float32Array(decode(normals)), 3),
    )
    .setIndex(new BufferAttribute(new Uint32Array(decode(index)), 1))
    .rotateX(-pi / 2);
}

// Refine the loft locally. Whether an edge splits depends only on its endpoints,
// so adjacent triangles always share the same samples, including at the boundary.
function face(part: Data['neck']) {
  const geometry = solid(part);
  const positions = Array.from(geometry.getAttribute('position').array);
  const normals = Array.from(geometry.getAttribute('normal').array);
  const indices: number[] = [];
  const midpoints = new Map<string, number>();
  function split(a: number, b: number, c: number) {
    let longest = 0.45;
    let start = -1;
    for (let edge = 0; edge < 3; edge++) {
      const i = 3 * a,
        j = 3 * b;
      const x = (positions[i] + positions[j]) / 2;
      const y = (positions[i + 1] + positions[j + 1]) / 2;
      const z = (positions[i + 2] + positions[j + 2]) / 2;
      const length = Math.hypot(
        positions[i] - x,
        positions[i + 1] - y,
        positions[i + 2] - z,
      );
      if (z > 45 && length > longest && Math.hypot(x, y - 349) < 11 + length) {
        longest = length;
        start = edge;
      }
      [a, b, c] = [b, c, a];
    }
    if (start === -1) {
      indices.push(a, b, c);
      return;
    }
    if (start === 1) [a, b, c] = [b, c, a];
    if (start === 2) [a, b, c] = [c, a, b];
    const key = a < b ? a + ':' + b : b + ':' + a;
    let m = midpoints.get(key);
    if (m === undefined) {
      m = positions.length / 3;
      midpoints.set(key, m);
      for (let k = 0; k < 3; k++) {
        positions.push((positions[3 * a + k] + positions[3 * b + k]) / 2);
        normals.push((normals[3 * a + k] + normals[3 * b + k]) / 2);
      }
    }
    split(a, m, c);
    split(m, b, c);
  }
  const index = geometry.getIndex()!.array;
  for (let i = 0; i < index.length; i += 3)
    split(index[i], index[i + 1], index[i + 2]);

  // A longer bridge and a short, round underside. Height and slope both fade
  // to zero at the cheek. Transform the loft normals by the same displacement.
  geometry.setAttribute(
    'shadowNormal',
    new BufferAttribute(new Float32Array(normals), 3),
  );
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i],
      y = positions[i + 1] - 349;
    const w = 8.4,
      h = y > 0 ? 10 : 6.6;
    const t = 1 - (x / w) ** 2 - (y / h) ** 2;
    if (positions[i + 2] < 45 || t <= 0) continue;
    const rise = 2.3;
    positions[i + 2] += rise * t ** 3;
    const slope = 6 * rise * t * t * normals[i + 2];
    normals[i] += (slope * x) / (w * w);
    normals[i + 1] += (slope * y) / (h * h);
  }
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array(normals), 3),
  );
  geometry.setIndex(indices);
  geometry.normalizeNormals();
  return geometry;
}

function ear() {
  const g = new SphereGeometry(1, 48, 36);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const hollow = Math.max(0, z) ** 9;
    p.setXYZ(i, 11.5 * x * (1 + 0.12 * y), 13 * y, 5.2 * z - 2 * hollow);
  }
  g.computeVertexNormals();
  return g;
}

export function human(data: Data, style: Style, profile: Profile) {
  const root = new Group();
  const chest = hinge(root, 0, 159, 0);
  const head = hinge(chest.group, 0, 292, 0);
  type Joint = ReturnType<typeof hinge>;
  const limbs: ((
    action: ReturnType<typeof motion> | undefined,
    breath: number,
    sway: number,
  ) => void)[] = [];
  const eyes: {
    s: number;
    lid: ReturnType<typeof eyelid>;
    gaze: Joint;
    lashes: Joint;
  }[] = [];
  const tufts: { tuft: Joint; side: number; weight: number }[] = [];
  let parent = chest.group;
  const blocks: { parent: Group; p: Vector4 }[] = [];
  const block = (p: P, r: number) =>
    blocks.push({ parent, p: new Vector4(...p, r) });
  const hair = style === 'shaggy' ? '#473737' : '#eb762c';
  const dark = style === 'shaggy' ? '#392d2b' : '#b94d23';
  const paints = new Map<string, ReturnType<typeof clay>>();
  type Paint = ReturnType<typeof clay>;
  function paint(g: BufferGeometry, col: string, gloss: number) {
    const smoothShadow = g.hasAttribute('shadowNormal');
    const key = col + gloss + smoothShadow;
    if (!paints.has(key)) paints.set(key, clay(col, gloss, smoothShadow));
    return paints.get(key)!;
  }
  function add(
    g: BufferGeometry,
    col: string | Paint,
    p: P = [0, 0, 0],
    gloss = 0.025,
  ) {
    const mesh = new Mesh(
      g,
      typeof col === 'string' ? paint(g, col, gloss) : col,
    );
    mesh.position.set(...p);
    parent.add(mesh);
    return mesh;
  }
  function oval(
    col: string | Paint,
    p: P,
    x: number,
    y = x,
    z = x,
    gloss = 0.025,
  ) {
    const mesh = add(new SphereGeometry(1, 36, 24), col, p, gloss);
    mesh.scale.set(x, y, z);
    return mesh;
  }
  function box(col: string, p: P, w: number, h: number, d: number, r: number) {
    return add(new RoundedBoxGeometry(w, h, d, 5, r), col, p);
  }
  function tube(col: string, r: number, ...points: P[]) {
    const start = oval(col, points[0], r);
    const cap = oval(col, points.at(-1)!, r);
    const stem = add(
      new TubeGeometry(
        new CatmullRomCurve3(points.map(vector)),
        32,
        r,
        18,
        false,
      ),
      col,
    );
    return Object.assign(stem, { start, cap });
  }
  // Radius and height pairs in the local vertical section.
  function turned(col: string, p: P, rows: number[][]) {
    return add(
      new LatheGeometry(
        rows.map(([r, h]) => new Vector2(r, h)),
        72,
      ),
      col,
      p,
    );
  }
  function band(col: string, p: P, r: number, h: number, b = 3) {
    return turned(col, p, [
      [0, -h],
      [r - b, -h],
      [r - b * 0.3, -h + b * 0.3],
      [r, -h + b],
      [r, h - b],
      [r - b * 0.3, h - b * 0.3],
      [r - b, h],
      [0, h],
    ]);
  }

  const torso = add(solid(data.suit), suit);
  torso.name = 'suit';
  block([0, 208, 0], 58);
  block([0, 253, 0], 46);
  turned(
    trim,
    [0, 282, 0],
    [
      [32, -9],
      [60, -9],
      [63, -8],
      [65, -5],
      [65, 5],
      [64, 8],
      [61, 10],
      [51, 10],
      [49, 8],
      [48, 4],
      [48, -2],
      [32, -9],
    ],
  );
  band('#403332', [0, 285, 0], 51, 3, 1);
  for (let j = 0; j < 14; j++) {
    const a = (j * 2 * pi) / 14;
    block([55 * Math.sin(a), 282, 55 * Math.cos(a)], 11);
  }
  const badge = band(orange, [17, 239, 58], 13, 3, 2);
  badge.rotation.x = pi / 2;
  block([17, 239, 58], 9);
  box('#e97b36', [0, 222, -81], 118, 137, 79, 30);
  box(trim, [0, 187, -81], 122, 74, 83, 30).scale.y = 0.18;
  block([0, 227, -82], 45);
  const boot = solid(data.boot);
  for (const s of [-1, 1]) {
    parent = chest.group;
    box('#ac9383', [s * 59, 228, -83], 10, 43, 38, 5);
    box(trim, [s * 64, 236, -83], 6, 12, 21, 3);
    box(trim, [s * 64, 222, -83], 5, 5, 14, 2);
    band(sole, [s * 31, 153, -82], 19, 9);
    turned(
      '#ac9587',
      [s * 31, 139, -82],
      [
        [0, -6],
        [23, -6],
        [24, -4],
        [23, -1],
        [16, 10],
        [0, 10],
      ],
    );
    band(trim, [s * 56, 247, 0], 25, 8, 5).rotation.z = pi / 2;
    const arm = hinge(chest.group, s * 60, 247, 0);
    const elbow = hinge(arm.group, s * 81, 211, 3);
    const wrist = hinge(elbow.group, s * 86, 171, 9);
    const palm = hinge(wrist.group, s * 86, 171, 9);
    parent = arm.group;
    const sleeve = tube(
      suit,
      12.4,
      [s * 60, 247, 0],
      [s * 72, 234, 1],
      [s * 82, 204, 4],
      [s * 86, 171, 9],
    );
    const flex = bend(sleeve.geometry, 228, 194);
    // The end cap moves with the cuff.
    elbow.group.add(sleeve.cap);
    block([s * 64, 245, 0], 17);
    block([s * 80, 208, 4], 12);
    parent = elbow.group;
    band(trim, [s * 86, 172, 9], 16, 8).rotation.x = -0.16;
    parent = palm.group;
    const glove = oval('#534544', [s * 87, 154, 12], 13, 18, 18);
    glove.rotation.x = -0.13;
    glove.name = 'glove';
    const fingers: Joint[] = [];
    for (let i = 0; i < 4; i++) {
      const z = 1 + i * 7.6,
        y = [130, 125, 124, 128][i];
      const finger = hinge(palm.group, s * 89, 142, z);
      fingers.push(finger);
      parent = finger.group;
      tube(
        '#534544',
        4.9,
        [s * 90, 150, z],
        [s * 89, 136, z + 1],
        [s * 83, y, z + 3],
      );
    }
    parent = palm.group;
    tube(
      '#534544',
      6.1,
      [s * 82, 159, 22],
      [s * 77, 151, 27],
      [s * 74, 141, 26],
    );
    block([s * 87, 153, 12], 14);
    parent = root;
    const ankle = hinge(root, s * 47, 54, 0);
    const shin = tube(
      '#483c3c',
      10.6,
      [s * 22, 166, 0],
      [s * 34, 110, -4],
      [s * 46, 54, 0],
    );
    shin.name = 'leg';
    const step = bend(shin.geometry, 166, 54, chest.group);
    ankle.group.add(shin.cap);
    chest.group.add(shin.start);
    parent = chest.group;
    block([s * 26, 147, 0], 10);
    parent = ankle.group;
    const shoe = new Group();
    shoe.position.x = s * 47;
    shoe.rotation.y = s * 0.15;
    const plant = bootContact(shoe);
    parent.add(shoe);
    shoe.add(add(boot, suit));
    shoe.add(band(suit, [0, 60, 0], 23, 10, 4));
    const outsole = band(sole, [0, 6, 13], 39, 6, 3);
    outsole.scale.z = 1.29;
    shoe.add(outsole);
    outsole.name = 'sole';
    block([s * 48, 24, 13], 25);
    block([s * 46, 58, 0], 18);
    limbs.push((a, breath, sway) => {
      const leg = a?.legs(s);
      const wave = s < 0 && a ? a.hello : 0;
      arm.turn(
        0.021 * breath + (leg?.swing ?? 0) - 0.22 * wave,
        0,
        s * (0.026 * breath + 1.11 * wave + 1.79 * (a?.air ?? 0)) - sway,
      );
      elbow.turn(
        leg?.elbow ?? -0.55 * Math.abs(leg?.swing ?? 0),
        0,
        s * (1.16 * wave + 0.1 * (a?.wiggle ?? 0)),
      );
      flex(!!a, elbow.group);
      wrist.turn(0, 0, s * (0.22 * wave + 0.34 * (a?.wiggle ?? 0)));
      palm.turn(0, s * 1.45 * wave, 0);
      fingers.forEach((finger, i) =>
        finger.turn(-0.17 * (i - 1.5) * wave, 0, 0),
      );
      ankle.turn(leg?.toe ?? 0, 0, 0);
      ankle.group.position.z += leg?.z ?? 0;
      ankle.group.position.y += leg?.rise ?? 0;
      if (a?.floor) plant(ankle.group, a.floor, leg?.support === undefined ? undefined : leg);
      step(!!a, ankle.group, leg?.knee, a ? a.bob + a.bounce : 0, leg?.flexion);
    });
  }

  parent = head.group;
  add(face(data[profile]), skin, [0, 0, 0], 0.014).name = 'head';
  const pinna = ear();
  block([0, 380, 0], 60);
  block([0, profile === 'neck' ? 343 : 334, 0], profile === 'neck' ? 49 : 56);
  for (const s of [-1, 1]) {
    const eye: P = [s * 35, 370 + s * 3.2, 51];
    const lid = eyelid(vector(eye), skin);
    const globe = oval(clay('#fff8ed', 0.047, false, lid), eye, 28.2, 28.8, 27);
    globe.name = 'eye';
    block([s * 38, eye[1], 59], 24);
    const gaze = hinge(head.group, ...eye);
    const lashes = hinge(head.group, ...eye);
    eyes.push({ s, lid, gaze, lashes });
    parent = gaze.group;
    const pupil: P = [s * 35 + 4.5, 371 + s * 3.2, 76.4];
    const iris = oval(
      clay('#352c2c', 0.054, false, lid, true),
      pupil,
      8.8,
      9.1,
      3.5,
    );
    iris.rotation.y = 0.16;
    oval(
      clay('#fff3da', 0.025, false, lid, true),
      [pupil[0] + 2, pupil[1] + 3, 79.05],
      1.6,
      1.6,
      0.8,
    );
    parent = head.group;
    const lobe = add(pinna, skin, [s * 60, 354, 9], 0.014);
    lobe.name = 'ear';
    // Mirror the sweep so the front edge sits inside the temple on both sides.
    lobe.rotation.y = (s * Math.PI) / 4;
    tube(dark, 2.25, [s * 21, 404, 56], [s * 32, 409, 50], [s * 43, 407, 42]);
    if (style === 'pigtails') {
      parent = lashes.group;
      for (let i = 0; i < 3; i++)
        tube(
          '#563328',
          1.55,
          [s * (61 - i * 3), eye[1] + 8 + i * 5, 56],
          [s * (68 - i * 3), eye[1] + 11 + i * 6, 56],
          [s * (70 - i * 3), eye[1] + 15 + i * 6, 55],
        );
      parent = head.group;
    }
  }
  const mouth = new Group();
  head.group.add(mouth);
  parent = mouth;
  tube(
    style === 'shaggy' ? '#542e27' : '#9f4035',
    2.2,
    [-15, 335, 58.8],
    [-10, 331, 60.1],
    [0, 329, 61],
    [10, 331, 60.1],
    [16, 336, 58.6],
  ).name = 'smile';
  parent = head.group;
  const laugh = oval('#492426', [0, 330, 58.8], 14, 9, 3.9);
  const tongue = oval('#f58975', [0, 326, 61.7], 8, 3, 1.2);
  laugh.visible = tongue.visible = false;

  // Sweep each lock along its own arc, keeping a plump root and a soft point.
  function lock(col: string, r: number, ...path: P[]) {
    sweep(col, r, path, false);
  }
  function sweep(col: string, r: number, path: P[], curl: boolean) {
    const line = new CatmullRomCurve3(path.map(vector));
    const shaggy = style === 'shaggy';
    const steps = shaggy || curl ? 56 : 28;
    const geo = new TubeGeometry(line, steps, 1, 18, false);
    const pos = geo.getAttribute('position');
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        c = line.getPointAt(t);
      const arc = Math.max(0.0001, Math.sin(pi * Math.pow(t, 0.75)));
      const taper = arc ** (shaggy ? 0.68 : 0.5) * (1.1 - 0.28 * t);
      // Round the last few millimetres of the free ends without inflating the roots.
      const radius = curl
        ? r * Math.sqrt(1 - (2 * t - 1) ** 6) * (0.84 + 0.17 * Math.sin(pi * t))
        : shaggy
          ? r * Math.sqrt(taper ** 2 + 1.8 * t ** 9 * (1 - t))
          : r * taper;
      for (let j = 0; j <= 18; j++) {
        const k = i * 19 + j;
        const v = new Vector3()
          .fromBufferAttribute(pos, k)
          .sub(c)
          .multiplyScalar(radius)
          .add(c);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    if (curl) {
      // The first and last vertices of each ring share a position. Keep
      // the highlight continuous where the tube's texture coordinates wrap.
      const normals = geo.getAttribute('normal');
      const a = new Vector3(),
        b = new Vector3();
      for (let i = 0; i <= steps; i++) {
        const k = i * 19;
        a.fromBufferAttribute(normals, k)
          .add(b.fromBufferAttribute(normals, k + 18))
          .normalize();
        normals.setXYZ(k, a.x, a.y, a.z);
        normals.setXYZ(k + 18, a.x, a.y, a.z);
      }
    }
    // Only the free tufts move. Keep the scalp, sideburns and elastics anchored.
    if (shaggy && path[0][1] >= 449) {
      const tuft = hinge(head.group, ...path[0]);
      parent = tuft.group;
      tufts.push({ tuft, side: 0, weight: path.at(-1)![1] > 450 ? 1 : 0.36 });
    }
    add(geo, col, [0, 0, 0], shaggy || curl ? 0.044 : 0.025).name = 'lock';
    block(line.getPointAt(0.55).toArray(), r * 0.96);
    if (curl) block(line.getPointAt(0.83).toArray(), r * 0.81);
    if (shaggy) parent = head.group;
  }
  if (style === 'shaggy') {
    oval(dark, [0, 412, -10], 69, 61, 65);
    oval(dark, [0, 382, -32], 63, 60, 42);
    // Follow the head from the nape to the temples. Leave a notch behind
    // each ear and let successive layers lift away from the layer below.
    const polar = (angle: number, r: number, y: number): P => [
      r * Math.sin(angle),
      y,
      -r * Math.cos(angle) - 5,
    ];
    const chestnut = '#4c3a37';
    for (let i = -5; i <= 5; i++) {
      const a = i * 0.29;
      const side = Math.abs(i) / 5;
      const wave = Math.sin(2.4 * i + 0.5);
      const bend = 0.12 * Math.cos(1.6 * i);
      lock(
        i % 3 ? hair : chestnut,
        15 + wave,
        polar(a - 0.13, 48, 401),
        polar(a - 0.05, 69, 380),
        polar(a, 72 + 3 * wave, 346 + 19 * side ** 3),
        polar(a + bend, 62 + 4 * side, 314 + 7 * wave + 35 * side ** 3),
      );
      lock(
        i % 3 === 1 ? chestnut : hair,
        16 - wave,
        polar(a + 0.26, 45, 436),
        polar(a + 0.1, 75, 412),
        polar(a - 0.06, 81 + 3 * wave, 380 + 5 * wave),
        polar(
          a - 0.1 + bend,
          84 + 6 * wave,
          344 + 9 * Math.cos(i * 4) + 18 * side ** 3,
        ),
      );
      lock(
        i % 4 ? hair : chestnut,
        17 + wave,
        [7, 460, -6],
        polar(a - 0.23, 52, 450 + 5 * wave),
        polar(a + bend, 80, 421 + 7 * wave),
        polar(a + 0.14 + bend, 94 + 9 * wave, 382 + 15 * wave + 11 * side),
      );
    }
    // Sideburns tuck just in front of the ears. A second, kicked-out
    // lock breaks up the silhouette on each side at a different height.
    for (const s of [-1, 1]) {
      lock(
        hair,
        12,
        [s * 45, 439, 18],
        [s * 64, 407, 21],
        [s * 67, 378, 23],
        [s * 63, 351 + s * 4, 25],
      );
      lock(
        hair,
        14,
        [s * 49, 435, 9],
        [s * 77, 410, 11],
        [s * 84, 384, 9],
        [s * 88, 364 + s * 7, 2],
      );
      lock(
        chestnut,
        15,
        [s * 28, 452, 19],
        [s * 56, 436, 28],
        [s * 82, 405, 24],
        [s * (95 - s * 6), 387 + s * 8, 10],
      );
    }

    // A small off-centre whorl, with two flicks rising above the crown.
    lock(hair, 14, [9, 451, -3], [14, 474, -9], [31, 488, -15], [54, 488, -26]);
    lock(
      hair,
      16,
      [2, 449, -2],
      [-22, 469, -20],
      [-54, 471, -28],
      [-83, 452, -36],
    );
    lock(chestnut, 14, [8, 452, 1], [-3, 479, 9], [-21, 492, 9], [-39, 495, 3]);
    lock(hair, 13, [9, 450, -4], [24, 477, 2], [25, 496, 4], [16, 508, 3]);
    lock(hair, 15, [11, 455, 12], [42, 465, 18], [71, 458, 10], [94, 440, -4]);
    lock(
      hair,
      14,
      [10, 457, 16],
      [-23, 465, 25],
      [-57, 466, 20],
      [-81, 477, 7],
    );

    // Sweep the fringe across the forehead. The short forelock sits
    // over the part and the two longer pieces fan out to the left.
    lock(
      hair,
      16,
      [4, 449, 22],
      [-42, 439, 34],
      [-79, 416, 29],
      [-104, 414, 12],
    );
    lock(
      chestnut,
      16,
      [13, 452, 26],
      [48, 447, 39],
      [79, 428, 27],
      [97, 399, 18],
    );
    lock(
      hair,
      17,
      [-3, 453, 30],
      [-33, 436, 51],
      [-61, 409, 46],
      [-86, 394, 28],
    );
    lock(hair, 15, [13, 461, 34], [32, 445, 52], [44, 424, 53], [60, 404, 41]);
    lock(
      chestnut,
      16,
      [9, 457, 39],
      [-12, 441, 60],
      [-29, 420, 62],
      [-47, 403, 54],
    );
    lock(
      hair,
      13,
      [7, 463, 21],
      [-18, 455, 54],
      [-43, 444, 59],
      [-70, 447, 49],
    );
    lock(hair, 15, [12, 467, 26], [22, 460, 50], [15, 442, 68], [-2, 425, 71]);
  } else {
    const light = '#f98432';
    const copper = '#df6423';
    oval(copper, [0, 410, -8], 67, 58, 62);
    oval(copper, [0, 382, -32], 62, 59, 39);
    // A loose off-centre part, with one short wave falling over the brow.
    lock(
      hair,
      19,
      [10, 454, 22],
      [-22, 449, 44],
      [-49, 425, 47],
      [-61, 391, 26],
    );
    lock(
      light,
      16,
      [13, 450, 32],
      [-7, 438, 57],
      [-32, 433, 57],
      [-53, 411, 44],
    );
    lock(hair, 17, [4, 452, 24], [29, 449, 44], [48, 431, 46], [62, 397, 26]);
    lock(light, 14, [6, 455, 33], [19, 440, 55], [35, 433, 57], [49, 424, 45]);
    lock(hair, 12, [14, 455, 34], [9, 442, 55], [-3, 429, 62], [-21, 423, 60]);
    for (const s of [-1, 1]) {
      const y = 417 + 6 * s;
      const tie: P = [s * 80, y, -9];
      lock(
        hair,
        21,
        [7, 454, 7],
        [s * 34, 454, 32],
        [s * 57, 427, 29],
        [s * 66, 372, 8],
      );
      // Draw the sections from the centre part towards the elastic.
      lock(
        hair,
        17,
        [6 - s * 12, 454, 29],
        [s * 18, 460, -5],
        [s * 52, 448, -12],
        tie,
      );
      lock(
        '#f38433',
        18,
        [-s * 19, 455, -15],
        [s * 10, 451 + s * 3, -45],
        [s * 50, 435, -41],
        tie,
      );
      lock(
        hair,
        19,
        [-s * 19, 438, -51],
        [s * 13, 429 + s * 3, -65],
        [s * 54, 417, -49],
        tie,
      );
      lock(
        '#e36a27',
        19,
        [-s * 18, 402, -59],
        [s * 15, 398 - s * 3, -71],
        [s * 53, 395, -53],
        tie,
      );
      lock(
        hair,
        18,
        [-s * 16, 367, -62],
        [s * 16, 370 - s * 4, -69],
        [s * 54, 383, -47],
        tie,
      );
      lock(
        '#e36a27',
        16,
        [-s * 15, 342, -53],
        [s * 17, 347 + s * 3, -59],
        [s * 52, 364, -43],
        tie,
      );
      lock(
        hair,
        12,
        [-s * 14, 332, -46],
        [s * 15, 333, -51],
        [s * 41, 344, -42],
        [s * 63, 388, -16],
      );
      band('#67747e', tie, 23, 10, 4).rotation.z = pi / 2 + s * 0.17;
      const tuft = hinge(head.group, ...tie);
      parent = tuft.group;
      tufts.push({ tuft, side: s, weight: 1.35 });

      // Each curl leaves the tie, rolls over and tucks into the bunch.
      // Rotate the two bunches differently so the ends fall out of step.
      function curl(col: string, r: number, ...points: P[]) {
        const a = s * 0.26;
        const path = points.map(
          ([x, h, z]): P => [
            s * (x + 5),
            y + h * Math.cos(a) - z * Math.sin(a),
            tie[2] + h * Math.sin(a) + z * Math.cos(a),
          ],
        );
        sweep(col, r, [tie, ...path], true);
      }
      curl(
        copper,
        17,
        [95, 1, -21],
        [118, 8, -29],
        [130, -9, -24],
        [117, -22, -13],
      );
      curl(hair, 16, [103, -5, 1], [116, -20, 7], [112, -41, 5], [97, -48, -2]);
      curl(
        hair,
        15,
        [95, -20, -8],
        [104, -39, -17],
        [124, -33, -13],
        [123, -13, -5],
      );
      curl(
        light,
        15,
        [93, 23, -9],
        [111, 37, -11],
        [128, 25, -16],
        [119, 8, -9],
      );
      curl(hair, 16, [102, 6, 1], [132, 10, 0], [138, -9, 6], [123, -17, 14]);
      curl(
        hair,
        15,
        [99, -17, 15],
        [105, -36, 20],
        [123, -33, 25],
        [123, -14, 19],
      );
      curl(hair, 15, [93, 18, 14], [107, 32, 24], [124, 23, 24], [119, 7, 19]);
      curl(light, 14, [99, 5, 23], [111, 7, 35], [122, -8, 33], [109, -22, 28]);
      parent = head.group;
    }
  }
  const shade = shadows(root, blocks);
  function update(seconds = 0, action?: Action) {
    const pose = idle(seconds);
    const a = action && motion(action);
    if (a) {
      pose.sway += a.sway;
      pose.pitch = 0.23 * a.look - 0.65 * a.lean - 0.09 * a.air;
      pose.yaw = -0.125 * a.look - 0.08;
      pose.glance = -0.16 * a.look - 0.13;
      pose.lift = 0.26 * a.look;
      pose.roll = 0.1 * a.hello;
      pose.hairPitch += 0.004 * a.bob + 0.07 * (a.spring - a.air);
    }
    mouth.visible = !(a && (a.air > 0.05 || a.hello > 0.38));
    laugh.visible = tongue.visible = !mouth.visible;
    chest.turn(-0.008 * pose.breath + (a?.lean ?? 0), 0, pose.sway);
    if (a) chest.group.position.y += a.bob + a.bounce;
    chest.group.position.y += 3.2 * pose.breath;
    torso.scale.set(1 + 0.012 * pose.breath, 1, 1 + 0.022 * pose.breath);
    badge.position.z = 58 * torso.scale.z;
    for (const limb of limbs) limb(a, pose.breath, pose.sway);
    head.turn(pose.pitch, pose.yaw, pose.roll);
    for (const { tuft, side, weight } of tufts) {
      const bounce = side * 0.024 * pose.breath;
      tuft.turn(weight * pose.hairPitch, 0, weight * pose.hairRoll + bounce);
    }
    for (const { s, lid, gaze, lashes } of eyes) {
      gaze.turn(pose.lift, pose.glance, 0);
      lashes.turn(0, 0, -s * 0.49 * pose.blink);
      lid.blink.value = pose.blink;
    }
    shade();
    for (const { lid } of eyes)
      lid.toHead.value.copy(head.group.matrixWorld).invert();
  }
  return { root, update };
}
