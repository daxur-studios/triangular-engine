import { domainPoint, type BakedHeights, type LocalGrade, type Vec3 } from 'triangular-engine/lod-surface/core';
import { computeScatterPixelFadeBand } from 'triangular-engine/scatter';

export const sizes = [0.22, 2, 5, 8, 11, 21] as const;
// Miniature units are art-directed. Only the scene boundary converts them to metres.
export const miniatureScale = 512;
export const miniatureSizes = [0.32, 3, 8, 15, 16, 44] as const;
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
export function valleySite({ side, layout, texels }: BakedHeights, rivers: Uint8Array, sun: Vec3, miniature = false) {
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
        site = { direction: [...up], heightM: h, radiusM: miniature ? 118 * miniatureScale : 118, shoulderM: miniature ? 32 * miniatureScale : 100 };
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
  kind: 'house' | 'hall' | 'tree' | 'pine' | 'rock' | 'bridge';
  x: number;
  z: number;
  band: number;
  width: number;
  depth: number;
  height: number;
  tone: number;
  /** Uniform enlargement of the architectural details, already included in the bounds. */
  modelScale?: number;
  /** Local street frontage for a building, or deck bearing in the x,z plane. */
  streetX?: number;
  landmark?: 'market' | 'keep' | 'spire';
  bearing?: number;
}

export function village(seed: number, miniature = false) {
  if (miniature) return miniatureVillage(seed);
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

// A landmark, two short terraces and clumps of oversized trees read across several zoom levels.
function miniatureVillage(seed: number) {
  const features: Feature[] = [];
  const lots = randomStream(seed+1);
  const hall = 2.1;
  features.push({ id:'hall', kind:'hall', x:-21, z:-8, width:12*hall, depth:21*hall,
    height:7.3*hall, band:5, tone:0, modelScale:hall });
  for (const [side, rows] of [[-1,[-46,31,53]], [1,[-51,-30,-10,12,34,54]]] as const) {
    for (const z of rows) {
      const scale = 1.7 + lots()*0.24;
      const width = (6.8+lots()*1.3)*scale;
      const depth = (7.5+lots()*1.4)*scale;
      const x = lane(z)+side*(width/2+6.4+lots()*2.2);
      features.push({ id:'home-'+side+'-'+z, kind:'house', x,z, width,depth,
        height:(lots()<0.34?5.6:3.6)*scale, band:3, tone:lots(), modelScale:scale });
    }
  }
  for (let i=-10;i<=10;i++) for (let j=-10;j<=10;j++) {
    const key = (i+10)*21+j+10;
    const rng = randomStream(seed ^ Math.imul(key,2654435761));
    const x = 10*i + rng()*6-3, z = 10*j + rng()*6-3;
    const radius = Math.hypot(x,z);
    const margin = 93 + Math.sin(x/14)*10 + Math.cos(z/12)*9;
    if (radius > Math.min(margin,103) || Math.abs(x-lane(z)) < 12) continue;
    if (x>0 && x<79 && z>-51 && z<54) continue;
    if (features.some(f => f.modelScale && Math.abs(x-f.x)<f.width/2+9 && Math.abs(z-f.z)<f.depth/2+8)) continue;
    if (rng() < 0.14) continue;
    const pine = rng() < (x<0 ? 0.5 : 0.2);
    const width = 7+rng()*7;
    features.push({id:'tree-'+key,kind:pine?'pine':'tree',x,z,width,depth:width,
      height:width*(pine?1.73:1.15),band:width<10?2:4,tone:rng()});
  }
  const rng = randomStream(seed+503);
  for (let i=0; i<200; i++) {
    const z = (rng()-0.5)*184;
    const large = i<38;
    const x = lane(z)+(rng()<0.5?-1:1)*(large?42+rng()*43:3.5+rng()*1.25);
    if (Math.hypot(x,z)>100 || (large && x>0 && x<76 && Math.abs(z)<50)) continue;
    const width = (large?3.7:0.39)*(0.45+rng());
    features.push({id:'stone-'+i,kind:'rock', x,z,width,depth:width*0.84,height:width*0.62,band:large?1:0,tone:rng()});
  }
  return features;
}
