import { buildPyramid, texelPoint, type BakedHeights, type Vec3 } from 'triangular-engine/lod-surface/core';

export const RADIUS = 600_000;
const saturate = (x: number) => Math.max(0, Math.min(1, x));
const bell = (x: number) => Math.exp(-x * x);

/** Kilometres in the front hemisphere's orthographic projection. Elevation in metres. */
export function inlet(x: number, y: number): number {
  const hills = Math.sin(x / 8 + y / 13) * 180 + Math.cos(y / 4 - x / 7) * 95 + Math.sin(x / 2 + y) * 30;
  const coast = y + 39 - 55 * bell((x - 14) / 54) + 7 * Math.sin(x / 13) + hills / 45;
  const plain = Math.min(1900, coast * 53) + hills * saturate(coast / 28);
  const island = Math.max(900 - 105 * Math.hypot(x - 43, (y + 28) * 1.6), 610 - 93 * Math.hypot(x - 51, y + 24)) + hills * 1.6;
  const r = Math.hypot(x + 52, y - 72);
  const cone = 12400 * bell(r / 23) - 6700 * bell(r / 5) + hills * bell(r / 30);
  const channel = x + 9 + 0.11 * y + 4 * Math.sin(y / 8) + 1.6 * Math.sin(y / 3.7);
  const width = 1.65 + 1.7 * saturate(1 - y / 64);
  const branch = Math.abs(channel - (y - 39) * 0.85 - 2 * Math.sin((y - 39) / 5));
  const distance = Math.min(Math.abs(channel) - width, y > 39 ? branch - 1.85 : Infinity);
  const bed = Math.max(-520, distance * 330) + Math.max(0, y - 74) * 370;
  return Math.max(island, Math.min(plain + cone, bed + cone * saturate(distance / 8)));
}

/** Replace only the interior of +Z, preserving the shared cube edges and rebuilding selection bounds. */
export function shapeBay(baked: BakedHeights): BakedHeights {
  const { side, texels, layout, faces } = baked;
  const point: Vec3 = [0, 0, 0];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      texelPoint(layout, 4, i, j, point);
      const x = point[0] / 1000, y = point[1] / 1000;
      const t = saturate((240 - Math.hypot(x, y)) / 100);
      if (!t) continue;
      const index = (4 * side + j) * side + i;
      texels[index] += (inlet(x, y) - texels[index]) * t * t * (3 - 2 * t);
    }
  }
  const pyramid = buildPyramid(texels, layout.k, faces);
  const minM = Math.min(...pyramid.min[layout.k]);
  const maxM = Math.max(...pyramid.max[layout.k]);
  return { ...baked, pyramid, minM, maxM, boundM: Math.max(-minM, maxM) };
}
