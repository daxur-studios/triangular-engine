import {
  bakeSide,
  buildPyramid,
  cellPlanetSampler,
  cellPlanetWorld,
  sampleProbes,
  shapeEarthTerrain,
  texelPoint,
  type BakeLayout,
  type CellPlanetDescription,
  type Vec3,
} from 'triangular-engine/lod-surface/core';
import { Vector3 } from 'three';
import { develop, packMap } from './settled-world';

export interface FaceJob {
  layout: BakeLayout;
  planet: CellPlanetDescription;
  first: number;
  count: number;
}

/** Keep the engine's canonical edge coordinates and float32 storage, even across worker boundaries. */
export function sampleFaces({ layout, planet, first, count }: FaceJob) {
  const { world, buildMs } = cellPlanetWorld(planet);
  const sampler = cellPlanetSampler(world, planet.heightScaleM);
  const side = bakeSide(layout.k);
  const texels = new Float32Array(count * side * side);
  const point: Vec3 = [0, 0, 0];
  const times: number[] = [];
  for (let face = first, index = 0; face < first + count; face++) {
    const start = performance.now();
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        texelPoint(layout, face, x, y, point);
        texels[index++] = sampler(point[0], point[1], point[2]);
      }
    }
    times.push(performance.now() - start);
  }
  return { first, texels, times, buildMs, probes: first === 0 ? sampleProbes(layout, sampler) : undefined };
}

export interface DevelopmentJob {
  layout: BakeLayout;
  parts: ReturnType<typeof sampleFaces>[];
  seed: number;
  sun: Vec3;
  count: number;
  density: number;
}

/** Assemble all six faces before applying the original drainage and settlement rules. */
export function finishWorld({ layout, parts, seed, sun, count, density }: DevelopmentJob) {
  const start = performance.now();
  const side = bakeSide(layout.k);
  const texels = new Float32Array(6 * side * side);
  parts.sort((a, b) => a.first - b.first);
  const times = parts.flatMap((p) => p.times);
  let next = 0;
  for (const part of parts) {
    if (part.first !== next || part.texels.length !== part.times.length * side * side)
      throw Error('Invalid terrain section');
    texels.set(part.texels, next * side * side);
    next += part.times.length;
  }
  const probes = parts[0]?.probes;
  if (next !== 6 || !probes) throw Error('Incomplete globe');
  let minM = Infinity,
    maxM = -Infinity;
  for (const h of texels) {
    if (!Number.isFinite(h)) throw Error('Non-finite terrain');
    minM = Math.min(minM, h);
    maxM = Math.max(maxM, h);
  }
  const began = performance.now();
  const pyramid = buildPyramid(texels, layout.k, 6);
  const { terrain: baked, rivers } = shapeEarthTerrain({
    layout,
    side,
    faces: 6,
    texels,
    pyramid,
    minM,
    maxM,
    boundM: Math.max(-Math.min(...pyramid.min[layout.k]), Math.max(...pyramid.max[layout.k])),
    bakeMsPerFace: times,
    pyramidMs: performance.now() - began,
  });
  const shapeMs = performance.now() - start;
  const plan = develop(baked, rivers, seed, new Vector3(...sun), count, density);
  const { searchMs, routeMs, forestMs } = plan;
  return { baked, rivers, probes, map: packMap(plan), shapeMs, searchMs, routeMs, forestMs };
}
