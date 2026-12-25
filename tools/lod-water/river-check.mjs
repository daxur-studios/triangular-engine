// Checks flowing water and cylinder ends in a real browser. Build with a simulation checkout first.
// node tools/lod-water/river-check.mjs [webgl] [--only=plane|sphere|cylinder|ends]        Timings, on a quiet machine: add --time
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const timed = process.argv.includes('--time');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const hash = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--ignore-gpu-blocklist'],
});
const median = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];
try {
  const page = await browser.newPage({ viewport: timed ? { width: 1920, height: 1080 } : { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference')) errors.push(m.text().slice(0, 600));
  });
  await page.goto(pathToFileURL('artifacts/lod-water/river.html').href + '#' + hash);
  await page.waitForFunction(() => window.lab, undefined, { timeout: 30000 });
  if (timed) await time(page);
  else await check(page);
  assert.deepEqual(errors, []);
  console.log('passed');
} finally {
  await browser.close();
}

async function check(page) {
  await page.evaluate(() => {
    const { lab } = window;
    const { T, renderer } = lab;
    const target = new T.RenderTarget(64, 64, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    window.read = async () => {
      renderer.setRenderTarget(target);
      lab.draw();
      renderer.setRenderTarget(null);
      const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 64, 64);
      const { gl, state } = renderer.backend;
      if (gl) state.bindFramebuffer(gl.FRAMEBUFFER, null);
      return pixels;
    };
    window.bright = () => {
      lab.scene.children.find((c) => c.renderOrder === -100).visible = false;
      lab.scene.background = new T.Color(1000, 0, 1000);
    };
    window.showing = (pixels) => {
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) if (!(pixels[i] < 200)) count++;
      return count;
    };
  });
  for (const [shape, radius] of [['plane'], ['sphere', 600_000], ['cylinder', 600]]) {
    if (only && only !== shape) continue;
    const result = await page.evaluate(async ({ shape, radius }) => {
      const { lab, read } = window;
      const sky = lab.scene.children.find((c) => c.renderOrder === -100);
      sky.visible = true;
      lab.scene.background = null;
      lab.world(shape, radius);
      lab.addRiver();
      const { water, river } = lab;
      const start = river.sim.balance();
      for (let i = 0; i < 4; i++) river.sim.drop(46 + 4 * i, 9 + 2 * i, 60 + (i % 2) * 3);
      let splashes = 0;
      water.waveHeightM = 1.6;
      for (let i = 0; i < 600; i++) {
        river.advance(1 / 60);
        splashes += river.sim.splashes.length;
      }
      const end = river.sim.balance();
      const lost = end.supplied - start.supplied - (end.toSea - start.toSea) - (end.volume - start.volume);
      const p = river.sim.crates();
      let afloat = 0;
      for (let c = 0; c < 4; c++) {
        const middle = [0, 1, 2].map((a) => { let s = 0; for (let k = 0; k < 8; k++) s += p[24 * c + 3 * k + a] / 8; return s; });
        const wet = water.sample(river.at(middle[0], middle[2], 0));
        if (Math.abs(middle[1] - wet.height) < 0.6) afloat++;
      }

      // The drawn surface, found with the camera as in check.mjs, against the height that physics reads.
      river.land.visible = river.rocks.visible = river.crates.visible = false;
      water.sprayRate = 0;
      const lens = water.viewingRadius;
      water.viewingRadius = 0.06;
      water.setLook({ deep: '#ff0000', shallow: '#ff0000', river: '#ff0000', foam: '#ff0000', zenith: '#00ff00', horizon: '#00ff00' });
      const found = {};
      for (const [name, x, z] of [['spring', 7, 50], ['lake', 55, 62], ['mouth', 104, 71], ['sea', 118, 40], ['join inside', 126.6, 60], ['join outside', 128.6, 60]]) {
        const height = water.heightAt(river.at(x, z, 0));
        const wetAt = async (h) => {
          lab.view(x - 64, z - 64, h, -1.4, 0.02);
          return (await read())[4 * (32 * 64 + 32) + 1] < 1e-4;
        };
        let [lo, hi] = [height - 0.4, height + 0.4];
        if (!(await wetAt(lo)) || (await wetAt(hi))) { found[name] = Infinity; continue; }
        for (let n = 0; n < 9; n++) {
          const mid = (lo + hi) / 2;
          if (await wetAt(mid)) lo = mid; else hi = mid;
        }
        found[name] = Math.abs((lo + hi) / 2 - height);
      }
      water.viewingRadius = lens;
      water.setLook('realistic');

      // Looking down on the sea across the edge of the square: nothing may show through.
      window.bright();
      let holes = 0;
      for (const [x, z, h, yaw] of [[126, 60, 12, -1.6], [132, 90, 9, 1.0], [122, 126, 14, -2.4], [128, 30, 40, -1.6], [128, 128, 5, -0.8], [140, 60, 100, -1.6]]) {
        lab.view(x - 64, z - 64, h, yaw, -1.05);
        holes += window.showing(await read());
      }
      return { found, holes, lost, splashes, afloat };
    }, { shape, radius });
    console.log(shape, JSON.stringify(result.found, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)),
      `holes ${result.holes}, water lost ${result.lost.toFixed(3)} m3, splashes ${result.splashes}, crates afloat ${result.afloat}/4`);
    for (const [name, off] of Object.entries(result.found)) assert.ok(off < 0.03, `${shape} ${name}: drawn ${off} m from the physics height`);
    assert.equal(result.holes, 0, `${shape}: ${result.holes} pixels show through the water`);
    assert.ok(Math.abs(result.lost) < 1, `${shape}: ${result.lost} m3 of water lost`);
    assert.ok(result.splashes > 0 && result.afloat === 4, `${shape}: ${result.splashes} splashes, ${result.afloat} crates afloat`);
  }

  // A habitat with ends: water between them, open space past them, seen from inside and from outside.
  if (only && only !== 'ends') return;
  const ends = await page.evaluate(async () => {
    const { lab, read, showing } = window;
    lab.world('cylinder', 400, 1000);
    lab.water.waveHeightM = 1.6;
    window.bright();
    const seen = {};
    // Pitch and distance choose a line of sight to one side of the end or the other, in the middle of the image.
    const middle = async (v, h, yaw, pitch) => {
      lab.view(0, v, h, yaw, pitch);
      const pixels = await read();
      let through = 0;
      for (let y = 30; y < 34; y++) for (let x = 30; x < 34; x++) if (!(pixels[4 * (y * 64 + x)] < 200)) through++;
      return through / 16;
    };
    seen.before = await middle(-300, 60, 0, -Math.atan(60 / 130)); // Meets the water 70 m before the end.
    seen.past = await middle(-300, 60, 0, -Math.atan(60 / 400)); // Would meet it 200 m past the end.
    seen.farBefore = await middle(400, 300, 0, -Math.atan(300 / 500));
    seen.farPast = await middle(400, 300, 0, -Math.atan(300 / 2500));
    seen.fromOutside = await middle(700, 200, 0, -Math.atan(200 / 300)); // In through the open end.
    seen.beside = await middle(700, 200, 0, -Math.atan(200 / 150)); // Short of it.
    seen.outsideRadius = await middle(900, -100, 0, Math.atan(1)); // From below the hull, up through the open end to the far wall.
    lab.view(0, 0, 3, 0, -1);
    seen.level = showing(await read());
    return seen;
  });
  console.log('ends', JSON.stringify(ends));
  assert.deepEqual(ends, { before: 0, past: 1, farBefore: 0, farPast: 1, fromOutside: 0, beside: 1, outsideRadius: 0, level: 0 });
}

