// Dense demonstration world. No height mesh, detached rocks or prefabricated arches.
export const grid = { radiusM: 410, bottomM: -58, topM: 102, level: 3, cells: 24, layers: 32, warp: 'equal-angle' };
export const durations = [6000, 5400, 4400, 4900, 4600, 4800, 6000, 4300];
const { sin, cos, sqrt, abs, min, max } = Math;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const length = (x, y) => sqrt(x * x + y * y);

export const sites = [];
for (let row = 0; row < 7; row++) {
  const count = [12, 10, 10, 6, 6, 1, 1][row];
  const lat = [0, 1, -1, 2, -2, 3, -3][row] * Math.PI / 6;
  for (let i = 0; i < count; i++) {
    const lon = (i + (row ? 0.37 * row : 0)) * 2 * Math.PI / count;
    sites.push({
      up: [sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat)],
      east: [cos(lon), 0, -sin(lon)],
      north: [-sin(lon) * sin(lat), cos(lat), -cos(lon) * sin(lat)],
      type: (i + row * 3) % 7, scale: row ? 0.81 + 0.16 * sin(i * 7 + row) : 1,
    });
  }
}

export function local(id, u, v, h) {
  const { up, east, north } = sites[id];
  return up.map((n, k) => n * (grid.radiusM + h) + east[k] * u + north[k] * v);
}

// Through a ridge centred on the +X face, crossing both tile axes.
export const bore = { mode: 'cut', fromM: local(3, 0, -61, 27), toM: local(3, 0, 61, 27), radiusM: 16 };

export function landform(type, u, v, h, rough) {
  const r = length(u, v);
  switch (type) {
    case 0: { // Wave-cut sandstone arch and asymmetric stacks
      const rock = max(abs(u) - 71, abs(v + 5 * sin(u / 25)) - 20, h - 54 - 0.0038 * u * u - 5 * sin(u / 14));
      const arch = 32 - length(u, max(0, h - 6) * 1.04);
      return min(h + 16, max(rock, arch) + rough, max(length(u - 56, v - 38) - 12, h - 39));
    }
    case 1: { // Stacked cap rocks, with deep undercuts
      let s = h - 3;
      for (let i = -1; i <= 1; i++) {
        const top = 77 - i * i * 20 + 8 * i;
        const d = length(u - i * 48 - 3 * sin(h / 18), v - 21 * i * i);
        const width = 11 + 4 * cos(h / 5) + 13 * smooth((h - top + 21) / 8) + max(0, 18 - h);
        s = min(s, max(d - width + rough * 0.55, h - top));
      }
      return s;
    }
    case 2: // Truncated cone, crater and rising flank tube
      return max(h - max(4, min(101 - r * 1.12, 28 + r * 2.6)) + rough,
        min(12 - length(u, h - 20 + v * 0.19), -v));
    case 3: // Raised mesa for the cross-tile excavation
      return min(h - 3, max(length(u * 0.69, v) - 37 - max(0, 24 - h) * 0.65, h - 64) + rough);
    case 4: { // Winding slot canyon, wider below the rim
      const wall = abs(u - 14 * sin(v / 32) - 3 * sin(v / 8));
      const gap = 17 + 14 * Math.exp(-(((h - 20) / 15) ** 2));
      return min(h - 1, max(gap - wall, h - 54 - 8 * sin(v / 21)) + rough);
    }
    case 5: // Cave with a skylight and a side passage
      return max(h - max(5, 69 - 0.008 * r * r) + rough, min(19 - length(u, h - 23), 30 - v),
        min(15 - length(u, v - 7), h - 21), 12 - length(v, h - 20));
    default: // Twin basalt mesas
      return min(h - 2, max(length(abs(u) - 32, v * 0.74) - 22 - max(0, 21 - h), h - 53 - u / 5) + rough);
  }
}

// Choose by direction, never by tile. Fade to the same rolling terrain before
// reaching a neighbour's footprint. Features can span any number of tiles.
export function landscape(x, y, z) {
  const radius = sqrt(x * x + y * y + z * z);
  const h = radius - grid.radiusM;
  const k = grid.radiusM / radius;
  x *= k;
  y *= k;
  z *= k;
  const dot = a => a[0] * x + a[1] * y + a[2] * z;
  let best = -Infinity, site;
  for (let i = 0; i < sites.length; i++) {
    const d = dot(sites[i].up);
    if (d > best) { best = d; site = sites[i]; }
  }
  const u = dot(site.east), v = dot(site.north);
  const rough = 2 * sin(x / 9 + z / 12) * cos(y / 7 - x / 13) + sin(y / 5 + z / 6);
  const plain = h - 6 - 12 * sin(x / 59 + y / 78) * cos(z / 45) + rough;
  const w = smooth((95 - length(u, v)) / 20);
  if (!w) return plain;
  const s = site.scale;
  const shape = landform(site.type, u / s, v / s, h / s, rough) * s;
  return plain + w * (shape - plain);
}
