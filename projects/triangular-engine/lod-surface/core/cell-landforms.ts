import { cross, dot, normalize, type IPlanetGraphCore, type IVec3 } from 'triangular-engine/worldgen';
import type { EarthTerrainOptions } from './earth-terrain';
import type { Vec3 } from './lod-domain';
import { bakeSide, texelPoint } from './lod-height-bake';

/** Broad relief in metres on a fixed Voronoi graph. Paths follow adjacent cell centres.
 * Radius is the distance to the outer edge, including the shoulders of a path.
 * Relief is positive, measured from the original ground to the rim, crest or canyon floor. */
export type CellLandform =
  | { readonly kind: 'volcano'; readonly cell: number; readonly radiusM: number;
      readonly reliefM: number; readonly rimRadiusM: number; readonly craterDepthM: number }
  | { readonly kind: 'canyon' | 'ridge'; readonly cells: readonly number[];
      readonly radiusM: number; readonly reliefM: number };

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function positive(m: number): boolean {
  return Number.isFinite(m) && m > 0;
}

function compile(graph: IPlanetGraphCore, form: CellLandform) {
  const { kind, radiusM, reliefM } = form;
  if (!positive(radiusM) || !positive(reliefM)) throw Error('Invalid landform dimensions');
  if (kind === 'volcano') {
    if (!positive(form.rimRadiusM) || form.rimRadiusM >= radiusM || !positive(form.craterDepthM)) {
      throw Error('Invalid volcano rim or depth');
    }
  } else if ((kind !== 'canyon' && kind !== 'ridge') || !Array.isArray(form.cells) || form.cells.length < 2) {
    throw Error('Expected a ridge or canyon path through neighbouring cells');
  }
  const ids = kind === 'volcano' ? [form.cell] : form.cells;
  const points = Array.from(ids, (id, i) => {
    const cell = graph.cells[id];
    if (!Number.isInteger(id) || !cell || (i && !cell.neighbors.includes(ids[i - 1]))) {
      throw Error('Invalid or disconnected landform cell ' + id);
    }
    const centre = cell.center;
    if (!(Math.abs(dot(centre, centre) - 1) < 1e-6)) throw Error('Expected a unit cell centre');
    return { ...centre };
  });

  // A point whose projection falls outside an arc is closest to an endpoint.
  // Take the minimum over the whole path before shaping, including at bends.
  const arcs = points.slice(1).map((b, i) => {
    const a = points[i], normal = cross(a, b);
    if (dot(normal, normal) < 1e-24) throw Error('Ambiguous landform arc');
    const axis = normalize(normal);
    return { axis, start: cross(axis, a), end: cross(b, axis) };
  });
  function distance(p: IVec3): number {
    let squared = 4;
    for (const a of points) {
      squared = Math.min(squared, (p.x - a.x) ** 2 + (p.y - a.y) ** 2 + (p.z - a.z) ** 2);
    }
    let angle = 2 * Math.asin(Math.min(1, Math.sqrt(squared) / 2));
    for (const arc of arcs) {
      if (dot(p, arc.start) >= 0 && dot(p, arc.end) >= 0) {
        angle = Math.min(angle, Math.asin(Math.min(1, Math.abs(dot(p, arc.axis)))));
      }
    }
    return angle;
  }

  const rim = kind === 'volcano' ? form.rimRadiusM : 0;
  const depth = kind === 'volcano' ? form.craterDepthM : 0;
  function displacement(d: number): number {
    if (d >= radiusM) return 0;
    if (d < rim) return reliefM - depth * smooth(1 - d / rim);
    const t = (radiusM - d) / (radiusM - rim);
    return kind === 'canyon' ? -reliefM * smooth(Math.min(1, t * 1.4)) : reliefM * smooth(t);
  }
  return { radiusM, distance, displacement };
}

/**
 * Create the sculpt callback for shapeEarthTerrain. Apply once on a fresh sphere bake
 * before drainage and grading. Overlapping features add in recipe order. Store the
 * definitions with the graph parameters and recreate this function inside the worker.
 * A height bake represents the outer surface only. Choose widths large enough to
 * resolve the floor, rim and shoulders at the chosen bake resolution.
 */
export function cellLandformSculpt(graph: IPlanetGraphCore, forms: readonly CellLandform[]):
  NonNullable<EarthTerrainOptions['sculpt']> {
  const features = forms.map(form => compile(graph, form));
  return ({ layout, side, texels }) => {
    const r = layout.sizeM;
    if (layout.kind !== 'sphere' || !positive(r) || side !== bakeSide(layout.k) || texels.length !== 6 * side * side) {
      throw Error('Expected a complete sphere bake');
    }
    if (!features.length) return;
    const p: IVec3 = { x: 0, y: 0, z: 0 };
    const scratch: Vec3 = [0, 0, 0];
    function at(face: number, x: number, y: number): void {
      texelPoint(layout, face, x, y, scratch);
      p.x = scratch[0] / r;
      p.y = scratch[1] / r;
      p.z = scratch[2] / r;
    }
    // Skip distant blocks. The cube component changes by at most pi per face
    // width (both warps). Unit projection from a cube face cannot increase
    // path length. Distance to any fixed path changes at most that much.
    const block = 16, reach = r * Math.PI * Math.SQRT2 * (block / 2) / (side - 1);
    const nearby: typeof features = [];
    for (let f = 0; f < 6; f++) {
      for (let j = 0; j < side; j += block) for (let i = 0; i < side; i += block) {
        at(f, Math.min(i + block / 2, side - 1), Math.min(j + block / 2, side - 1));
        nearby.length = 0;
        for (const feature of features) {
          if (feature.distance(p) * r <= reach + feature.radiusM) nearby.push(feature);
        }
        if (!nearby.length) continue;
        for (let y = j; y < Math.min(j + block, side); y++) for (let x = i; x < Math.min(i + block, side); x++) {
          at(f, x, y);
          const index = (f * side + y) * side + x;
          let height = texels[index];
          for (const feature of nearby) height += feature.displacement(feature.distance(p) * r);
          texels[index] = height;
        }
      }
    }
  };
}
