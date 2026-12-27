import type { TerrainVector3 } from './terrain-math';

/** One local, axis-aligned replacement for ordinary ground. Distances are in metres. */
export interface ITerrainVolume {
  /** World point, or offset from the planet centre. Never baked into float vertices. */
  readonly anchorM: TerrainVector3;
  /** Opposite corners relative to the anchor, in simulation axes. Rounded to float32. */
  readonly minM: TerrainVector3;
  readonly maxM: TerrainVector3;
  /** Number of cells along each axis, before boundary padding. */
  readonly cells: TerrainVector3;
}

/** Ordered, replayable capsule stroke. Use identical endpoints for a sphere. */
export interface ITerrainVolumeEdit {
  readonly mode: 'cut' | 'fill';
  /** Both endpoints use the field's origin. Use the anchor for a box or the planet centre for a globe. */
  readonly fromM: TerrainVector3;
  readonly toM: TerrainVector3;
  readonly radiusM: number;
}

/** Transferable indexed surface. Winding faces air. Use the same arrays for drawing and collision. */
export interface ITerrainVolumeMesh {
  readonly anchorM: TerrainVector3;
  readonly minM: TerrainVector3;
  readonly maxM: TerrainVector3;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

function finite(v: TerrainVector3): boolean {
  return v.length === 3 && v.every(Number.isFinite);
}

function stroke(edit: ITerrainVolumeEdit) {
  const { mode, fromM, toM, radiusM } = edit;
  if ((mode !== 'cut' && mode !== 'fill') || !finite(fromM) || !finite(toM) ||
      !Number.isFinite(radiusM) || radiusM <= 0) {
    throw new RangeError('Invalid terrain volume stroke');
  }
  const [a, b, c] = fromM;
  const dx = toM[0] - a, dy = toM[1] - b, dz = toM[2] - c;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  return (s: number, x: number, y: number, z: number) => {
    x -= a;
    y -= b;
    z -= c;
    const t = lengthSq ? Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) / lengthSq)) : 0;
    const u = x - t * dx, v = y - t * dy, w = z - t * dz;
    const d = Math.sqrt(u * u + v * v + w * w) - radiusM;
    // Give exact boundary samples to the latest stroke. Otherwise a fill
    // matching a cut leaves a zero-thickness air seam in the surrounding rock.
    const signed = d === 0 ? -radiusM * Number.EPSILON : d;
    return mode === 'cut' ? Math.max(s, -signed) : Math.min(s, signed);
  };
}

/**
 * Wrap a solid field with ordered edits. Coordinates and strokes must share the
 * same origin. A planet can apply edits in body metres before projecting to tiles.
 */
export function editedTerrainField(
  sample: (x: number, y: number, z: number) => number,
  edits: readonly ITerrainVolumeEdit[],
): (x: number, y: number, z: number) => number {
  const strokes = edits.map(stroke);
  return (x, y, z) => {
    let s = sample(x, y, z);
    if (!Number.isFinite(s)) throw new RangeError('Invalid terrain sample');
    for (const apply of strokes) s = apply(s, x, y, z);
    return s;
  };
}

/**
 * Mesh one bounded site with surface nets. Sample signed distance in local metres
 * (negative inside solid, zero or positive in air), then replay edits in order.
 * Rebuild off the render thread. Throws above 2^21 padded samples or 16,384 faces.
 * This replaces the whole box. The host must exclude ordinary ground there.
 */
