import { Data3DTexture, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

/** Deterministic integer hash -> [0, 1). */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Precomputes periodic 3D cell feature points for a grid of size `cells^3`. */
function buildCellPoints(cells: number, seed: number): Float32Array {
  const pts = new Float32Array(cells * cells * cells * 3);
  let ptr = 0;
  for (let z = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        pts[ptr++] = hash3(x, y, z, seed);
        pts[ptr++] = hash3(x, y, z, seed + 17);
        pts[ptr++] = hash3(x, y, z, seed + 53);
      }
    }
  }
  return pts;
}

/**
 * Evaluates periodic inverted Worley (plump rounded cauliflower domes: 1 at cell center, 0 at cell boundary).
 * Uses `1 - d^2` style shaping so billows read as round cumulus florets rather than sharp cones.
 */
function samplePeriodicWorley(u: number, v: number, w: number, cells: number, pts: Float32Array): number {
  const gx = u * cells;
  const gy = v * cells;
  const gz = w * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fy = gy - iy;
  const fz = gz - iz;

  let minDist2 = 9.0;
  for (let dz = -1; dz <= 1; dz++) {
    let nz = iz + dz;
    if (nz < 0) nz += cells;
    else if (nz >= cells) nz -= cells;
    const zBase = nz * cells;
    for (let dy = -1; dy <= 1; dy++) {
      let ny = iy + dy;
      if (ny < 0) ny += cells;
      else if (ny >= cells) ny -= cells;
      const yBase = (zBase + ny) * cells;
      for (let dx = -1; dx <= 1; dx++) {
        let nx = ix + dx;
        if (nx < 0) nx += cells;
        else if (nx >= cells) nx -= cells;
        const p = (yBase + nx) * 3;
        const rx = dx + pts[p] - fx;
        const ry = dy + pts[p + 1] - fy;
        const rz = dz + pts[p + 2] - fz;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 < minDist2) minDist2 = d2;
      }
    }
  }
  // Smooth rounded cauliflower dome (1 at center, 0 near cell ridge).
  const t = Math.min(1, minDist2 * 1.15);
  return 1 - t;
}

/** Evaluates periodic smooth trilinear value noise on a grid of `cells^3`. */
function samplePeriodicValue(u: number, v: number, w: number, cells: number, grid: Float32Array): number {
  const gx = u * cells;
  const gy = v * cells;
  const gz = w * cells;
  const x0 = Math.floor(gx) % cells;
  const y0 = Math.floor(gy) % cells;
  const z0 = Math.floor(gz) % cells;
  const x1 = (x0 + 1) % cells;
  const y1 = (y0 + 1) % cells;
  const z1 = (z0 + 1) % cells;
  let fx = gx - Math.floor(gx);
  let fy = gy - Math.floor(gy);
  let fz = gz - Math.floor(gz);
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const at = (x: number, y: number, z: number) => grid[(z * cells + y) * cells + x];
  const c00 = at(x0, y0, z0) * (1 - fx) + at(x1, y0, z0) * fx;
  const c10 = at(x0, y1, z0) * (1 - fx) + at(x1, y1, z0) * fx;
  const c01 = at(x0, y0, z1) * (1 - fx) + at(x1, y0, z1) * fx;
  const c11 = at(x0, y1, z1) * (1 - fx) + at(x1, y1, z1) * fx;
  const c0 = c00 * (1 - fy) + c10 * fy;
  const c1 = c01 * (1 - fy) + c11 * fy;
  return c0 * (1 - fz) + c1 * fz;
}

function buildValueGrid(cells: number, seed: number): Float32Array {
  const g = new Float32Array(cells * cells * cells);
  let ptr = 0;
  for (let z = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        g[ptr++] = hash3(x, y, z, seed);
      }
    }
  }
  return g;
}

function remap01(v: number, lo: number, hi: number): number {
  if (hi <= lo) return 0.5;
  return Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
}

/**
 * Generates a tileable 3D RGBA8 Perlin-Worley cellular volume with high texels-per-cell
 * (8 to 16 texels per cell at size=64) so multi-octave world-space sampling stays crisp:
 * - R: Perlin-Worley hybrid FBM (organic billowing cumulus body)
 * - G: 4-cell rounded inverted Worley (large cauliflower domes, 16 texels/cell)
 * - B: 8-cell rounded inverted Worley (medium cauliflower florets, 8 texels/cell)
 * - A: 3-octave smooth periodic value FBM (organic 3D domain warp & wispy filaments)
 */
export function createCumulusDetail3DTexture(size = 64): Data3DTexture {
  const count = size * size * size;
  const rBuf = new Float32Array(count);
  const gBuf = new Float32Array(count);
  const bBuf = new Float32Array(count);
  const aBuf = new Float32Array(count);

  const w4 = buildCellPoints(4, 11);
  const w8 = buildCellPoints(8, 29);
  const w12 = buildCellPoints(12, 47);
  const v4 = buildValueGrid(4, 71);
  const v8 = buildValueGrid(8, 97);
  const v16 = buildValueGrid(16, 131);

  let rMin = 1e9, rMax = -1e9;
  let gMin = 1e9, gMax = -1e9;
  let bMin = 1e9, bMax = -1e9;
  let aMin = 1e9, aMax = -1e9;

  const inv = 1 / size;
  let idx = 0;
  for (let z = 0; z < size; z++) {
    const w = (z + 0.5) * inv;
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) * inv;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) * inv;
        const c4 = samplePeriodicWorley(u, v, w, 4, w4);
        const c8 = samplePeriodicWorley(u, v, w, 8, w8);
        const c12 = samplePeriodicWorley(u, v, w, 12, w12);
        const val =
          samplePeriodicValue(u, v, w, 4, v4) * 0.56 +
          samplePeriodicValue(u, v, w, 8, v8) * 0.30 +
          samplePeriodicValue(u, v, w, 16, v16) * 0.14;

        // Perlin-Worley billow hybrid (dilates smooth value noise by multi-octave Worley domes).
        const worleyFbm = c4 * 0.58 + c8 * 0.28 + c12 * 0.14;
        const perlinWorley = val * 0.42 + worleyFbm * 0.58;

        rBuf[idx] = perlinWorley;
        gBuf[idx] = c4;
        bBuf[idx] = c8;
        aBuf[idx] = val;

        if (perlinWorley < rMin) rMin = perlinWorley;
        if (perlinWorley > rMax) rMax = perlinWorley;
        if (c4 < gMin) gMin = c4;
        if (c4 > gMax) gMax = c4;
        if (c8 < bMin) bMin = c8;
        if (c8 > bMax) bMax = c8;
        if (val < aMin) aMin = val;
        if (val > aMax) aMax = val;
        idx++;
      }
    }
  }

  // Normalize each channel to full [0, 255] dynamic range for crisp carving contrast.
  const data = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const p = i * 4;
    data[p] = Math.round(remap01(rBuf[i], rMin, rMax) * 255);
    data[p + 1] = Math.round(remap01(gBuf[i], gMin, gMax) * 255);
    data[p + 2] = Math.round(remap01(bBuf[i], bMin, bMax) * 255);
    data[p + 3] = Math.round(remap01(aBuf[i], aMin, aMax) * 255);
  }

  const tex = new Data3DTexture(data, size, size, size);
  tex.format = RGBAFormat;
  tex.type = UnsignedByteType;
  tex.colorSpace = NoColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.wrapR = RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
