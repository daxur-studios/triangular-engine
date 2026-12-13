import { BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3, Vector4 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { layout } from './layout.ts';

// The fourth component carries the coat coordinate from belly (0) through
// leg (1) to sock (2). Subdivision interpolates it across exactly the same edges.
type Cage = { points: Vector4[]; faces: number[][] };

function subdivide({ points, faces }: Cage): Cage {
  // Catmull-Clark for a closed cage. Each vertex accumulates its adjacent
  // face centres and outgoing edge neighbours once per incident face.
  const count = points.length;
  const sums = points.map(() => new Vector4(0, 0, 0, 0));
  const valence = new Uint16Array(count);
  const edges = new Map<number, number>();
  const quads: number[][] = [];
  for (const face of faces) {
    const centre = new Vector4(0, 0, 0, 0);
    for (const a of face) centre.add(points[a]);
    centre.divideScalar(face.length);
    const mid = sums.push(centre) - 1;
    const ring = face.map((a, i) => {
      const b = face[(i + 1) % face.length];
      valence[a]++;
      sums[a].add(centre).add(points[b]);
      const key = Math.min(a, b) * count + Math.max(a, b);
      let edge = edges.get(key);
      if (edge === undefined) {
        edge = sums.push(points[a].clone().add(points[b]).add(centre)) - 1;
        edges.set(key, edge);
      } else {
        sums[edge].add(centre).multiplyScalar(0.25);
      }
      return edge;
    });
    face.forEach((a, i) => quads.push([a, ring[i], mid, ring[(i + ring.length - 1) % ring.length]]));
  }
  for (let i = 0; i < count; i++) {
    const n = valence[i];
    sums[i].divideScalar(n * n).addScaledVector(points[i], 1 - 2 / n);
  }
  return { points: sums, faces: quads };
}

const sides = 32;
const stations = [
  -191, -186, -177, -162, -143, -121, -99, -78, -56, -34, -12, 10, 32, 54, 76, 98, 118, 138, 158, 178, 198,
  215, 229, 240, 247, 250,
];

// Trace transverse rings on the actual loft. Keeping the upper half of every
// ring intact preserves the rising spine through to the face.
function sample(body: BufferGeometry) {
  const tree = new MeshBVH(body, { indirect: true });
  const ray = new Ray();
  function hit() {
    const result = tree.raycastFirst(ray, DoubleSide);
    if (!result) throw new Error('Missing capsule section at ' + ray.origin.z);
    return result.point;
  }
  const rings = stations.map((z) => {
    ray.origin.set(0, 300, z);
    ray.direction.set(0, -1, 0);
    const top = hit().y;
    ray.origin.y = -300;
    ray.direction.y = 1;
    ray.origin.y = (top + hit().y) / 2;
    return Array.from({ length: sides }, (_, i) => {
      const t = (i * 2 * Math.PI) / sides;
      ray.direction.set(Math.sin(t), -Math.cos(t), 0);
      return hit();
    });
  });
  const p = body.getAttribute('position');
  let first = 0,
    last = 0;
  for (let i = 1; i < p.count; i++) {
    if (p.getZ(i) < p.getZ(first)) first = i;
    if (p.getZ(i) > p.getZ(last)) last = i;
  }
  return { rings, ends: [first, last].map((i) => new Vector3(0, p.getY(i), p.getZ(i))) };
}
const samples = new WeakMap<BufferGeometry, ReturnType<typeof sample>>();

export function skin(body: BufferGeometry, girth: number, running: boolean, gear: boolean) {
  const { middle, legs } = layout(girth, running);
  const guide = samples.get(body) ?? sample(body);
  samples.set(body, guide);
  const windows = legs.map((leg) => ({
    ...leg,
    start: leg.front ? (!running ? 11 : leg.side > 0 ? 9 : 12) : running && leg.side > 0 ? 1 : 3,
  }));
  const points: Vector4[] = [];
  const faces: number[][] = [];
  const add = (p: Vector3, coat = 0) => points.push(new Vector4(p.x, p.y, p.z, coat)) - 1;
  const ids = new Map<number, number>();
  function at(j: number, i: number) {
    const k = (i + sides) % sides;
    const key = j * sides + k;
    if (!ids.has(key)) ids.set(key, add(guide.rings[j][k]));
    return ids.get(key)!;
  }
  // Leave four openings in the underside. Only allocate vertices referenced
  // by a face so there is no interior patch left behind.
  for (let j = 0; j < stations.length - 1; j++) {
    for (let i = -sides / 2; i < sides / 2; i++) {
      const a = Math.abs(i + 0.5);
      if (
        a > 1 &&
        a < 5 &&
        windows.some((w) => w.side === Math.sign(i + 0.5) && j >= w.start && j < w.start + 4)
      )
        continue;
      faces.push([at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)]);
    }
  }
  for (const [end, j] of [0, stations.length - 1].entries()) {
    const pole = add(guide.ends[end]);
    for (let i = 0; i < sides; i++) {
      const face = [pole, at(j, i), at(j, i + 1)];
      faces.push(end ? face : face.reverse());
    }
  }
  for (const { root, paw, front, side, start: j } of windows) {
    let rim: number[] = [];
    for (let i = 0; i < 4; i++) rim.push(at(j, side * (1 + i)));
    for (let i = 0; i < 4; i++) rim.push(at(j + i, side * 5));
    for (let i = 0; i < 4; i++) rim.push(at(j + 4, side * (5 - i)));
    for (let i = 0; i < 4; i++) rim.push(at(j + 4 - i, side));
    const axis = new Vector3(...root).sub(new Vector3(...paw));
    const length = axis.length();
    const tilt = running && paw[1] > 29 ? Math.atan2(axis.z, axis.y) : 0;
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    // Rings are measured up from the paw. The first ring shares its upper
    // edges with the torso and flares out before turning toward the ankle.
    function ring(up: number, radius: number, forward: number, coat: number) {
      const next = rim.map((_, i) => {
        const a = ((i - 2) * Math.PI) / 8;
        const dz = -radius * Math.cos(a);
        const t = Math.max(0, up / length);
        const toe = Math.min(0, up);
        return add(
          new Vector3(
            paw[0] + t * axis.x + side * radius * Math.sin(a),
            paw[1] - middle + t * axis.y + c * toe - s * dz,
            paw[2] + t * axis.z + forward + c * dz + s * toe,
          ),
          coat,
        );
      });
      rim.forEach((v, i) => {
        const k = (i + 1) % rim.length;
        const face = [v, rim[k], next[k], next[i]];
        faces.push(side === 1 ? face : face.reverse());
      });
      rim = next;
    }
    // Let the rump supply the flare. Keep the hind leg centred over the
    // paw so the narrowing above the sock follows one continuous slope.
    ring(length * 0.39, front ? 31 : 27.5, front ? -2 : -1.5, 0.79);
    ring(length * 0.23, 25, front ? -2 : -1, 1);
    if (gear) {
      ring(0, 25, 0, 1);
    } else {
      ring(10, 25, 0, 1.26);
      ring(-5, 30, 6, 2);
      ring(-21, 32, 10, 2);
      ring(-29, 24, 10, 2);
      ring(-29, 11, 10, 2);
    }
    faces.push(side === 1 ? rim : rim.reverse());
  }
  let cage = { points, faces };
  for (let i = 0; i < 3; i++) cage = subdivide(cage);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      cage.points.flatMap((p) => [p.x, p.y, p.z]),
      3,
    ),
  );
  geometry.setAttribute(
    'limb',
    new Float32BufferAttribute(
      cage.points.map((p) => p.w),
      1,
    ),
  );
  geometry.setIndex(cage.faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]));
  geometry.computeVertexNormals();
  return geometry;
}