export function generateTerrainVolumeMesh(
  volume: ITerrainVolume,
  sample: (x: number, y: number, z: number) => number,
  edits: readonly ITerrainVolumeEdit[] = [],
): ITerrainVolumeMesh {
  const { cells, anchorM } = volume;
  const minM = volume.minM.map(Math.fround) as [number, number, number];
  const maxM = volume.maxM.map(Math.fround) as [number, number, number];
  if (!finite(anchorM) || !finite(minM) || !finite(maxM) || !finite(cells) ||
      cells.some((n, i) => !Number.isSafeInteger(n) || n < 1 || maxM[i] <= minM[i])) {
    throw new RangeError('Invalid terrain volume bounds or resolution');
  }
  const [nx, ny, nz] = cells.map(n => n + 3);
  const count = nx * ny * nz;
  if (count > 2 ** 21) throw new RangeError('Terrain volume exceeds sample budget');

  // Duplicate each end sample in a zero-width halo. The outer dual vertices
  // then lie exactly on the box, including where a cave crosses a side.
  const axes = cells.map((n, axis) => {
    const lo = minM[axis], hi = maxM[axis];
    const coords = new Float64Array(n + 3);
    coords[0] = coords[1] = lo;
    coords[n + 1] = coords[n + 2] = hi;
    for (let i = 1; i < n; i++) coords[i + 1] = lo + (hi - lo) * i / n;
    return coords;
  });
  const [xs, ys, zs] = axes;
  const field = editedTerrainField(sample, edits);
  const grid = new Float32Array(count);
  let p = 0;
  for (const z of zs) for (const y of ys) for (const x of xs) {
    grid[p] = field(x, y, z);
    if (!Number.isFinite(grid[p++])) throw new RangeError('Invalid edited terrain sample');
  }

  const plane = nx * ny;
  const strides = [1, nx, plane];
  const edges = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let corner = 0; corner < 8; corner++) {
      if (corner & (1 << axis)) continue;
      const x = corner & 1, y = (corner >> 1) & 1, z = corner >> 2;
      const start = x + y * nx + z * plane;
      edges.push({ start, end: start + strides[axis], x, y, z, axis });
    }
  }

  const ids = new Int32Array(count).fill(-1);
  const positions: number[] = [], indices: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + j * nx + k * plane;
    const air = grid[q] >= 0;
    if ((grid[q + 1] >= 0) === air && (grid[q + nx] >= 0) === air &&
        (grid[q + nx + 1] >= 0) === air && (grid[q + plane] >= 0) === air &&
        (grid[q + plane + 1] >= 0) === air && (grid[q + plane + nx] >= 0) === air &&
        (grid[q + plane + nx + 1] >= 0) === air) continue;

    // One vertex at the average crossing. A zero exactly on a grid corner
    // can collapse several cells to a point or line. Keep flat layers exact.
    let x = 0, y = 0, z = 0, n = 0, crossed = 0;
    for (const edge of edges) {
      const a = grid[q + edge.start], b = grid[q + edge.end];
      if ((a >= 0) === (b >= 0)) continue;
      const t = a / (a - b);
      crossed |= 1 << edge.axis;
      x += edge.x + (edge.axis === 0 ? t : 0);
      y += edge.y + (edge.axis === 1 ? t : 0);
      z += edge.z + (edge.axis === 2 ? t : 0);
      n++;
    }
    x /= n;
    y /= n;
    z /= n;
    if (crossed & (crossed - 1)) {
      x = Math.max(0.01, Math.min(0.99, x));
      y = Math.max(0.01, Math.min(0.99, y));
      z = Math.max(0.01, Math.min(0.99, z));
    }
    ids[q] = positions.length / 3;
    positions.push(xs[i] + x * (xs[i + 1] - xs[i]),
                   ys[j] + y * (ys[j + 1] - ys[j]),
                   zs[k] + z * (zs[k + 1] - zs[k]));

    // Only the last of the four incident cells emits the crossing's quad.
    for (let axis = 0; axis < 3; axis++) {
      if ((grid[q + strides[axis]] >= 0) === air) continue;
      if ((!i && axis !== 0) || (!j && axis !== 1) || (!k && axis !== 2)) continue;
      const u = strides[(axis + 1) % 3], v = strides[(axis + 2) % 3];
      const a = ids[q], b = ids[q - u], c = ids[q - u - v], d = ids[q - v];
      if (indices.length >= 3 * 16384) throw new RangeError('Terrain volume exceeds triangle budget');
      if (air) indices.push(a, d, c, a, c, b);
      else indices.push(a, b, c, a, c, d);
    }
  }
  return { anchorM: [...anchorM], minM, maxM, positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
