// Generation time, sampling cost, memory and shape statistics of the previous Moon and the geology Moon.
// node --expose-gc tools/geology/bench.mjs [seed]   Run alone for timings. The two are interleaved to share any load.
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { loadWorldgen } from './load.mjs';
import { travel } from './view.mjs';

const seed = Number(process.argv[2] ?? 42), radiusM = 200_000, scaleM = 4_000, toReal = 1737.4 / 200;
const w = await loadWorldgen();
const params = { cellCount: 3000, seed, relaxationIterations: 2, jitter: 0.15, plateCount: 3, worldProfileKind: 'moon' };
const geology = { version: 1, body: 'moon', radiusM, heightScaleM: scaleM };
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const heap = () => { gc(); gc(); const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
const spread = (n) => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.399963, r = Math.sqrt(1 - y * y); return { x: r * Math.cos(a), y, z: r * Math.sin(a) }; });

// The graph is cached after the first build, so later builds time only what differs.
const cold = performance.now(); w.buildCellPlanetWorld(params); const coldMs = performance.now() - cold;
const build = { before: [], after: [], geologyOnly: [] };
for (let i = 0; i < 7; i++) {
  let t = performance.now(); w.buildCellPlanetWorld(params); build.before.push(performance.now() - t);
  t = performance.now(); w.buildCellPlanetWorld({ ...params, geology }); build.after.push(performance.now() - t);
  t = performance.now(); w.buildPlanetGeology({ ...geology, seed }); build.geologyOnly.push(performance.now() - t);
}
const h0 = heap(); const before = w.buildCellPlanetWorld(params); const h1 = heap(); const after = w.buildCellPlanetWorld({ ...params, geology }); const h2 = heap();
const moon = after.geology;

// Coherent rows like a height bake: 1,025 samples across a 90 degree cube face.
const rows = [];
for (let r = 0; r < 24; r++) for (let i = 0; i < 1025; i++) { const a = Math.tan((i / 1024 - 0.5) * Math.PI / 2), b = Math.tan((r / 24 - 0.5) * Math.PI / 2), k = 1 / Math.hypot(a, b, 1); rows.push(r % 2 ? { x: k, y: a * k, z: b * k } : { x: -k, y: b * k, z: a * k }); }
let hint = 0;
const samplers = {
  before: (p) => { hint = w.findCellNear(before.graph, p, hint).id; return before.sampler.sampleNear(p, hint).elevation; },
  afterFull: (p) => moon.elevationM(p), after30m: (p) => moon.elevationM(p, 30), after300m: (p) => moon.elevationM(p, 300), after300mColour: (p) => moon.sample(p, 300).albedo,
};
const cost = Object.fromEntries(Object.keys(samplers).map((k) => [k, []]));
let keep = 0;
for (let i = 0; i < 9; i++) for (const [name, f] of Object.entries(samplers)) { const t = performance.now(); for (const p of rows) keep += f(p); cost[name].push((performance.now() - t) * 1000 / rows.length); }

// Slopes between point pairs, by terrain, at real-Moon distances.
const slopes = (height, isLava, baselineKm) => {
  const found = { lava: [], highland: [] }, step = baselineKm * 1000 / toReal;
  for (const [i, p] of spread(30000).entries()) {
    const q = travel(p, i * 1.7, step / radiusM);
    found[isLava(p) ? 'lava' : 'highland'].push(Math.atan(Math.abs(height(p) - height(q)) / step) * 180 / Math.PI);
  }
  return { lava: +median(found.lava).toFixed(2), highland: +median(found.highland).toFixed(2) };
};
const lavaNow = (p) => [1, 7, 8].includes(moon.sample(p, 200).unit);
const lavaThen = (p) => before.ecology.biome[w.findCellNear(before.graph, p, hint).id] === 'lunar_maria';
const slope = Object.fromEntries([0.05, 0.5, 2.7, 20].map((km) => [`${km} km`, { before: slopes((p) => samplers.before(p) * scaleM, lavaThen, km), after: slopes((p) => moon.elevationM(p), lavaNow, km) }]));

const points = spread(60000), heights = points.map((p) => moon.elevationM(p, 200)).sort((a, b) => a - b), old = points.map((p) => samplers.before(p) * scaleM).sort((a, b) => a - b);
const kinds = {}; for (const f of moon.features) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
const units = {}; for (const p of points) { const u = w.GEOLOGY_UNITS[moon.sample(p, 200).unit]; units[u] = (units[u] ?? 0) + 100 / points.length; }
const cellRadius = Math.sqrt(4 / 3000) * radiusM;
const result = {
  date: new Date().toISOString(), node: process.version, cpu: cpus()[0].model, seed,
  buildMs: { firstEver: coldMs, before: median(build.before), after: median(build.after), geologyOnly: median(build.geologyOnly) },
  microsecondsPerSample: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, { best: +Math.min(...v).toFixed(2), median: +median(v).toFixed(2) }])),
  memoryMB: { worldBefore: (h1 - h0) / 1e6, worldAfter: (h2 - h1) / 1e6, packedGeology: moon.packedBytes / 1e6 },
  heightRangeM: { before: Math.round(old.at(-1) - old[0]), after: Math.round(heights.at(-1) - heights[0]) },
  realHeightRangeKm: +((heights.at(-1) - heights[0]) * toReal / 1000).toFixed(1),
  craters: { beforeTotal: before.impactCraters.craters.length, beforeWiderThanTwoCells: before.impactCraters.craters.filter((c) => c.angularRadius * radiusM > 2 * cellRadius).length },
  features: kinds, unitPercent: units, medianSlopeDegrees: slope,
};
mkdirSync('artifacts/geology', { recursive: true });
writeFileSync(`artifacts/geology/bench-${seed}.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v), 1), keep ? '' : '');
