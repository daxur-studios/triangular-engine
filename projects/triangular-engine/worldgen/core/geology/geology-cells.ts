import type { CraterCellLandform } from '../impact-craters';
import { IPlanetGraphCell, IPlanetGraphCore } from '../planet-graph';
import { findCellAt } from '../sample-elevation';
import { dot, IVec3, normalize } from '../vec3';
import { GEOLOGY_UNITS, GeologyUnit, IGeologyFeature, IPlanetGeology } from './planet-geology';

const LANDFORM: Readonly<Record<GeologyUnit, CraterCellLandform>> = {
  highland: 'none', mare: 'lunar_maria', ridge: 'lunar_maria', dome: 'lunar_maria', channel: 'none',
  crater_floor: 'crater_floor', crater_wall: 'crater_rim', crater_peak: 'crater_peak', ejecta: 'ejecta',
};

/** What each map cell contains. The geology itself never depends on the cells. */
export interface IGeologyCells {
  /** Mean height per cell in metres above the datum. */
  readonly elevationM: readonly number[];
  /** Most common landform per cell. */
  readonly landform: readonly CraterCellLandform[];
}

/** Averages the geology over each cell, for maps, biomes and other per-cell data. */
export function summarizeGeologyCells(graph: IPlanetGraphCore, geology: IPlanetGeology): IGeologyCells {
  const footprintM = (geology.config.radiusM * Math.sqrt((4 * Math.PI) / graph.cells.length)) / 4;
  const elevationM: number[] = [], landform: CraterCellLandform[] = [];
  for (const { center, corners } of graph.cells) {
    const votes = new Map<CraterCellLandform, number>();
    let sum = 0, best: CraterCellLandform = 'none';
    const points = [center, ...corners.map((c) => normalize({ x: c.x + center.x, y: c.y + center.y, z: c.z + center.z }))];
    for (const point of points) {
      const sample = geology.sample(point, footprintM), found = LANDFORM[GEOLOGY_UNITS[sample.unit]!];
      sum += sample.elevationM;
      votes.set(found, (votes.get(found) ?? 0) + 1);
      if (votes.get(found)! > (votes.get(best) ?? 0)) best = found;
    }
    elevationM.push(sum / points.length);
    landform.push(best);
  }
  return { elevationM, landform };
}

/** Straight-line distance from a point to a cell edge, on the unit sphere's scale. */
function edgeDistance(p: IVec3, a: IVec3, b: IVec3): number {
  const ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey + (p.z - a.z) * ez) / (ex * ex + ey * ey + ez * ez || 1)));
  return Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t, p.z - a.z - ez * t);
}

function touches(cell: IPlanetGraphCell, center: IVec3, chord: number): boolean {
  return cell.corners.some((a, i) => edgeDistance(center, a, cell.corners[(i + 1) % cell.corners.length]!) <= chord);
}

/** Ids of every map cell a feature lies in, in ascending order. One crater can cover hundreds. */
export function cellsOfFeature(graph: IPlanetGraphCore, geology: IPlanetGeology, feature: IGeologyFeature): number[] {
  const found = new Set<number>();
  const cover = (center: IVec3, radiusRad: number): void => {
    const chord = 2 * Math.sin(Math.min(Math.PI, radiusRad) / 2);
    const start = findCellAt(graph, center), open = [start], seen = new Set([start.id]);
    while (open.length > 0) {
      const cell = open.pop()!;
      if (cell !== start && dot(cell.center, center) < Math.cos(Math.min(Math.PI, radiusRad)) && !touches(cell, center, chord)) continue;
      found.add(cell.id);
      for (const id of cell.neighbors) if (!seen.has(id)) { seen.add(id); open.push(graph.cells[id]!); }
    }
  };
  if (!feature.path) cover(feature.center, feature.radiusM / geology.config.radiusM);
  else {
    const spacing = Math.sqrt((4 * Math.PI) / graph.cells.length) / 8;
    feature.path.forEach((a, i, path) => {
      const b = path[i + 1] ?? a, steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / spacing));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        cover(normalize({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }), 0);
      }
    });
  }
  return [...found].sort((a, b) => a - b);
}
