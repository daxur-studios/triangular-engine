import type { BakedHeights } from 'triangular-engine/lod-surface/core';

/** Route inland samples to the sea on a coarse grid, then paint the full-resolution bank mask.
 * Each face drains independently. Keep the shared edge and the authored bay clear. */
export function drainage({ side, texels }: BakedHeights): Uint8Array {
  const mask = new Uint8Array(texels.length);
  const step = 4, n = (side - 1) / step + 1;
  const count = n * n;
  const cost = new Float64Array(count);
  const height = new Float32Array(count);
  const friction = new Uint8Array(count);
  const px = new Float32Array(count), py = new Float32Array(count);
  const downstream = new Int32Array(count);
  const area = new Uint32Array(count);
  const order = new Int32Array(count);
  const neighbours = [-1, 1, -n, n, -n-1, -n+1, n-1, n+1];
  for (let face = 0; face < 6; face++) {
    const base = face * side * side;
    cost.fill(Infinity);
    downstream.fill(-1);
    area.fill(1);
    // Integer travel costs allow an ascending bucket queue. Penalise uphill escape
    // from a depression more heavily than travelling along its floor.
    const queue: number[][] = [];
    for (let i = 0; i < count; i++) {
      const x = i % n, y = Math.floor(i / n);
      height[i] = texels[base + step * (y * side + x)];
      if (!x || !y || x === n - 1 || y === n - 1 ||
          (face === 4 && Math.hypot(x - n / 2, y - n / 2) < n * 0.19)) {
        cost[i] = -1;
        continue;
      }
      // Broad bands of softer ground steer routes across otherwise flat plateaus.
      const a = Math.sin(x * 0.62 + Math.sin(y * 0.4) * 2 + face);
      const b = Math.cos(y * 0.55 + Math.sin(x * 0.35) * 2);
      friction[i] = Math.round(10 * (1 + a * b) ** 2);
      const bend = height[i] <= 0 ? 0 : step * 0.34;
      px[i] = x * step + bend * Math.sin(0.85 * y + 0.74 * x);
      py[i] = y * step + bend * Math.cos(0.95 * x - 0.71 * y);
      if (height[i] <= 0) {
        cost[i] = 0;
        (queue[0] ??= []).push(i);
      }
    }
    let used = 0;
    for (let d = 0; d < queue.length; d++) {
      const bucket = queue[d];
      if (!bucket) continue;
      for (const i of bucket) {
        if (cost[i] !== d) continue;
        order[used++] = i;
        for (let k = 0; k < neighbours.length; k++) {
          const j = i + neighbours[k];
          if (cost[j] <= d) continue;
          const climb = Math.max(0, height[i] - height[j]);
          const next = d + Math.round((8 + friction[j] + height[j] / 160) * (k < 4 ? 1 : Math.SQRT2) + climb / 2);
          if (next >= cost[j]) continue;
          cost[j] = next;
          downstream[j] = i;
          (queue[next] ??= []).push(j);
        }
      }
    }
    while (used) {
      const i = order[--used], j = downstream[i];
      if (j < 0) continue;
      area[j] += area[i];
      if (area[i] < 26) continue;
      // Join midpoints via the shared downstream control point. All branches
      // meet on the same tangent. Water nodes stay fixed inside the outlet.
      const k = downstream[j];
      const endX = k < 0 ? px[j] : (px[j] + px[k]) / 2;
      const endY = k < 0 ? py[j] : (py[j] + py[k]) / 2;
      const startX = (px[i] + px[j]) / 2, startY = (py[i] + py[j]) / 2;
      const width = Math.min(2.4, 0.27 + Math.sqrt(area[i] / 340));
      const strength = Math.min(1, (area[i] - 26) / 36);
      const sections = Math.ceil(Math.hypot(endX - startX, endY - startY) * 2) || 1;
      for (let t = 0; t <= sections; t++) {
        const r = t / sections, q = 1 - r;
        const x = q*q*startX + 2*q*r*px[j] + r*r*endX;
        const y = q*q*startY + 2*q*r*py[j] + r*r*endY;
        const radius = width * (k < 0 ? 1 + r * 0.6 : 1);
        const margin = radius + 1.4;
        for (let v = Math.max(1, Math.ceil(y - margin)); v <= y + margin && v < side - 1; v++) {
          for (let u = Math.max(1, Math.ceil(x - margin)); u <= x + margin && u < side - 1; u++) {
            const distance = Math.sqrt((x - u) ** 2 + (y - v) ** 2);
            const ink = strength * Math.min(1, 0.63 + (radius - distance) * 0.48);
            if (ink <= 0) continue;
            const index = base + v * side + u;
            mask[index] = Math.max(mask[index], Math.round(255 * ink));
          }
        }
      }
    }
  }
  return mask;
}
