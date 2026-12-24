// Draws the previous Moon and the geology Moon from the same cameras, orbit to ground.
// node tools/geology/pictures.mjs [seed] [new|old|both]
import { mkdirSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadWorldgen } from './load.mjs';
import { renderView, sheet, travel } from './view.mjs';

export const RADIUS_M = 200_000;
/** The consumer's height scale for its Moon today: 2 % of the radius per elevation unit. */
export const OLD_HEIGHT_SCALE_M = 4_000;

export function newGround(w, seed) {
  const geology = w.buildPlanetGeology({ version: 1, body: 'moon', seed, radiusM: RADIUS_M });
  return { geology, ground: (d, f, out) => geology.sample(d, f, out) };
}
export function oldGround(w, seed) {
  const world = w.buildCellPlanetWorld({ cellCount: 3000, seed, relaxationIterations: 2, jitter: 0.15, plateCount: 3, worldProfileKind: 'moon' });
  let hint = 0;
  return { world, ground: (d, f, out) => {
    hint = w.findCellNear(world.graph, d, hint).id;
    const s = world.sampler.sampleNear(d, hint);
    out.elevationM = (s.elevation - world.eMax) * OLD_HEIGHT_SCALE_M;
    out.albedo = world.ecology.biome[hint] === 'lunar_maria' ? 0.07 : 0.155;
  } };
}

/** A fresh, large crater close to a lava plain gives the descent something to look at. */
export function landmark(geology) {
  const mare = geology.features.filter((f) => f.kind === 'mare' && f.radiusM > 25_000);
  const score = (c) => Math.min(...mare.map((m) => Math.abs(Math.acos(c.center.x * m.center.x + c.center.y * m.center.y + c.center.z * m.center.z) * RADIUS_M - m.radiusM * 0.8)));
  return geology.features.filter((f) => f.kind === 'crater' && f.time > 0.85 && f.radiusM > 3_000 && f.radiusM < 6_500 && f.center.x > 0.3).sort((a, b) => score(a) - score(b))[0];
}

export function cameras(target) {
  const { center, radiusM: r } = target, sunFrom = (g, bearing, up) => { const d = travel(g, bearing, Math.PI / 2 - up); return d; };
  const back = (distance) => travel(center, Math.PI, distance / RADIUS_M);
  const low = sunFrom(center, 1.75, 0.3);
  const n = { x: 1, y: 0, z: 0 }, f = { x: -1, y: 0, z: 0 };
  const orbit = (at) => ({ at, altitudeM: 700_000, bearing: 0, pitch: -Math.PI / 2 + 1e-4, fov: 0.48 });
  return [
    { label: 'Near side, high sun', camera: orbit(n), sun: sunFrom(n, 1.2, 1.1) },
    { label: 'Near side, half lit', camera: orbit(n), sun: sunFrom(n, 1.57, 0.05) },
    { label: 'Far side', camera: orbit(f), sun: sunFrom(f, 1.4, 0.55) },
    { label: '45 km up', camera: { at: back(45_000), altitudeM: 45_000, bearing: 0, pitch: -0.75, fov: 0.8 }, sun: low },
    { label: '9 km up', camera: { at: back(r + 11_000), altitudeM: 9_000, bearing: 0, pitch: -0.5, fov: 0.8 }, sun: low },
    { label: '1.2 km up', camera: { at: back(r + 1_500), altitudeM: 1_200, bearing: 0, pitch: -0.32, fov: 0.9 }, sun: low },
    { label: '100 m up, crater rim', camera: { at: back(r * 1.02), altitudeM: 100, bearing: 0, pitch: -0.16, fov: 0.95 }, sun: low },
    { label: 'Standing, 2 m', camera: { at: back(r * 1.9), altitudeM: 2, bearing: 0.4, pitch: -0.06, fov: 0.95 }, sun: low },
  ];
}

if (!isMainThread && workerData?.view !== undefined) {
  const w = await import(workerData.module), made = newGround(w, workerData.seed);
  const view = cameras(landmark(made.geology))[workerData.view];
  const { ground } = workerData.which === 'new' ? made : oldGround(w, workerData.seed);
  parentPort.postMessage({ label: view.label, view: renderView(ground, RADIUS_M, view.camera, view.sun, 560, 400) });
} else if (isMainThread && process.argv[1].endsWith('pictures.mjs')) {
  const seed = Number(process.argv[2] ?? 42), mode = process.argv[3] ?? 'both';
  const module = (await loadWorldgen()).url;
  mkdirSync('artifacts/geology', { recursive: true });
  const jobs = (mode === 'both' ? ['old', 'new'] : [mode]).flatMap((which) => Array.from({ length: 8 }, (_, view) => ({ which, view })));
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { ...jobs[i], seed, module } });
        worker.once('message', resolve); worker.once('error', reject);
      });
    }
  }));
  const cells = results.map((r, i) => ({ view: { ...r.view, pixels: Buffer.from(r.view.pixels) }, label: `${jobs[i].which === 'new' ? 'New' : 'Before'} · ${r.label}` }));
  const file = `artifacts/geology/moon-${seed}-${mode}.webp`;
  await sheet(cells, 4, file);
  console.log(file, cells.map((c) => `${c.label}: ${c.view.samples} samples ${Math.round(c.view.ms)} ms`).join('\n'));
}
