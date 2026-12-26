import { editedTerrainField, generateTerrainVolumeMesh, type ITerrainVolumeEdit, type ITerrainVolumeMesh } from 'triangular-engine/terrain/core';
import { cubePoint, FACE_FRAMES, warpCoordinate, type CubeWarp, type NeighbourCell, type Vec3 } from './lod-domain';

/** A radial shell of equal-resolution volume tiles. One shared grid per planet at a given level. */
export interface PlanetVolumeGrid {
  /** Reference radius in metres. */
  readonly radiusM: number;
  /** Lowest and highest altitude in metres. Keep the bottom solid and the top empty. */
  readonly bottomM: number;
  readonly topM: number;
  /** 2^level tiles along each side of each cube face. */
  readonly level: number;
  /** Equal on both tangential axes, including across face rotations. */
  readonly cells: number;
  /** Cells through the thickness of the shell. */
  readonly layers: number;
  /** Same projection as the ordinary surface. */
  readonly warp: CubeWarp;
}

/** A curved tile has no rectangular replacement bounds. Positions are relative to its centre anchor. */
export interface PlanetVolumeMesh extends Pick<ITerrainVolumeMesh, 'anchorM' | 'positions' | 'indices'> {
  /** Body-axis field normals, shared in direction across independently generated rims. */
  readonly normals: Float32Array;
}

function check(g: PlanetVolumeGrid): void {
  if (![g.radiusM, g.bottomM, g.topM].every(Number.isFinite) || !(g.radiusM > 0 && g.radiusM + g.bottomM > 0 &&
      g.topM > g.bottomM && Number.isFinite(g.radiusM + g.topM)) ||
      !Number.isInteger(g.level) || g.level < 0 || g.level > 30 ||
      !Number.isInteger(g.cells) || g.cells < 1 || !Number.isInteger(g.layers) || g.layers < 1 ||
      (g.warp !== 'none' && g.warp !== 'equal-angle')) {
    throw new RangeError('Invalid planet volume grid');
  }
}

function point(g: PlanetVolumeGrid, face: number, u: number, v: number, height: number, p: Vec3): void {
  cubePoint(face, u, v, g.warp, p);
  const scale = (g.radiusM + height) / Math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
  p[0] *= scale;
  p[1] *= scale;
  p[2] *= scale;
}

// Even a stroke outside a tile can shift an interpolated crossing without changing
// any signs. Truncate distances one cell away and include that band in invalidation.
function band(g: PlanetVolumeGrid): number {
  return Math.max((g.topM - g.bottomM) / g.layers, 2 * (g.radiusM + g.topM) / (2 ** g.level * g.cells));
}

function normalStep(g: PlanetVolumeGrid): number {
  return 0.5 * Math.min((g.topM - g.bottomM) / g.layers, g.radiusM / (2 ** g.level * g.cells));
}

/**
 * Generate one tile from a shared body-space field (negative metres in solid).
 * Strokes are in metres relative to the planet centre. Keep their replay order.
 * Matching neighbours sample the same boundary even across rotated cube faces.
 * Run off-thread. The local volume sample and triangle budgets apply per tile.
 * Throws if the solid reaches above the shell or a cut opens its bottom.
 */
