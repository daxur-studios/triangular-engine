import { editedTerrainField, type ITerrainVolumeEdit } from 'triangular-engine/terrain/core';
import { cubePoint, type CubeWarp, type NeighbourCell, type Vec3 } from './lod-domain';
import { LodSelector } from './lod-selector';

/** Mixed-resolution globe. Each tile has eight cells per side and 32 radial layers. */
export interface PlanetVolumeSettings {
  /** Planet radius in metres. */
  readonly radiusM: number;
  /** Radial sample spacing in metres. */
  readonly layerM: number;
  /** Last level using only the base surface. Full detail begins two levels later. */
  readonly baseLevel: number;
  /** Projection shared with the surface selector. Defaults to equal angle. */
  readonly warp?: CubeWarp;
  /** Soft limit on visible and hidden leaves together. Defaults to 768. */
  readonly leafCap?: number;
  /** Target width of one angular cell in pixels. Defaults to 48. */
  readonly cellPixels?: number;
}

/**
 * Sample one column at a unit direction and detail fraction (0, 0.5 or 1).
 * Return base altitude in metres and a signed field in metres relative to that
 * altitude, negative in solid. At zero detail return value(h) = h, or another
 * single crossing in the interval [-1/16, 15/16] times layerM.
 */
export type PlanetVolumeProfile = (
  direction: readonly [number, number, number],
  detail: number,
) => { base: number; value(h: number): number };

/** Immutable leaf description. Its key includes the neighbouring resolution, not terrain edits. */
export interface PlanetVolumeLeaf extends Readonly<NeighbourCell> {
  readonly level: number;
  /** Coarser neighbours in south, east, north, west bit order. */
  readonly mask: number;
  /** Lowest incident level at each corner, ordered by x + 2*y. */
  readonly levels: readonly number[];
  readonly key: string;
}

/** Transferable geometry. Bounds are a sphere in metres relative to the planet centre. */
export interface PackedPlanetVolume {
  /** Nine floats per vertex: body xyz high, xyz residual, level, two reserved for the renderer. */
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly centre: Vec3;
  readonly radius: number;
}

/** Create once per serial worker. The host owns caching, visibility and atomic replacement. */
export interface PlanetVolumeStream {
  /** Select a complete balanced cover in body metres. Pixel angle is in radians. */
  select(camera: Vec3, pixelAngle: number): readonly PlanetVolumeLeaf[];
  /** Generate one selected leaf. Strokes use body coordinates and replay in order. */
  generate(tile: PlanetVolumeLeaf, edits?: readonly ITerrainVolumeEdit[]): PackedPlanetVolume;
}

interface Entry extends NeighbourCell {
  level: number;
  mask: number;
  ids: string[];
  tile?: PlanetVolumeLeaf;
}

