import { domainPoint, type BakedHeights, type LocalGrade, type Vec3 } from 'triangular-engine/lod-surface/core';
import { computeScatterPixelFadeBand } from 'triangular-engine/scatter';

export const sizes = [0.22, 2, 5, 8, 11, 21] as const;
export const modes = ['Terrain', 'Paint', 'Meshes', 'Auto'] as const;
export type DetailMode = typeof modes[number];
export const extent = 256;

export function coverage(size: number, distance: number, focalPixels: number) {
  const { startM, endM } = computeScatterPixelFadeBand(size,
    { pixelPerDistance: 1 / focalPixels, startPixels: 12, endPixels: 4 });
  const t = Math.max(0, Math.min(1, (distance - startM) / (endM - startM)));
  return 1 - t * t * (3 - 2 * t);
}

// Require a dry neighbourhood, then rank for low relief, side lighting and river access.
export function valleySite({ side, layout, texels }: BakedHeights, rivers: Uint8Array, sun: Vec3) {
  const point: Vec3 = [0,0,0], up: Vec3 = [0,0,0];
  let best = Infinity;
  let site: LocalGrade | undefined;
  for (let f = 0; f < 6; f++) for (let j = 8; j < side - 8; j += 4) {
    for (let i = 8; i < side - 8; i += 4) {
      const a = (f * side + j) * side + i;
      const h = texels[a];
      if (h < 90 || h > 900 || rivers[a]) continue;
      let relief = 0, wet = false, access = 0;
      for (const offset of [-side, 0, side]) for (let x = -1; x <= 1; x++) {
        const k = a + offset + x;
        relief = Math.max(relief, Math.abs(texels[k] - h));
        wet ||= texels[k] < 60 || !!rivers[k];
        access = Math.max(access, rivers[a + 5 * (offset + x)]);
      }
      if (wet || relief > 90) continue;
      domainPoint(layout, f, i / (side - 1), j / (side - 1), point, up);
      const light = up[0]*sun[0] + up[1]*sun[1] + up[2]*sun[2];
      if (light < 0.55 || light > 0.87 || Math.abs(up[1]) > 0.65) continue;
      const score = relief + Math.abs(light - 0.76) * 80 - access / 5;
      if (score < best) {
        best = score;
        site = { direction: [...up], heightM: h, radiusM: 118, shoulderM: 100 };
      }
    }
  }
  return site;
}

export function randomStream(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const lane = (z: number) => Math.sin(z / 22) * 4 + 0.00076 * z * z;
export interface Feature {
  id: string;
  kind: 'house' | 'hall' | 'tree' | 'pine' | 'rock';
  x: number;
  z: number;
  band: number;
  width: number;
  depth: number;
  height: number;
  tone: number;
}

export function village(seed: number) {
  const features: Feature[] = [];
  const lots = randomStream(seed + 1);
  const add = (f: Feature) => features.push(f);
  add({ id: 'hall', kind: 'hall', x: -17, z: -9, width: 12, depth: 21, height: 7.3, band: 5, tone: 0 });
  for (const sign of [-1, 1]) for (let row = -4; row <= 4; row++) {
    if (sign < 0 && (row === -1 || row === 0) || row === 3 && sign > 0) continue;
    const z = row * 14 + lots() * 3;
    const width = 6 + lots() * 2;
    add({ id: 'lot-' + sign + '-' + row, kind: 'house', x: lane(z) + sign * (10 + lots() * 3), z,
      width, depth: 7 + lots() * 3, height: lots() < 0.28 ? 5.6 : 3.25, band: 3, tone: lots() });
  }
  // Jittered woodland patches leave both the lane and the market gardens clear.
  for (let iz = -18; iz <= 18; iz++) for (let ix = -18; ix <= 18; ix++) {
    const key = (iz + 20) * 43 + ix + 20;
    const rand = randomStream(seed ^ Math.imul(key, 2654435761));
    const x = ix * 5.8 + rand() * 3.6, z = iz * 5.8 + rand() * 3.6;
    if (Math.hypot(x,z) > 108 || Math.abs(x - lane(z)) < (Math.abs(z) < 66 ? 24 : 7)) continue;
    const edge = Math.sin(z / 12) * 9 + Math.cos(x / 14) * 6;
    const field = x > 18 && x < 68 && z > -39 && z < 51;
    if (field || (x > -35 + edge && x < 45 + edge && Math.abs(z) < 76 + edge && rand() > 0.13)) continue;
    if (rand() > 0.80) continue;
    // Break up the outer tree line into fingers of wood and open grass.
    const margin = 82 + 14 * Math.sin(x/17) + 12 * Math.cos(z/13) + 10 * Math.sin((x+z)/8);
    if (Math.hypot(x,z) > margin + 20 * (rand()-0.25)) continue;
    const pine = rand() < (x < 0 ? 0.55 : 0.17);
    const width = 3 + rand() * 4;
    add({ id: 'tree-' + key, kind: pine ? 'pine' : 'tree', x,z,width,depth: width,
      height: width * (pine ? 2.3 : 1.45), band: width < 4.8 ? 2 : 4, tone: rand() });
  }
  const rock = randomStream(seed + 503);
  for (let i = 0; i < 510; i++) {
    const z = (rock() - 0.5) * 172;
    const big = i < 66;
    const side = rock() < 0.5 ? -1 : 1;
    const x = lane(z) + side * (big ? 28 + rock() * 42 : 2.1 + rock() * 1.45);
    if (Math.hypot(x,z) > 92 || big && x > 20 && z > -39 && z < 51) continue;
    const width = (big ? 2.4 : 0.25) * (0.45 + rock());
    add({ id: 'stone-' + i, kind: 'rock', x,z,width,depth: width * 0.84,
      height: width * 0.62, band: big ? 1 : 0, tone: rock() });
  }
  return features;
}
