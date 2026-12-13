import { MathUtils, BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3, Vector4 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loafDrop } from './loaf.ts';
import { reach, stretchPoint } from './stretch.ts';
import { layout, seatedPoint } from './layout.ts';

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

export function skin(body: BufferGeometry, girth: number, running: boolean, gear: boolean,
  posture: 'stand' | 'sit' | 'loaf' | 'stretch' = 'stand') {
  const sitting = posture==='sit', loaf = posture==='loaf', stretch = posture==='stretch';
  const { middle, legs } = layout(girth, running, sitting);
  const guide = samples.get(body) ?? sample(body);
  samples.set(body, guide);
  const windows = legs.map((leg) => ({
    ...leg,
    bottom: 1,
    start: leg.front ? (!running ? 11 : leg.side > 0 ? 9 : 12) : running && leg.side > 0 ? 1 : 3,
  }));
  const points: Vector4[] = [];
  const faces: number[][] = [];
  const add = (p: Vector3, coat = 0) => points.push(new Vector4(p.x, p.y, p.z, coat)) - 1;
  const ids = new Map<number, number>();
  // Slide the same openings along the loft and around the hips. Matching
  // vertex order lets the idle skin fold without cutting a new set of holes.
  function shiftedSample(j: number, k: number) {
    const { smoothstep } = MathUtils;
    const a = Math.min(k, sides-k);
    const hip = sitting ? smoothstep(j,0,3) * (1-smoothstep(j,7,11)) : 0;
    const advance = (sitting ? smoothstep(j,0,3) + smoothstep(j,7,11) : 3*smoothstep(j,7,11))
      * (1-smoothstep(j,15,sitting ? 20 : 23)) * (1-smoothstep(a,5,12));
    const angle = k + Math.sign(16-k) * hip * Math.min(a,1) * 3 * (1-smoothstep(a,5,15));
    const z = j + advance;
    const i = Math.floor(angle), row = Math.floor(z);
    const around = (r: number) => guide.rings[r][i].clone().lerp(guide.rings[r][(i+1)%sides], angle-i);
    return around(row).lerp(around(Math.min(row+1,stations.length-1)), z-row);
  }
  function at(j: number, i: number) {
    const k = (i + sides) % sides;
    const key = j * sides + k;
    if (!ids.has(key)) ids.set(key, add(sitting || (stretch && !gear) ? shiftedSample(j,k) : guide.rings[j][k]));
    return ids.get(key)!;
  }
  // Leave four openings in the underside. Only allocate vertices referenced
  // by a face so there is no interior patch left behind.
  for (let j = 0; j < stations.length - 1; j++) {
    for (let i = -sides / 2; i < sides / 2; i++) {
      const a = Math.abs(i + 0.5);
      if (
        windows.some((w) => a > w.bottom && a < w.bottom + 4 &&
          w.side === Math.sign(i + 0.5) && j >= w.start && j < w.start + 4)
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
  const torso = points.length;
  if (stretch) for (const p of points) {
    const q = stretchPoint(new Vector3(p.x,p.y+middle,p.z),middle,gear);
    // Round the underside of the chest above the extended forelegs.
    const d = gear ? 0 : Math.max(0,103-q.y);
    p.set(q.x,q.y+d*d/166-middle,q.z,p.w);
  }
  for (const { root, paw, front, side, start: j, bottom } of windows) {
    let rim: number[] = [];
    for (let i = 0; i < 4; i++) rim.push(at(j, side * (bottom + i)));
    for (let i = 0; i < 4; i++) rim.push(at(j + i, side * (bottom + 4)));
    for (let i = 0; i < 4; i++) rim.push(at(j + 4, side * (bottom + 4 - i)));
    for (let i = 0; i < 4; i++) rim.push(at(j + 4 - i, side * bottom));
    if (loaf) {
      // Nest each paw under its own shoulder or hip. Concentric loops
      // close the original opening while preserving the standing topology.
      const centre = guide.rings[j+2][(sides+side*3)%sides];
      const outer = rim.map(id => points[id]);
      for (const scale of [.85,.71,.57,.44,.31,.19,.09]) {
        const next = outer.map((p,i) => {
          const a = (i-2)*Math.PI/8;
          return add(new Vector3(
            centre.x + scale*(.45*(p.x-centre.x)+side*19*Math.sin(a)),
            -middle,
            centre.z + scale*(.45*(p.z-centre.z)-23*Math.cos(a)),
          ));
        });
        rim.forEach((v,i) => {
          const k = (i+1)%rim.length;
          const face = [v,rim[k],next[k],next[i]];
          faces.push(side===1 ? face : face.reverse());
        });
        rim = next;
      }
      faces.push(side===1 ? rim : rim.reverse());
      continue;
    }
    if (stretch) {
      stretchPoint(new Vector3(...root),middle,gear).toArray(root);
      if (front) reach(side,gear).add(new Vector3(...paw)).toArray(paw);
    }
    const axis = new Vector3(...root).sub(new Vector3(...paw));
    const length = axis.length();
    const tilt = running && paw[1] > 29 ? Math.atan2(axis.z, axis.y) : 0;
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    // Rings are measured up from the paw. The first ring shares its upper
    // edges with the torso and flares out before turning toward the ankle.
    function ring(up: number, radius: number, forward: number, coat: number, fold = 0) {
      const next = rim.map((_, i) => {
        const a = ((i - 2) * Math.PI) / 8;
        const dz = -radius * Math.cos(a);
        if (stretch && front && !gear) {
          // Rotate the loops along the reaching forearm. Flatten the sole
          // on the floor and preserve the two white sock boundaries.
          const y = 26 + .99*dz + Math.max(up,0)*.06;
          return add(new Vector3(
            paw[0]+side*radius*Math.sin(a)-side*Math.max(0,up)*.12,
            Math.max(0,y)-middle,
            paw[2]-up+.29*dz,
          ),coat);
        }
        if (fold) {
          // Round the haunch out from the side opening and turn toward
          // the floor before the small white sock.
          const across = radius * Math.sin(a);
          return add(new Vector3(
            paw[0] + side * (across * Math.cos(fold) - 6 * fold),
            paw[1] - middle + up + across * Math.sin(fold) + dz * .54 * fold,
            paw[2] + forward + dz * (1 + .32 * fold),
          ), coat);
        }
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
    if (stretch && front && !gear) {
      ring(148,30,0,.79);
      ring(84,27,0,1);
    } else if (sitting && !front) {
      ring(48, 59, -52, .79, .84);
      ring(17, 43, -36, 1, .28);
    } else if (sitting) {
      ring(45, 33, 12, .79);
      ring(23, 26, 5, 1);
    } else {
      ring(length * 0.39, front ? 31 : 27.5, front ? -2 : -1.5, 0.79);
      ring(length * 0.23, 25, front ? -2 : -1, 1);
    }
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
  const geometry = new BufferGeometry();
  if (sitting) {
    // Subdivide the original coat coordinates using the same connectivity
    // as the posed cage. The blaze and bib follow the bent spine.
    let neutral = { points, faces };
    for (let i = 0; i < 3; i++) neutral = subdivide(neutral);
    geometry.setAttribute('coat', new Float32BufferAttribute(neutral.points.flatMap(p => [p.x,p.y,p.z]),3));
    for (const p of points.slice(0,torso)) {
      const q = seatedPoint(new Vector3(p.x,p.y+middle,p.z),middle);
      p.set(q.x, Math.max(0,q.y)-middle, q.z, p.w);
    }
  }
  if (loaf) for (const p of points.slice(0,torso)) {
    const y = p.y+middle-loafDrop(false);
    // Flatten a contact patch and ease back into the curved flank.
    const d = Math.max(0,30-Math.abs(y));
    p.y = Math.max(0,y)+d*d/120-middle;
  }
  if (sitting || loaf || (stretch && !gear)) {
    // Relax the skin where each folded limb changes direction. Keep the
    // paw pads, back and face fixed.
    const neighbours = points.map(() => [] as number[]);
    for (const face of faces) face.forEach((id,i) => neighbours[id].push(face[(i+1)%face.length]));
    const weights: number[] = points.map((p,i) => loaf
      ? (i>=torso ? .58 : neighbours[i].some(j=>j>=torso) ? .42 : 0)
      : p.w > 1.2 ? 0 : i >= torso ? (p.w < 1 ? .4 : .3)
      : neighbours[i].some(j => j>=torso) ? .68 : 0);
    if (stretch) {
      // The loops turn nearly ninety degrees under the chin. Spread the
      // bend over an extra row on the chest, particularly on slim cats.
      const rim = weights.slice(0,torso);
      for (let i=0;i<torso;i++) {
        if (points[i].z>0 && neighbours[i].some(j=>rim[j])) weights[i] ||= .44;
      }
    }
    for (let k = 0; k < (stretch ? 10 : 7); k++) {
      const smoothed = points.map((p,i) => {
        if (!weights[i]) return p;
        const avg = new Vector4(0,0,0,0);
        for (const j of neighbours[i]) avg.add(points[j]);
        avg.divideScalar(neighbours[i].length);
        avg.w = p.w;
        return p.clone().lerp(avg,weights[i]);
      });
      points.splice(0,points.length,...smoothed);
    }
  }
  let cage = { points, faces };
  for (let i = 0; i < 3; i++) cage = subdivide(cage);
  // A wide rump spans several samples. Restore the small contact patch
  // softened by subdivision without changing the soles or the leg folds.
  if (sitting) for (const p of cage.points) {
    if (p.y + middle < 20) {
      p.y -= (p.y + middle) * (1-MathUtils.smoothstep(p.y+middle,0,20))
        * (1-MathUtils.smoothstep(p.w,0,.5)) * MathUtils.smoothstep(-p.z,20,70);
    }
  }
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