/** Select and mesh curved, editable terrain across cube faces and 2:1 transitions. */
export function createPlanetVolumeStream(settings: PlanetVolumeSettings, profile: PlanetVolumeProfile): PlanetVolumeStream {
  const { radiusM, layerM, baseLevel, warp = 'equal-angle', leafCap = 768, cellPixels = 48 } = settings;
  if (
    !(
      Number.isFinite(radiusM) &&
      Number.isFinite(layerM) &&
      layerM > 0 &&
      radiusM > 6.0625 * layerM &&
      Number.isInteger(baseLevel) &&
      baseLevel >= 0 &&
      baseLevel <= 18 &&
      (warp === 'equal-angle' || warp === 'none') &&
      Number.isInteger(leafCap) &&
      leafCap >= 6 &&
      Number.isFinite(cellPixels) &&
      cellPixels >= 4
    )
  )
    throw new RangeError('Invalid planet volume settings');
  const domain = { kind: 'sphere', sizeM: radiusM, warp } as const;
  // The selector estimates 16 cells per tile. Each volume cell spans two of those.
  const tree = new LodSelector({
    domain,
    patchCells: 16,
    mode: 'distance',
    fixedLevel: 0,
    cellPixels: cellPixels / 2,
    leafCap,
    heightBoundM: 0,
    hysteresis: 0.12,
    cull: false,
  });
  const frustum = new Float64Array(12);
  const generate = packedGenerator(radiusM, layerM, baseLevel, warp, profile);
  let previous = new Map<number, Entry>();
  const rims = [9, 3, 12, 6];
  function select(camera: Vec3, pixelAngle: number) {
    if (!Number.isFinite(pixelAngle) || pixelAngle <= 0 || camera.length !== 3 || !camera.every(Number.isFinite))
      throw new RangeError('Invalid planet volume view');
    tree.select({ camera, pixelAngle, frustum });
    const corners = new Map<string, number>(),
      current = new Map<number, Entry>();
    const leaves = Array.from(tree.leaves.subarray(0, tree.stats.leaves), (id, k) => {
      const root = tree.root[id],
        level = tree.level[id],
        i = tree.i[id],
        j = tree.j[id],
        mask = tree.masks[k];
      let entry = previous.get(id);
      if (!entry || entry.root !== root || entry.level !== level || entry.i !== i || entry.j !== j || entry.mask !== mask) {
        const ids = rims.map((_, n) =>
          cubePoint(root, (i + (n & 1)) / 2 ** level, (j + (n >> 1)) / 2 ** level, 'none').join('/'),
        );
        entry = { root, level, i, j, mask, ids };
      }
      for (let n = 0; n < 4; n++) {
        const key = entry.ids[n];
        corners.set(key, min(corners.get(key) ?? 30, level - Number(!!(rims[n] & mask))));
      }
      current.set(id, entry);
      return entry;
    });
    previous = current;
    // A diagonal neighbour can be coarser than both edge neighbours.
    return leaves.map((entry) => {
      const { root, level, i, j, mask, ids, tile } = entry;
      if (tile && ids.every((id, k) => corners.get(id) === tile.levels[k])) return tile;
      const levels = ids.map((id) => corners.get(id)!);
      return (entry.tile = { root, level, i, j, mask, levels, key: [root, level, i, j, mask, ...levels].join('/') });
    });
  }
  return { select, generate };
}

const cells = 8,
  layers = 32;
const side = cells + 1,
  height = layers + 1,
  count = side * side * height;
const { min, max, abs, sqrt, fround } = Math;

// All tiles with the same rim mask visit the same triangular prisms.
// Store sample offsets in reference order for byte-stable indexing.
function topology(mask: number) {
  const columns = new Set<number>(),
    prisms: number[] = [];
  function column(x: number, y: number) {
    const id = (x + y * side) * height;
    columns.add(id);
    return id;
  }
  for (let x = 0; x < cells; x += 2)
    for (let y = 0; y < cells; y += 2) {
      const rim = [column(x, y)];
      if (!(y === 0 && mask & 1)) rim.push(column(x + 1, y));
      rim.push(column(x + 2, y));
      if (!(x + 2 === cells && mask & 2)) rim.push(column(x + 2, y + 1));
      rim.push(column(x + 2, y + 2));
      if (!(y + 2 === cells && mask & 4)) rim.push(column(x + 1, y + 2));
      rim.push(column(x, y + 2));
      if (!(x === 0 && mask & 8)) rim.push(column(x, y + 1));
      const mid = column(x + 1, y + 1);
      rim.forEach((a, n) => prisms.push(mid, a, rim[(n + 1) % rim.length]));
    }
  return { columns: [...columns], prisms };
}
const fans = /* @__PURE__ */ Array.from({ length: 16 }, (_, mask) => topology(mask));
const cases = /* @__PURE__ */ Array.from({ length: 16 }, (_, bits) => {
  const solid: number[] = [],
    air: number[] = [];
  for (let i = 0; i < 4; i++) (bits & (1 << i) ? solid : air).push(i);
  return { solid, air };
});