export function generatePlanetVolumeTile(
  g: PlanetVolumeGrid, tile: NeighbourCell, sample: (x: number, y: number, z: number) => number,
  edits: readonly ITerrainVolumeEdit[] = [],
): PlanetVolumeMesh {
  check(g);
  const { root, i, j } = tile;
  const count = 2 ** g.level;
  if (![root, i, j].every(Number.isInteger) || root < 0 || root >= 6 || i < 0 || i >= count || j < 0 || j >= count) {
    throw new RangeError('Invalid planet volume tile');
  }
  const anchorM: Vec3 = [0, 0, 0], p: Vec3 = [0, 0, 0];
  point(g, root, (i + 0.5) / count, (j + 0.5) / count, 0, anchorM);
  const project = (x: number, y: number, z: number) => {
    point(g, root, (i + x / g.cells) / count, (j + y / g.cells) / count,
      g.bottomM + (g.topM - g.bottomM) * (z / g.layers), p);
  };
  const edited = editedTerrainField(sample, edits);
  const limit = band(g);
  const field = (x: number, y: number, z: number) => Math.max(-limit, Math.min(limit, edited(x, y, z)));
  // Mesh in grid units. U cross V points outwards, so the radial axis is last.
  const cells: Vec3 = [g.cells, g.cells, g.layers];
  const { positions, indices } = generateTerrainVolumeMesh({ anchorM, minM: [0, 0, 0], maxM: cells, cells },
    (x, y, z) => {
      project(x, y, z);
      const value = field(p[0], p[1], p[2]);
      if ((z === 0 && value >= 0) || (z === g.layers && value < 0)) {
        throw new RangeError('Terrain crosses the planet volume shell. Expand the altitude range.');
      }
      return value;
    });
  // Geometry normals see only half the triangles on a shared edge. Sample
  // the field across the edge instead, even when the neighbour is unloaded.
  const normals = new Float32Array(positions.length);
  const d = normalStep(g);
  for (let k = 0; k < positions.length; k += 3) {
    project(positions[k], positions[k + 1], positions[k + 2]);
    const [x, y, z] = p;
    const nx = field(x + d, y, z) - field(x - d, y, z);
    const ny = field(x, y + d, z) - field(x, y - d, z);
    const nz = field(x, y, z + d) - field(x, y, z - d);
    const length = Math.hypot(nx, ny, nz);
    const scale = length || Math.hypot(x, y, z);
    normals[k] = (length ? nx : x) / scale;
    normals[k + 1] = (length ? ny : y) / scale;
    normals[k + 2] = (length ? nz : z) / scale;
    for (let a = 0; a < 3; a++) positions[k + a] = p[a] - anchorM[a];
  }
  return { anchorM, positions, indices, normals };
}

/**
 * Visit a conservative set of tiles affected by a body-space stroke, including
 * unloaded ones. Traverse only near the stroke. Swap all affected live tiles together.
 */
export function* planetVolumeEditTiles(g: PlanetVolumeGrid, edit: ITerrainVolumeEdit): Generator<NeighbourCell> {
  check(g);
  editedTerrainField(() => 0, [edit]); // Validate before descending.
  const { fromM: [a, b, c], toM } = edit;
  const dx = toM[0] - a, dy = toM[1] - b, dz = toM[2] - c;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  const p: Vec3 = [0, 0, 0];
  const centre = (g.bottomM + g.topM) / 2;
  const radius = edit.radiusM + band(g) + normalStep(g);
  const margin = radius + (g.topM - g.bottomM) / 2;
  function* visit(root: number, level: number, i: number, j: number): Generator<NeighbourCell> {
    const n = 2 ** level;
    point(g, root, (i + 0.5) / n, (j + 0.5) / n, centre, p);
    const x = p[0] - a, y = p[1] - b, z = p[2] - c;
    const t = lengthSq ? Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / lengthSq)) : 0;
    // The change in direction per unit U or V is bounded by 2 for either
    // projection (equal angle <= pi/2). Bound the path along both half sides.
    const reach = margin + 2 * (g.radiusM + centre) / n;
    if ((x - dx * t) ** 2 + (y - dy * t) ** 2 + (z - dz * t) ** 2 > reach ** 2) return;
    // Tall shells make the sphere test loose. Reject a capsule wholly
    // outside any side plane of the tile's radial pyramid.
    const { n: normal, u, v } = FACE_FRAMES[root];
    const outside = (axis: Vec3, edge: number, sign: number) => {
      const w = warpCoordinate(edge / n, g.warp);
      const px = sign * (axis[0] - w * normal[0]);
      const py = sign * (axis[1] - w * normal[1]);
      const pz = sign * (axis[2] - w * normal[2]);
      const distance = px * a + py * b + pz * c;
      return distance + Math.max(0, px * dx + py * dy + pz * dz) < -radius * Math.sqrt(1 + w * w);
    };
    if (outside(u, i, 1) || outside(u, i + 1, -1) || outside(v, j, 1) || outside(v, j + 1, -1)) return;
    if (level === g.level) {
      yield { root, i, j };
      return;
    }
    for (let q = 0; q < 4; q++) yield* visit(root, level + 1, 2 * i + (q & 1), 2 * j + (q >> 1));
  }
  for (let root = 0; root < 6; root++) yield* visit(root, 0, 0, 0);
}
