import { drainage } from './earth-drainage';
import type { Vec3 } from './lod-domain';
import { buildPyramid, texelPoint, type BakedHeights } from './lod-height-bake';

const saturate = (x: number) => Math.max(0, Math.min(1, x));

/** Round cell steps before drainage. Leave shared cube samples identical on both faces. */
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
        // Fold elevated cells into ranges. Low coasts keep their profiles.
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

export interface EarthTerrainOptions {
  /** Optional authored landforms between relief and river routing. Only edit texels, bounds are stale. */
  sculpt?: (surface: Pick<BakedHeights, 'layout' | 'side' | 'texels'>) => void;
  /** Skip drainage grid nodes in an authored catchment. Coordinates are grid indices divided by grid width. */
  reserved?: (face: number, u: number, v: number) => boolean;
  /** Final elevation in metres at a body-fixed unit direction, after river cuts. Use for grading pads. */
  grade?: (x: number, y: number, z: number, heightM: number) => number;
}

/**
 * Consume a fresh sphere bake in place. Keep the returned terrain for both rendering and ground queries.
 * Rebuild from the original source when changing grades. Never reshape a cached or already uploaded bake.
 * River mask bytes follow the same face-major indexing as terrain texels and describe pre-grade drainage.
 */
export function shapeEarthTerrain(baked: BakedHeights, options: EarthTerrainOptions = {}): {
  terrain: BakedHeights;
  rivers: Uint8Array;
} {
  const { side, texels, layout, faces } = baked;
  if (layout.kind !== 'sphere' || faces !== 6 || layout.k < 2 || !(layout.sizeM > 0)) {
    throw new Error('Earth relief requires a sphere bake with positive radius and k >= 2');
  }
  softenCells(baked);
  options.sculpt?.(baked);
  const rivers = drainage(baked, options.reserved);
  const grade = options.grade;
  if (grade) {
    const p: Vec3 = [0, 0, 0];
    const r = layout.sizeM;
    for (let face = 0; face < faces; face++) {
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          texelPoint(layout, face, x, y, p);
          const i = (face * side + y) * side + x;
          texels[i] = grade(p[0] / r, p[1] / r, p[2] / r, texels[i]);
        }
      }
    }
  }
  // The pyramid pads each range for selection. Report actual extrema separately, as bakeHeights does.
  let minM = Infinity, maxM = -Infinity;
  for (let i = 0; i < texels.length; i++) {
    const h = texels[i];
    if (!Number.isFinite(h)) throw new Error(`Invalid Earth elevation at texel ${i}`);
    if (h < minM) minM = h;
    if (h > maxM) maxM = h;
  }
  const start = performance.now();
  const pyramid = buildPyramid(texels, layout.k, faces);
  const pyramidMs = performance.now() - start;
  const boundM = Math.max(-Math.min(...pyramid.min[layout.k]), Math.max(...pyramid.max[layout.k]));
  return { rivers, terrain: { ...baked, pyramid, pyramidMs, minM, maxM, boundM } };
}
