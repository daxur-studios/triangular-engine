import type { BakedHeights } from './lod-height-bake';

/** Route inland samples to the sea on a coarse grid, then cut valleys and return the bank mask.
 * Each face drains independently. Keep the shared edge and reserved areas clear. */
export function drainage({ side, texels }: Pick<BakedHeights, 'side' | 'texels'>, reserved?: (face: number, u: number, v: number) => boolean): Uint8Array {
  const mask = new Uint8Array(texels.length);
  const step = 4, n = (side - 1) / step + 1;
  const count = n * n;
  const cost = new Float64Array(count);
  const height = new Float32Array(count);
  // Reuse one face of scratch space. Overlapping bends take the deepest cut
  // exactly once, independent of the order in which tributaries are visited.
  const cut = new Float32Array(side * side);
  const bed = new Float32Array(count);
  const friction = new Uint8Array(count);
  const px = new Float32Array(count), py = new Float32Array(count);
  const downstream = new Int32Array(count);
  const area = new Uint32Array(count);
  const order = new Int32Array(count);
  const neighbours = [-1, 1, -n, n, -n-1, -n+1, n-1, n+1];
  for (let face = 0; face < 6; face++) {
    const base = face * side * side;
    cut.fill(0);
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
          reserved?.(face, x / n, y / n)) {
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
    // Accumulate catchment first so the whole downstream profile is known
    // before sampling curves. Keep the channel above sea level until its mouth.
    for (let t = used - 1; t >= 0; t--) {
      const i = order[t], j = downstream[i];
      if (j >= 0) area[j] += area[i];
      const depth = Math.min(410, 48 + Math.sqrt(area[i]) * 12);
      bed[i] = Math.max(0, height[i] - Math.min(height[i] * 0.65, depth));
    }
    for (let t = used - 1; t >= 0; t--) {
      const i = order[t], j = downstream[i];
      if (j >= 0 && area[i] >= 26) bed[j] = Math.min(bed[j], bed[i]);
    }
    while (used) {
      const i = order[--used], j = downstream[i];
      if (j < 0) continue;
      if (area[i] < 26) continue;
      // Join midpoints via the shared downstream control point. All branches
      // meet on the same tangent. Water nodes stay fixed inside the outlet.
      const k = downstream[j];
      const endX = k < 0 ? px[j] : (px[j] + px[k]) / 2;
      const endY = k < 0 ? py[j] : (py[j] + py[k]) / 2;
      const startX = (px[i] + px[j]) / 2, startY = (py[i] + py[j]) / 2;
      const width = Math.min(2.4, 0.27 + Math.sqrt(area[i] / 340));
      // Ease into the next reach without letting a large trunk inflate a
      // small tributary. At a junction the trunk already paints the join.
      const gain = Math.min(10, area[j] - area[i]);
      const startZ = (bed[i] + bed[j]) / 2;
      const endZ = k < 0 ? 0 : (bed[j] + bed[k]) / 2;
      const sections = Math.ceil(Math.hypot(endX - startX, endY - startY) * 2) || 1;
      for (let t = 0; t <= sections; t++) {
        const r = t / sections, q = 1 - r;
        const x = q*q*startX + 2*q*r*px[j] + r*r*endX;
        const y = q*q*startY + 2*q*r*py[j] + r*r*endY;
        const strength = Math.min(1, (area[i] - 26 + gain * r) / 36);
        const radius = width * (k < 0 ? 1 + r * 0.6 : 1);
        const floor = q*q*startZ + 2*q*r*bed[j] + r*r*endZ;
        const margin = radius + 3.5;
        const reach = margin * margin;
        for (let v = Math.max(1, Math.ceil(y - margin)); v <= y + margin && v < side - 1; v++) {
          for (let u = Math.max(1, Math.ceil(x - margin)); u <= x + margin && u < side - 1; u++) {
            const squared = (x - u) ** 2 + (y - v) ** 2;
            if (squared > reach) continue;
            const distance = Math.sqrt(squared);
            const local = v * side + u;
            const index = base + local;
            // Broad smooth shoulders, with a flatter channel along the centre.
            const w = Math.min(1, (margin - distance) / (margin - radius * 0.65));
            const delta = (texels[index] - floor) * strength * w*w*(3 - 2*w);
            if (delta > cut[local]) cut[local] = delta;
            // Flatten the centre of the profile so sub-texel movement of a
            // narrow stream doesn't turn into repeated pale dots after filtering.
            const ink = strength * Math.min(1, 0.76 + (radius * radius - squared) * 0.20);
            if (ink <= 0) continue;
            mask[index] = Math.max(mask[index], Math.round(255 * ink));
          }
        }
      }
    }
    for (let i = 0; i < cut.length; i++) {
      if (cut[i] > 0) texels[base + i] = texels[base + i] - Math.min(cut[i], texels[base + i] * 0.999);
    }
  }
  return mask;
}
