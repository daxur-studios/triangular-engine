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
import { clay, shadows } from './clay.ts';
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
  geometry.setAttribute('shadowNormal', new BufferAttribute(new Float32Array(normals), 3));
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
    p.setXYZ(i, 10 * x * (1 + 0.12 * y), 13 * y, 9 * z - 2.6 * hollow);
  }
  g.computeVertexNormals();
  return g;
}

export function human(data: Data, style: Style, profile: Profile) {
  const root = new Group();
  const blocks: Vector4[] = [];
  const block = (p: P, r: number) => blocks.push(new Vector4(...p, r));
  const hair = style === 'shaggy' ? '#473737' : '#eb762c';
  const dark = style === 'shaggy' ? '#392d2b' : '#b94d23';
  const paints = new Map<string, ReturnType<typeof clay>>();
  function add(
    g: BufferGeometry,
    col: string,
    p: P = [0, 0, 0],
    gloss = 0.025,
  ) {
    const smoothShadow = g.hasAttribute('shadowNormal');
    const key = col + gloss + smoothShadow;
    if (!paints.has(key)) paints.set(key, clay(col, gloss, smoothShadow));
    const mesh = new Mesh(g, paints.get(key)!);
    mesh.position.set(...p);
    root.add(mesh);
    return mesh;
  }
  function oval(col: string, p: P, x: number, y = x, z = x, gloss = 0.025) {
    const mesh = add(new SphereGeometry(1, 36, 24), col, p, gloss);
    mesh.scale.set(x, y, z);
    return mesh;
  }
  function box(col: string, p: P, w: number, h: number, d: number, r: number) {
    return add(new RoundedBoxGeometry(w, h, d, 5, r), col, p);
  }
  function tube(col: string, r: number, ...points: P[]) {
    oval(col, points[0], r);
    oval(col, points.at(-1)!, r);
    return add(
      new TubeGeometry(
        new CatmullRomCurve3(points.map(vector)),
        32,
        r,
        18,
        false,
      ),
      col,
    );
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

  add(solid(data.suit), suit).name = 'suit';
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
  band(orange, [17, 239, 58], 13, 3, 2).rotation.x = pi / 2;
  block([17, 239, 58], 9);
  box('#e97b36', [0, 222, -81], 118, 137, 79, 30);
  box(trim, [0, 187, -81], 122, 74, 83, 30).scale.y = 0.18;
  block([0, 227, -82], 45);
  const boot = solid(data.boot);
  for (const s of [-1, 1]) {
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
    tube(
      suit,
      12.4,
      [s * 60, 247, 0],
      [s * 72, 234, 1],
      [s * 82, 204, 4],
      [s * 86, 171, 9],
    );
    block([s * 64, 245, 0], 17);
    block([s * 80, 208, 4], 12);
    band(trim, [s * 86, 172, 9], 16, 8).rotation.x = -0.16;
    oval('#534544', [s * 87, 154, 12], 13, 18, 18).rotation.x = -0.13;
    for (let i = 0; i < 4; i++) {
      const z = 1 + i * 7.6,
        y = [130, 125, 124, 128][i];
      tube(
        '#534544',
        4.9,
        [s * 90, 150, z],
        [s * 89, 136, z + 1],
        [s * 83, y, z + 3],
      );
    }
    tube(
      '#534544',
      6.1,
      [s * 82, 159, 22],
      [s * 77, 151, 27],
      [s * 74, 141, 26],
    );
    block([s * 87, 153, 12], 14);
    tube('#483c3c', 10.6, [s * 22, 166, 0], [s * 34, 110, -4], [s * 46, 54, 0]);
    block([s * 26, 147, 0], 10);
    const shoe = new Group();
    shoe.position.x = s * 47;
    shoe.rotation.y = s * 0.15;
    root.add(shoe);
    shoe.add(add(boot, suit));
    shoe.add(band(suit, [0, 60, 0], 23, 10, 4));
    const outsole = band(sole, [0, 6, 13], 39, 6, 3);
    outsole.scale.z = 1.29;
    shoe.add(outsole);
    outsole.name = 'sole';
    block([s * 48, 24, 13], 25);
    block([s * 46, 58, 0], 18);
  }

  add(face(data[profile]), skin, [0, 0, 0], 0.014).name = 'head';
  const pinna = ear();
  block([0, 380, 0], 60);
  block([0, profile === 'neck' ? 343 : 334, 0], profile === 'neck' ? 49 : 56);
  for (const s of [-1, 1]) {
    const eye: P = [s * 35, 370 + s * 3.2, 51];
    oval('#fff8ed', eye, 28.2, 28.8, 27, 0.047).name = 'eye';
    block([s * 38, eye[1], 59], 24);
    const pupil: P = [s * 35 + 4.5, 371 + s * 3.2, 76.4];
    oval('#352c2c', pupil, 8.8, 9.1, 3.5, 0.054).rotation.y = 0.16;
    oval('#fff3da', [pupil[0] + 2, pupil[1] + 3, 79.05], 1.6, 1.6, 0.8);
    const lobe = add(pinna, skin, [s * 59, 354, 9], 0.014);
    lobe.name = 'ear';
    lobe.rotation.y = s * 1.08;
    tube(dark, 2.25, [s * 21, 404, 56], [s * 32, 409, 50], [s * 43, 407, 42]);
    if (style === 'pigtails') {
      for (let i = 0; i < 3; i++)
        tube(
          '#563328',
          1.55,
          [s * (61 - i * 3), eye[1] + 8 + i * 5, 56],
          [s * (68 - i * 3), eye[1] + 11 + i * 6, 56],
          [s * (70 - i * 3), eye[1] + 15 + i * 6, 55],
        );
    }
  }
  tube(
    style === 'shaggy' ? '#542e27' : '#9f4035',
    2.2,
    [-15, 335, 58.8],
    [-10, 331, 60.1],
    [0, 329, 61],
    [10, 331, 60.1],
    [16, 336, 58.6],
  ).name = 'smile';

  // Sweep each lock along its own arc, keeping a plump root and a soft point.
  function lock(col: string, r: number, ...path: P[]) {
    const line = new CatmullRomCurve3(path.map(vector));
    const geo = new TubeGeometry(line, 28, 1, 18, false);
    const pos = geo.getAttribute('position');
    for (let i = 0; i <= 28; i++) {
      const t = i / 28,
        c = line.getPointAt(t);
      const radius =
        r *
        Math.sqrt(Math.max(0.0001, Math.sin(pi * Math.pow(t, 0.75)))) *
        (1.1 - 0.28 * t);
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
    add(geo, col);
    block(line.getPointAt(0.55).toArray(), r * 0.96);
  }
  oval(dark, [0, 412, -10], 69, 61, 65);
  oval(dark, [0, 382, -32], 63, 60, 42);
  if (style === 'shaggy') {
    // Three overlapping rows down the nape, staggered so the scalp stays covered.
    for (let row = 0; row < 3; row++)
      for (let i = -6; i <= 6; i++) {
        const a =
          i * 0.27 + (row % 2 ? 0.13 : 0) + 0.06 * Math.sin(i * 5 + row);
        const point = (angle: number, r: number, y: number): P => [
          r * Math.sin(angle),
          y,
          -r * Math.cos(angle) - 5,
        ];
        const end =
          317 +
          row * 41 +
          Math.sin(i * 4 + row) * 11 +
          Math.pow(Math.abs(i) / 6, 3) * 24;
        lock(
          i % 3 ? hair : '#503d37',
          16 + row,
          point(a - 0.22, 46 - row * 16, 401 + row * 30),
          point(a - 0.09, 69 - row * 4, 387 + row * 31),
          point(a, 74 + row * 2, 356 + row * 37),
          point(a + 0.11 * Math.cos(i), 63 + row * 11, end),
        );
      }
    for (const s of [-1, 1]) {
      lock(
        hair,
        14,
        [s * 44, 445, 17],
        [s * 65, 409, 21],
        [s * 67, 381, 22],
        [s * 63, 349, 24],
      );
      lock(
        hair,
        16,
        [s * 29, 455, 18],
        [s * 57, 440, 25],
        [s * 75, 417, 24],
        [s * 88, 384, 16],
      );
    }
    lock(hair, 15, [7, 454, 0], [-2, 480, 7], [-22, 497, 10], [-34, 500, 8]);
    lock(hair, 15, [5, 449, -6], [13, 474, 1], [12, 493, 2], [17, 508, 3]);
    lock('#503d39', 15, [5, 458, 1], [34, 474, 3], [57, 478, 1], [73, 473, 0]);
    lock(hair, 16, [9, 455, 7], [-22, 468, 23], [-58, 467, 22], [-78, 454, 10]);
    lock(
      hair,
      18,
      [8, 459, 24],
      [-30, 451, 43],
      [-71, 430, 35],
      [-98, 406, 18],
    );
    lock(
      '#513e39',
      18,
      [12, 458, 28],
      [46, 448, 41],
      [76, 433, 29],
      [93, 414, 16],
    );
    lock(
      hair,
      18,
      [8, 456, 39],
      [-26, 434, 57],
      [-52, 412, 54],
      [-72, 395, 42],
    );
    lock(
      '#493635',
      16,
      [15, 463, 33],
      [36, 440, 56],
      [51, 412, 49],
      [62, 393, 39],
    );
    lock(
      '#533f39',
      18,
      [7, 461, 46],
      [-10, 436, 62],
      [-24, 416, 64],
      [-43, 401, 57],
    );
    lock(hair, 16, [8, 471, 31], [15, 453, 54], [11, 428, 70], [-3, 406, 69]);
  } else {
    for (const s of [-1, 1]) {
      lock(
        hair,
        21,
        [0, 457, 7],
        [s * 32, 455, 36],
        [s * 58, 430, 32],
        [s * 68, 374, 8],
      );
      lock(
        '#fa8838',
        17,
        [0, 453, 33],
        [s * 19, 447, 51],
        [s * 45, 428, 47],
        [s * 60, 398, 27],
      );
      lock(
        hair,
        16,
        [s * 4, 457, 27],
        [s * 11, 437, 56],
        [s * 31, 425, 58],
        [s * 49, 416, 45],
      );
      // Draw the sections from the centre part towards the elastic.
      lock(
        hair,
        17,
        [0, 455, 21],
        [s * 19, 461, -9],
        [s * 49, 445, -25],
        [s * 74, 423, -9],
      );
      lock(
        '#f38433',
        18,
        [-s * 5, 451, -10],
        [s * 18, 449, -41],
        [s * 50, 429, -43],
        [s * 73, 420, -8],
      );
      lock(
        hair,
        19,
        [-s * 5, 430, -40],
        [s * 21, 428, -61],
        [s * 54, 420, -47],
        [s * 73, 422, -8],
      );
      lock(
        '#e36a27',
        19,
        [-s * 7, 401, -53],
        [s * 20, 400, -69],
        [s * 51, 399, -51],
        [s * 73, 422, -9],
      );
      lock(
        hair,
        18,
        [-s * 8, 372, -54],
        [s * 21, 372, -67],
        [s * 54, 383, -47],
        [s * 74, 420, -8],
      );
      lock(
        '#e36a27',
        16,
        [-s * 9, 347, -46],
        [s * 20, 346, -57],
        [s * 52, 364, -43],
        [s * 71, 418, -8],
      );
      lock(
        hair,
        12,
        [-s * 6, 333, -42],
        [s * 15, 333, -51],
        [s * 41, 344, -42],
        [s * 63, 388, -16],
      );
      band('#67747e', [s * 73, 424, -7], 22, 8, 4).rotation.z =
        pi / 2 + s * 0.26;
      for (let i = 0; i < 8; i++) {
        const a = (i * pi) / 4,
          x = 107 + 7 * Math.cos(3 * a),
          y = 423 + 28 * Math.cos(a),
          z = -7 + 26 * Math.sin(a);
        const p: P = [s * x, y, z];
        oval(i % 3 ? hair : '#fb8b3c', p, 18, 19, 18);
        block(p, 15);
        oval(hair, [s * (x + 15), y - 5, z * 0.69], 15, 16, 15);
      }
      oval(hair, [s * 100, 424, -7], 25, 31, 30);
    }
  }
  return { root, update: shadows(root, blocks) };
}