async function time(page) {
  const rows = [];
  const views = { over: [62, 62, 60, 0.7, -0.6], mouth: [52, 30, 5, 0.9, -0.25], rapid: [-20, 14, 11, 0.5, -0.35], lake: [2, 12, 6.5, 0.8, -0.2] };
  await page.evaluate(() => {
    window.lab.world('plane');
    window.lab.addRiver();
    window.lab.river.advance(0.5);
  });
  for (const look of ['realistic', 'stylized']) {
    for (const [name, view] of Object.entries(views)) {
      const samples = await page.evaluate(async ({ look, view }) => {
        const { lab } = window;
        const { water } = lab;
        water.setLook(look);
        const flow = water.object.children.find((c) => c.name === 'LodWater flow');
        lab.view(...view);
        const batch = async (mode) => {
          const update = water.update.bind(water);
          for (let i = 0; i < 6; i++) water.splash(lab.river.flow.toBody(-14 + 4 * i, 0, 4), 7, 0.8); // Keep spray in the air.
          const start = performance.now();
          for (let i = 0; i < 24; i++) {
            water.time += 1 / 60;
            water.object.visible = true;
            if (mode !== 'none') update(lab.camera);
            if (mode === 'none') water.object.visible = false;
            if (mode === 'sea') flow.visible = false;
            lab.renderer.render(lab.scene, lab.camera);
          }
          await lab.settled();
          return (performance.now() - start) / 24;
        };
        const out = [];
        for (let i = 0; i < 9; i++) {
          const order = [['none', 'sea', 'all'], ['all', 'none', 'sea'], ['sea', 'all', 'none']][i % 3];
          const got = {};
          for (const mode of order) got[mode] = await batch(mode);
          if (i > 1) out.push({ all: got.all - got.none, flow: got.all - got.sea });
        }
        return out;
      }, { look, view });
      rows.push({ look, name, waterMs: +median(samples.map((s) => s.all)).toFixed(3), flowMs: +median(samples.map((s) => s.flow)).toFixed(3), worstMs: +Math.max(...samples.map((s) => s.all)).toFixed(3) });
    }
  }
  const cpu = await page.evaluate(() => {
    const { river } = window.lab;
    const run = (n, f) => { const t = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - t) / n; };
    run(60, () => river.flow.set(river.sim, 1 / 30));
    return { setMs: run(200, () => river.flow.set(river.sim, 1 / 30)) };
  });
  console.table(rows);
  console.log('taking one simulation state, CPU ms:', cpu.setMs.toFixed(3));
  await writeFile('artifacts/lod-water/river-times.json', JSON.stringify({ rows, cpu }, null, 2));
}