// Private scratch for one serial worker. Only the populated prefixes leave it.
// Each prism emits at most 3 tetrahedra with 4 crossings and 6 indices each.
function packedGenerator(
  R: number,
  layerM: number,
  baseLevel: number,
  warp: CubeWarp,
  profile: PlanetVolumeProfile,
): PlanetVolumeStream['generate'] {
  const maxTetra = 2 * cells * cells * layers * 3;
  const vertices = new Float32Array(maxTetra * 4 * 9),
    indices = new Uint32Array(maxTetra * 6);
  const points = new Float64Array(count * 3),
    values = new Float64Array(count);
  const residual = new Float64Array(maxTetra * 4 * 3);
  const firstAir = new Uint8Array(count),
    lastSolid = new Uint8Array(count);
  const tetraIds = new Uint16Array(4);
  // An edge spans at most two rows and one radial step. Bucket by the
  // lower sample, column distance and radial delta (-1, 0, 1).
  const slots = (2 * side + 1) * 3,
    cache = new Uint32Array(count * slots);
  const used = new Uint32Array(maxTetra * 4);
  let n = 0,
    length: number,
    level: number,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number;
  function cross(a: number, b: number) {
    const first = min(a, b),
      delta = abs(b - a);
    const cols = Math.floor((delta + 1) / height);
    const key = first * slots + cols * 3 + (delta - cols * height + 1);
    if (cache[key]) return cache[key] - 1;
    const id = n++,
      v = id * 9,
      t = values[a] / (values[a] - values[b]);
    used[id] = key;
    cache[key] = id + 1;
    for (let axis = 0; axis < 3; axis++) {
      const start = points[a * 3 + axis];
      const x = start + (points[b * 3 + axis] - start) * t;
      vertices[v + axis] = fround(x);
      vertices[v + 3 + axis] = residual[id * 3 + axis] = x - fround(x);
    }
    vertices[v + 6] = level;
    minX = min(minX, vertices[v]);
    maxX = max(maxX, vertices[v]);
    minY = min(minY, vertices[v + 1]);
    maxY = max(maxY, vertices[v + 1]);
    minZ = min(minZ, vertices[v + 2]);
    maxZ = max(maxZ, vertices[v + 2]);
    return id;
  }
  function diff(i: number, j: number, k: number) {
    return vertices[i * 9 + k] - vertices[j * 9 + k] + (residual[i * 3 + k] - residual[j * 3 + k]);
  }
  function tetra(a: number, b: number, c: number, d: number) {
    const bits =
      Number(values[a] < 0) | (Number(values[b] < 0) << 1) | (Number(values[c] < 0) << 2) | (Number(values[d] < 0) << 3);
    if (!bits || bits === 15) return;
    tetraIds[0] = a;
    tetraIds[1] = b;
    tetraIds[2] = c;
    tetraIds[3] = d;
    const { solid, air } = cases[bits];
    const s = tetraIds[solid[0]],
      p = tetraIds[air[0]];
    const x = cross(s, p);
    const y = air.length === 1 ? cross(tetraIds[solid[1]], p) : cross(s, tetraIds[air[1]]);
    const z =
      air.length === 3
        ? cross(s, tetraIds[air[2]])
        : solid.length === 3
          ? cross(tetraIds[solid[2]], p)
          : cross(tetraIds[solid[1]], tetraIds[air[1]]);
    const ax = diff(y, x, 0),
      ay = diff(y, x, 1),
      az = diff(y, x, 2);
    const bx = diff(z, x, 0),
      by = diff(z, x, 1),
      bz = diff(z, x, 2);
    const flip =
      (ay * bz - az * by) * (points[p * 3] - points[s * 3]) +
        (az * bx - ax * bz) * (points[p * 3 + 1] - points[s * 3 + 1]) +
        (ax * by - ay * bx) * (points[p * 3 + 2] - points[s * 3 + 2]) <
      0;
    indices[length++] = x;
    indices[length++] = flip ? z : y;
    indices[length++] = flip ? y : z;
    if (solid.length === 2) {
      const w = cross(tetraIds[solid[1]], p);
      indices[length++] = x;
      indices[length++] = flip ? w : z;
      indices[length++] = flip ? z : w;
    }
  }
  function compare(a: number, b: number) {
    return points[a] - points[b] || points[a + 1] - points[b + 1] || points[a + 2] - points[b + 2];
  }
  function prism(a: number, b: number, c: number, order: number) {
    if (compare(a * 3 + order, b * 3 + order) > 0) [a, b] = [b, a];
    if (compare(b * 3 + order, c * 3 + order) > 0) [b, c] = [c, b];
    if (compare(a * 3 + order, b * 3 + order) > 0) [a, b] = [b, a];
    // Only skip completely solid or empty tails. Keep internal passages.
    const start = min(firstAir[a], firstAir[b], firstAir[c]) - 1;
    const stop = max(lastSolid[a], lastSolid[b], lastSolid[c]);
    for (let k = start; k <= stop; k++) {
      tetra(a + k, b + k, c + k, c + k + 1);
      tetra(a + k, b + k, b + k + 1, c + k + 1);
      tetra(a + k, a + k + 1, b + k + 1, c + k + 1);
    }
  }
  return (tile, edits = []) => {
    for (let id = 0; id < n; id++) cache[used[id]] = 0;
    n = length = 0;
    minX = minY = minZ = Infinity;
    maxX = maxY = maxZ = -Infinity;
    level = tile.level;
    const { root, i, j, mask } = tile,
      { columns, prisms } = fans[mask];
    const size = 2 ** level,
      far = level <= baseLevel,
      top = far ? 1 : layers;
    let sample: number;
    const edit = edits.length && editedTerrainField(() => sample, edits);
    for (const index of columns) {
      const x = (index / height) % side,
        y = Math.floor(index / height / side);
      const d = cubePoint(root, (i + x / cells) / size, (j + y / cells) / size, warp);
      const scale = 1 / sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
      d[0] *= scale;
      d[1] *= scale;
      d[2] *= scale;
      const edgeX = x === 0 ? 8 : x === cells ? 2 : 0,
        edgeY = y === 0 ? 1 : y === cells ? 4 : 0;
      const lod = edgeX && edgeY ? tile.levels[Number(x > 0) + 2 * Number(y > 0)] : level - Number(!!(mask & (edgeX | edgeY)));
      const detail = min(1, max(0, (lod - baseLevel) / 2));
      const { base, value } = profile(d, detail);
      let first = height,
        last = -1;
      for (let k = 0; k <= top; k++) {
        const layer = far ? k + 6 : k;
        const h = layerM * (layer - 6.0625),
          r = R + base + h,
          p = (index + k) * 3;
        points[p] = d[0] * r;
        points[p + 1] = d[1] * r;
        points[p + 2] = d[2] * r;
        sample = value(h);
        let v = edit && detail ? sample + detail * (edit(points[p], points[p + 1], points[p + 2]) - sample) : sample;
        // Treat near-zero samples as air consistently on neighbouring tiles.
        const epsilon = min(1e-6, layerM * 1e-5);
        if (abs(v) < epsilon) v = epsilon;
        if (detail === 0 && (v < 0) !== (layer <= 6)) throw new RangeError('Base surface must cross within layer six');
        if (!Number.isFinite(r) || r <= 0 || !Number.isFinite(v) || (!k && v >= 0) || (k === top && v < 0))
          throw new RangeError('Invalid or open planet volume shell');
        values[index + k] = v;
        if (v < 0) last = k;
        else first = min(first, k);
      }
      firstAir[index] = first;
      lastSolid[index] = last;
    }
    for (let k = 0; k < prisms.length; k += 3) prism(prisms[k], prisms[k + 1], prisms[k + 2], far ? 0 : 18);
    const centre: Vec3 = [(maxX + minX) * 0.5, (maxY + minY) * 0.5, (maxZ + minZ) * 0.5];
    const dx = maxX - minX,
      dy = maxY - minY,
      dz = maxZ - minZ;
    return {
      vertices: vertices.slice(0, n * 9),
      indices: indices.slice(0, length),
      centre,
      radius: sqrt(dx * dx + dy * dy + dz * dz) * 0.5 + 1,
    };
  };
}

/**
 * Combine a nearby group of packed tiles in a common local frame. Subtract
 * the anchor before rounding to float32. No clipping or mask is implied.
 * The host must supply a fully covered footprint before replacing ground.
 */
export function rebasePlanetVolume(tiles: readonly PackedPlanetVolume[], anchorM: Vec3) {
  if (anchorM.length !== 3 || !anchorM.every(Number.isFinite)) throw new RangeError('Invalid planet volume anchor');
  const positions = new Float32Array(tiles.reduce((n, t) => n + t.vertices.length / 3, 0));
  const indices = new Uint32Array(tiles.reduce((n, t) => n + t.indices.length, 0));
  let p = 0,
    i = 0;
  for (const tile of tiles) {
    const offset = p / 3;
    const v = tile.vertices;
    for (let j = 0; j < v.length; j += 9) {
      for (let k = 0; k < 3; k++) positions[p++] = v[j + k] - anchorM[k] + v[j + k + 3];
    }
    for (const id of tile.indices) indices[i++] = offset + id;
  }
  return { anchorM: [...anchorM] as Vec3, positions, indices };
}
