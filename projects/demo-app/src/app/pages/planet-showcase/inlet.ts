import { buildPyramid, texelPoint, type BakedHeights, type Vec3 } from 'triangular-engine/lod-surface/core';

export const RADIUS = 600_000;
const saturate = (x: number) => Math.max(0, Math.min(1, x));
const bell = (x: number) => Math.exp(-x * x);

/** Kilometres in the front hemisphere's orthographic projection. Elevation in metres. */
export function inlet(x: number, y: number, bank = bankDistance(x, y)): number {
  const hills = Math.sin(x / 8 + y / 13) * 180 + Math.cos(y / 4 - x / 7) * 95 + Math.sin(x / 2 + y) * 30;
  const coast = y + 39 - 55 * bell((x - 14) / 54) + 7 * Math.sin(x / 13) + hills / 45;
  const plain = Math.min(1900, coast * 53) + hills * saturate(coast / 28);
  const island = Math.max(900 - 105 * Math.hypot(x - 43, (y + 28) * 1.6), 610 - 93 * Math.hypot(x - 51, y + 24)) + hills * 1.6;
  const dx = x + 53, dy = y - 64;
  const azimuth = Math.atan2(dy, dx);
  const r = Math.hypot(dx, dy) * (1 + 0.045 * Math.sin(5 * azimuth) + 0.03 * Math.sin(9 * azimuth));
  const gullies = Math.sin(17 * azimuth + r / 6) + 0.6 * Math.sin(31 * azimuth);
  const apron = 10300 * bell(r / 21) + (hills + 600 * gullies) * bell((r - 16) / 10);
  const rim = (2600 + 590 * Math.sin(3 * azimuth)) * bell((r - 7) / 2.5);
  const crater = 5800 * bell(r / 5);
  return Math.max(island, Math.min(plain + apron + rim - crater, valley(bank, y)));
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

/** Replace only the interior of +Z, preserving the shared cube edges and rebuilding selection bounds. */
export function shapeBay(baked: BakedHeights, channels: Uint8Array): BakedHeights {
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
  const pyramid = buildPyramid(texels, layout.k, faces);
  const minM = Math.min(...pyramid.min[layout.k]);
  const maxM = Math.max(...pyramid.max[layout.k]);
  return { ...baked, pyramid, minM, maxM, boundM: Math.max(-minM, maxM) };
}
