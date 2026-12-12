import { drainage } from './drainage';
import { buildPyramid, texelPoint, type BakedHeights, type Vec3 } from 'triangular-engine/lod-surface/core';

export const RADIUS = 600_000;
const saturate = (x: number) => Math.max(0, Math.min(1, x));
const bell = (x: number) => Math.exp(-x * x);

// Summit x, y and footprint radii in km, dimensionless shear, rise in metres.
const peaks = [
  [62, 14, 22, 29, -0.48, 6500], [76, 24, 16, 19, 0.38, 5100],
  [47, 32, 15, 24, 0.3, 4200], [87, -4, 19, 14, 0.65, 3300],
  [55, 79, 27, 19, -0.6, 7400], [43, 92, 18, 26, 0.35, 5100],
  [21, 111, 22, 17, 0.7, 4300], [-79, 18, 23, 30, 0.4, 5800],
  [-66, 5, 15, 22, -0.3, 4300], [-96, 30, 19, 14, -0.7, 3600],
  [-85, 85, 25, 20, 0.45, 5400], [-67, 99, 21, 17, -0.6, 3900],
];

/** Warp overlapping summit footprints together so neighbouring slopes share gullies. */
function highlands(x: number, y: number): number {
  const u = x + 2.2 * Math.sin(y / 4 + x / 7) + 0.85 * Math.cos(y + x / 2);
  const v = y + 2.5 * Math.cos(x / 5 - y / 6) + Math.sin(y / 2 - x / 2);
  let rise = 0;
  for (const [cx, cy, rx, ry, shear, height] of peaks) {
    const dy = v - cy;
    if (Math.abs(dy) >= ry) continue;
    const distance = Math.sqrt(((u - cx + shear * dy) / rx) ** 2 + (dy / ry) ** 2);
    if (distance >= 1) continue;
    const flank = height * (1 - distance) ** 1.45;
    rise = Math.max(rise, flank) + 0.28 * Math.min(rise, flank);
  }
  return rise;
}

/** Kilometres in the front hemisphere's orthographic projection. Elevation in metres. */
export function inlet(x: number, y: number, bank = bankDistance(x, y)): number {
  const hills = Math.sin(x / 8 + y / 13) * 180 + Math.cos(y / 4 - x / 7) * 95 + Math.sin(x / 2 + y) * 30;
  // Leave a flat buffer around the built corridor, including the interpolation footprint.
  const fade = saturate(Math.max(-34 - x, x - 21, y - 30, 2 - y) / 11);
  const wild = fade * fade * (3 - 2 * fade);
  const fold = x + 0.55 * y + 4 * Math.sin(y / 7) + 2 * Math.cos(x / 5);
  const coves = 4.6 * Math.sin(fold / 3.8) + 1.8 * Math.cos(y / 2 - x / 2.4) + 0.8 * Math.sin(x + y);
  const coast = wild * coves + y + 39 - 55 * bell((x - 14) / 54) + 7 * Math.sin(x / 13) + hills / 45;
  const plain = Math.min(1900, coast * 53) + hills * saturate(coast / 28);
  const island = Math.max(900 - 105 * Math.hypot(x - 43, (y + 28) * 1.6), 610 - 93 * Math.hypot(x - 51, y + 24)) + hills * 1.6 + coves * 51;
  const dx = x + 53, dy = y - 64;
  const relief = wild * highlands(x, y) * saturate(coast / 14) * saturate((Math.hypot(dx, dy) - 23) / 16);
  const azimuth = Math.atan2(dy, dx);
  const r = Math.hypot(dx, dy) * (1 + 0.045 * Math.sin(5 * azimuth) + 0.03 * Math.sin(9 * azimuth));
  const gullies = Math.sin(17 * azimuth + r / 6) + 0.6 * Math.sin(31 * azimuth);
  const apron = 10300 * bell(r / 21) + (hills + 600 * gullies) * bell((r - 16) / 10);
  const rim = (2600 + 590 * Math.sin(3 * azimuth)) * bell((r - 7) / 2.5);
  const crater = 5800 * bell(r / 5);
  return Math.max(island, Math.min(plain + relief + apron + rim - crater, valley(bank, y)));
}

/** Project onto finite reaches so the fork cannot cut a step across the floodplain. */
function centre(y: number, branch: boolean): number {
  const fork = y - 39;
  const turn = branch ? 0.87 * fork + 3 * Math.sin(fork / 6) : 0;
  return -9 - 0.11 * y - 4 * Math.sin(y / 8) - 1.6 * Math.sin(y / 3.7) + turn;
}

const reaches = [false, true].flatMap(branch => {
  const start = branch ? 39 : 3;
  return Array.from({ length: (89 - start) / 2 }, (_, i) => {
    const y = start + 2 * i;
    const x = centre(y, branch);
    const dx = centre(y + 2, branch) - x;
    return { x, y, dx, branch, inverse: 1 / (4 + dx * dx) };
  });
});

function bankDistance(x: number, y: number): number {
  if (y < -22 || y > 114 || x < -50 || x > 65) return Infinity;
  let bank = Infinity;
  for (const reach of reaches) {
    const a = x - reach.x, b = y - reach.y;
    if (Math.abs(b) > 26 || Math.abs(a) > 30) continue;
    const t = saturate((a * reach.dx + b * 2) * reach.inverse);
    const along = reach.y + 2 * t;
    const width = reach.branch ? 1.22 : 1.32 + 0.85 * saturate((48 - along) / 14) + 1.55 * bell((along - 15) / 10);
    const taper = 1 - 0.35 * saturate((along - 74) / 15);
    bank = Math.min(bank, Math.hypot(a - t * reach.dx, b - t * 2) - width * taper);
  }
  // Offset the whole bank field together to keep both arms continuous at the join.
  return bank + 0.28 * Math.sin(x * 1.2 + y / 3) + 0.21 * Math.cos(y * 1.4 - x / 2);
}

