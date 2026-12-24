// Draws the frames of a before/after and orbit-to-ground film on the CPU.
// node tools/geology/film.mjs <outDir> <comparison seconds,descent seconds> [seed]
import { existsSync, mkdirSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { loadWorldgen } from './load.mjs';
import { cameras, landmark, newGround, oldGround, RADIUS_M } from './pictures.mjs';
import { image, renderView, travel } from './view.mjs';

const FPS = 12, W = 960, H = 540;
const text = (x, y, s, size = 22) => `<text x="${x}" y="${y}" font-family="Arial" font-size="${size}" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke">${s}</text>`;
const compose = (layers, words, file) => sharp({ create: { width: W, height: H, channels: 3, background: '#000' } })
  .composite([...layers, { input: Buffer.from(`<svg width="${W}" height="${H}">${words}</svg>`), left: 0, top: 0 }]).jpeg({ quality: 92 }).toFile(file);
const scaled = (view, width, height) => image(view).resize(width, height).png().toBuffer();

/** Altitude, distance short of the target and pitch along the descent, eased between stops. */
function descent(target) {
  const r = target.radiusM;
  const stops = [[600_000, 60_000, -1.45], [180_000, 75_000, -1.28], [45_000, 45_000, -0.75], [9_000, r + 11_000, -0.5], [1_200, r + 1_500, -0.32], [110, r * 1.02, -0.16]];
  return (t) => {
    const at = Math.min(stops.length - 1.0001, t * (stops.length - 1)), i = Math.floor(at), f = at - i;
    const curve = (k, map, back) => {
      const p = [stops[Math.max(0, i - 1)], stops[i], stops[i + 1], stops[Math.min(stops.length - 1, i + 2)]].map((s) => map(s[k]));
      const m1 = (p[2] - p[0]) / 2, m2 = (p[3] - p[1]) / 2, f2 = f * f, f3 = f2 * f;
      return back((2 * f3 - 3 * f2 + 1) * p[1] + (f3 - 2 * f2 + f) * m1 + (3 * f2 - 2 * f3) * p[2] + (f3 - f2) * m2);
    };
    const same = (v) => v;
    return { at: travel(target.center, Math.PI, curve(1, Math.log, Math.exp) / RADIUS_M), altitudeM: Math.max(110, curve(0, Math.log, Math.exp)), pitch: curve(2, same, same), bearing: 0, fov: 0.85 };
  };
}

if (!isMainThread) {
  const { module, seed, out } = workerData, w = await import(module);
  const moons = new Map(), moon = (s) => moons.get(s) ?? moons.set(s, newGround(w, s)).get(s);
  let before;
  const target = landmark(moon(seed).geology), low = cameras(target)[4].sun, path = descent(target);
  const heights = new Map();
  /** Ground under the camera, averaged along the path so small craters do not shake it. */
  const baseAt = (frame, frames) => {
    let sum = 0, weight = 0;
    for (let k = -12; k <= 12; k++) {
      const f = Math.max(0, Math.min(frames - 1, frame + k)), c = path(f / (frames - 1)), g = Math.exp(-k * k / 60);
      if (!heights.has(f)) heights.set(f, moon(seed).geology.elevationM(c.at, Math.max(60, c.altitudeM * 0.05)));
      sum += g * heights.get(f); weight += g;
    }
    return sum / weight;
  };
  parentPort.on('message', async ({ shot, frame, frames }) => {
    const file = `${out}/${shot}_${String(frame).padStart(4, '0')}.jpg`, t = frames > 1 ? frame / (frames - 1) : 0;
    if (shot === 'a') {
      before ??= oldGround(w, seed);
      const at = travel({ x: 1, y: 0, z: 0 }, Math.PI / 2, -0.35 + 0.7 * t), sun = travel({ x: 1, y: 0, z: 0 }, 1.57, 0.95);
      const camera = { at, altitudeM: 700_000, bearing: 0, pitch: -Math.PI / 2 + 1e-4, fov: 0.48 };
      const layers = [];
      for (const [i, ground] of [before.ground, moon(seed).ground].entries()) layers.push({ input: await scaled(renderView(ground, RADIUS_M, camera, sun, 400, 400), 480, 480), left: i * 480, top: 40 });
      await compose(layers, text(24, 36, "Before: today's Moon") + text(504, 36, 'New Moon'), file);
    } else if (shot === 'b') {
      const camera = { ...path(t), baseM: baseAt(frame, frames) }, a = camera.altitudeM, blend = Math.max(0, Math.min(1, (a - 48_000) / 30_000));
      const draw = async (far) => scaled(renderView(moon(seed).ground, RADIUS_M, { ...camera, far, rows: 560 }, low, 720, 405), W, H);
      const layers = [];
      if (blend < 1) layers.push({ input: await draw(false), left: 0, top: 0 });
      if (blend > 0) layers.push({ input: await sharp(await draw(true)).ensureAlpha(blend).png().toBuffer(), left: 0, top: 0 });
      await compose(layers, text(24, 36, `New Moon · ${a >= 1000 ? `${a < 10_000 ? (a / 1000).toFixed(1) : Math.round(a / 1000)} km` : `${Math.round(a / 10) * 10} m`} up`), file);
    } else if (shot === 'c') {
      before ??= oldGround(w, seed);
      const layers = [];
      for (const [j, view] of [4, 5].entries()) for (const [i, ground] of [before.ground, moon(seed).ground].entries()) {
        layers.push({ input: await scaled(renderView(ground, RADIUS_M, cameras(target)[view].camera, low, 476, 266), 476, 266), left: i * 484, top: j * 274 });
      }
      await compose(layers, text(16, 30, 'Before · 9 km up') + text(500, 30, 'New · 9 km up') + text(16, 304, 'Before · 1.2 km up') + text(500, 304, 'New · 1.2 km up'), file);
    } else {
      const view = cameras(target)[0], layers = [];
      for (const [i, s] of [seed, 7, 77].entries()) layers.push({ input: await scaled(renderView(moon(s).ground, RADIUS_M, view.camera, view.sun, 400, 400), 316, 316), left: i * 322, top: 110 });
      await compose(layers, [seed, 7, 77].map((s, i) => text(i * 322 + 110, 470, `Seed ${s}`)).join(''), file);
    }
    parentPort.postMessage(0);
  });
} else {
  const [out, lengths, seed = '42'] = process.argv.slice(2), module = (await loadWorldgen()).url;
  mkdirSync(out, { recursive: true });
  const [a, b] = lengths.split(',').map((s) => Math.round(Number(s) * FPS));
  const jobs = [...[['a', a], ['b', b], ['c', 1], ['d', 1]].flatMap(([shot, frames]) => Array.from({ length: frames }, (_, frame) => ({ shot, frame, frames })))]
    .filter((j) => !existsSync(`${out}/${j.shot}_${String(j.frame).padStart(4, '0')}.jpg`));
  const start = performance.now();
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { module, seed: Number(seed), out } });
    const give = () => { if (next < jobs.length) worker.postMessage(jobs[next++]); else { worker.terminate(); resolve(); } };
    worker.on('message', give); worker.once('error', reject); give();
  })));
  console.log(`${jobs.length} frames in ${Math.round((performance.now() - start) / 1000)} s`);
}
