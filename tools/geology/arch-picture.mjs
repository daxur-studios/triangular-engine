// Draws the arch standing on the real generated rim, by marching rays through the shared ground and arch functions.
// node tools/geology/arch-picture.mjs [site.json]   Writes artifacts/geology/arch-<seed>.webp and prints fit checks.
import { mkdirSync, readFileSync } from 'node:fs';
import { loadWorldgen } from './load.mjs';
import { frame } from './arch-site.mjs';
import { archDistance, joinGround } from './arch-shape.mjs';
import { sheet } from './view.mjs';

const site = JSON.parse(readFileSync(process.argv[2] ?? 'tools/geology/moon-rim-arch.json', 'utf8'));
const w = await loadWorldgen('arch-picture'), geology = w.buildPlanetGeology(site.geology), R = site.geology.radiusM;
const c = site.crater, crater = { center: { x: c.centre[0], y: c.centre[1], z: c.centre[2] }, radiusM: c.radiusM };
const anchor = { x: site.anchor.direction[0], y: site.anchor.direction[1], z: site.anchor.direction[2] };
const f = frame(geology, crater, 0, 0, anchor), base = f.height(0, 0), arch = archDistance(site.arch);

// Heights are baked into three grids so each picture costs lookups instead of geology samples.
const grid = (half, n, footprint) => {
  const h = new Float32Array(n * n), step = 2 * half / (n - 1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = f.height(i * step - half, j * step - half, footprint) - base;
  return (x, z) => {
    const u = (x + half) / step, v = (z + half) / step, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return undefined;
    const a = u - i, b = v - j, o = j * n + i;
    return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b;
  };
};
const near = grid(500, 420, site.footprintM), middle = grid(3_000, 600, 10), far = grid(14_000, 700, 40);
/** Height above local ground, allowing for the body's curvature. */
const above = (x, y, z) => { const r = R + base, k = r / (r + y), g = near(x * k, z * k) ?? middle(x * k, z * k) ?? far(x * k, z * k); return g === undefined ? Infinity : Math.hypot(x, r + y, z) - r - g; };
const { clearM, halfWidthM, heightM, offsetM, halfThicknessM, rootM } = site.arch, reach = [halfWidthM + 12, heightM + 12, halfThicknessM[0] + 8];
/** Distance to a box around the arch. Away from the box it stands in for the arch, which costs far more to evaluate. */
const box = (x, y, z) => Math.hypot(Math.max(0, Math.abs(x - offsetM) - reach[0]), Math.max(0, y - reach[1]), Math.max(0, Math.abs(z) - reach[2]));
const solid = (x, y, z) => { const g = above(x, y, z), b = box(x, y, z); return b > 20 ? Math.min(b, g) : joinGround(arch(x, y, z), g); };

/** Full distance for the fit checks. `solid` only promises never to overshoot. */
const exact = (x, y, z) => joinGround(arch(x, y, z), above(x, y, z));

const norm = (a) => { const k = 1 / Math.hypot(...a); return a.map((v) => v * k); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const march = (o, d, limit) => { for (let t = 0.5, i = 0; t < limit && i < 400; i++) { const s = solid(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (s < 0.05 + t * 0.0006) return t; if (s === Infinity) return; t += Math.max(0.3, s * 0.6); } };

function picture(eye, target, fov, sun, width = 640, height = 400) {
  const start = performance.now(), forward = norm(target.map((v, i) => v - eye[i])), right = norm(cross(forward, [0, 1, 0])), up = cross(right, forward);
  const focal = height / 2 / Math.tan(fov / 2), pixels = Buffer.alloc(width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const a = (i + 0.5 - width / 2) / focal, b = (height / 2 - j - 0.5) / focal, d = norm(forward.map((v, k) => v + right[k] * a + up[k] * b));
    const t = march(eye, d, 20_000);
    if (t === undefined) continue;
    const p = eye.map((v, k) => v + d[k] * t), e = Math.max(0.6, t * 0.002), at = solid(...p);
    const n = norm([solid(p[0] + e, p[1], p[2]) - at, solid(p[0], p[1] + e, p[2]) - at, solid(p[0], p[1], p[2] + e) - at]);
    const lit = Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]);
    const shadow = lit > 0 && march(p.map((v, k) => v + n[k] * (1 + t * 0.003)), sun, 5_000) !== undefined ? 0 : 1;
    pixels[j * width + i] = Math.round(255 * Math.min(1, 0.02 + 0.75 * lit * shadow) ** (1 / 2.2));
  }
  return { pixels, width, height, ms: performance.now() - start };
}

// Fit: the widest ball that can fly straight through, how deep the legs are buried and what a ray through the middle hits.
let ball = { radiusM: 0 };
for (let y = 10; y < 110; y += 2) { let r = Infinity; for (let z = -300; z <= 300; z += 5) r = Math.min(r, exact(0, y, z)); if (r > ball.radiusM) ball = { radiusM: +r.toFixed(1), atHeightM: y }; }
let buried = Infinity;
for (let x = offsetM - reach[0]; x <= offsetM + reach[0]; x += 6) for (let z = -reach[2]; z <= reach[2]; z += 6) {
  const g = f.height(x, z) - base;
  if (arch(x, g, z) < 0) buried = Math.min(buried, g + rootM);
}
const through = (y) => march([0, y, 3000], [0, 0, -1], 6000);
console.log(JSON.stringify({ largestCraftRadius: ball, leastLegBurialM: +buried.toFixed(1), rayThroughMiddleHits: through(site.arch.clearM / 2) ?? null, rayAtCrownHits: through((clearM + heightM) / 2) ?? null, anchorHeightError: +(base - site.anchor.elevationM).toFixed(3) }));

const sun = norm([-0.75, 0.42, 0.5]), y = site.arch.clearM * 0.5;
const views = [
  ['Approach from outside, 900 m away', [60, y + 40, 900], [0, y, 0], 0.5],
  ['From inside the crater', [-150, -40, -700], [0, y, 0], 0.55],
  ['Along the rim', [620, 190, 260], [0, y * 0.7, 0], 0.55],
  ['Crater and arch from 3 km', [1500, 900, 2700], [0, -80, -700], 0.75],
];
const cells = views.map(([label, eye, target, fov]) => ({ label, view: picture(eye, target, fov, sun) }));
mkdirSync('artifacts/geology', { recursive: true });
const file = `artifacts/geology/arch-${site.geology.seed}.webp`;
await sheet(cells, 2, file);
console.log(file, cells.map((v) => Math.round(v.view.ms)).join(' / '), 'ms');