function valley(bank: number, y: number): number {
  // A steep wet edge, shallow floodplain and rounded valley shoulders.
  const d = Math.max(0, bank);
  const bed = Math.max(-640, Math.min(0, bank) * 410);
  const floodplain = 270 * (1 - Math.exp(-d / 0.85)) + 26 * d;
  const shoulders = 2600 * (1 - bell(d / 13)) + 60 * Math.max(0, d - 14) ** 2;
  return bed + floodplain + shoulders + 38 * Math.max(0, y - 85) ** 2;
}

/** Round cell steps before placing the bay. Leave shared cube samples identical on both faces. */
function softenCells({ layout, side, faces, texels }: BakedHeights): void {
  const point: Vec3 = [0, 0, 0];
  const radius = 10;
  const width = radius * 2 + 1;
  const horizontal = new Float32Array(side * side);
  const blurred = new Float32Array(side * side);
  for (let face = 0; face < faces; face++) {
    const start = face * side * side;
    for (let y = 0; y < side; y++) {
      const row = y * side;
      let sum = 0;
      for (let x = 0; x < side; x++) {
        sum += texels[start + row + x];
        if (x >= width) sum -= texels[start + row + x - width];
        if (x >= width - 1) horizontal[row + x - radius] = sum / width;
      }
    }
    for (let x = radius; x < side - radius; x++) {
      let sum = 0;
      for (let y = 0; y < side; y++) {
        sum += horizontal[y * side + x];
        if (y >= width) sum -= horizontal[(y - width) * side + x];
        if (y >= width - 1) blurred[(y - radius) * side + x] = sum / width;
      }
    }
    // Bend contours a few texels, then interpolate so fractional shifts do not staircase.
    const pad = radius + 6;
    const vertical = new Float64Array(side);
    for (let x = pad; x < side - pad; x++) vertical[x] = 3 * Math.cos(x / 11 + face) + 1.6 * Math.sin(x / 4);
    for (let y = pad; y < side - pad; y++) {
      const shift = 3 * Math.sin(y / 8 + face) + 1.4 * Math.cos(y / 3);
      for (let x = pad; x < side - pad; x++) {
        const u = x + shift, v = y + vertical[x];
        const k = Math.floor(v) * side + Math.floor(u);
        const a = u - Math.floor(u), b = v - Math.floor(v);
        const h = (blurred[k] * (1 - a) + blurred[k + 1] * a) * (1 - b)
          + (blurred[k + side] * (1 - a) + blurred[k + side + 1] * a) * b;
        const t = saturate((Math.min(x, y, side - 1 - x, side - 1 - y) - pad) / 18);
        const index = start + y * side + x;
        const base = texels[index] + (h - texels[index]) * t;
        texels[index] = base;
        if (base <= 300) continue;
        // Fold elevated cells into ranges. Low coasts and the authored bay keep their profiles.
        texelPoint(layout, face, x, y, point);
        const east = point[0] / 1000, north = point[1] / 1000, z = point[2] / 1000;
        const along = east + north * 0.52 - z * 0.73;
        const across = north - east * 0.38 + z * 0.81;
        const warp = 12 * Math.sin(across / 16) + 7 * Math.cos(z / 13 + east / 9);
        const field = Math.sin((along + warp) / 15) + Math.cos((across - warp) / 12)
          + 0.48 * Math.sin((along + across) / 6) + 0.23 * Math.cos((along - across) / 3);
        const ridge = 1 / (1 + 2.8 * field * field);
        const crest = 0.55 + 0.25 * Math.sin(across / 11 + z / 22) + 0.2 * Math.cos(along / 8);
        texels[index] += t * saturate((base - 300) / 1100) * ridge * crest * 5100;
      }
    }
  }
}
/** Place the bay over the softened planet and rebuild selection bounds. */
export function shapeBay(baked: BakedHeights) {
  const channels = new Uint8Array(baked.side ** 2);
  softenCells(baked);
  const { side, texels, layout, faces } = baked;
  const point: Vec3 = [0, 0, 0];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      texelPoint(layout, 4, i, j, point);
      const x = point[0] / 1000, y = point[1] / 1000;
      const t = saturate((240 - Math.hypot(x, y)) / 100);
      if (!t) continue;
      const index = (4 * side + j) * side + i;
      const bank = bankDistance(x, y);
      // Fade the estuary into salt water and feather the bank into adjacent soil.
      const estuary = saturate((y + 1) / 21);
      channels[j * side + i] = Math.round(255 * saturate(1 - bank / 3) * estuary);
      texels[index] += (inlet(x, y, bank) - texels[index]) * t * t * (3 - 2 * t);
    }
  }
  const rivers = drainage(baked);
  const bay = 4 * side * side;
  for (let i = 0; i < channels.length; i++) rivers[bay + i] = Math.max(rivers[bay + i], channels[i]);
  const pyramid = buildPyramid(texels, layout.k, faces);
  const minM = Math.min(...pyramid.min[layout.k]);
  const maxM = Math.max(...pyramid.max[layout.k]);
  return { rivers, terrain: { ...baked, pyramid, minM, maxM, boundM: Math.max(-minM, maxM) } };
}
