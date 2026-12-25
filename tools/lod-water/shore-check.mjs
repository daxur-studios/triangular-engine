// Checks beaches, dry spaces and wakes in a real browser: node tools/lod-water/shore-check.mjs [page options] [--only=plane]
// Timings need a quiet machine:                            node tools/lod-water/shore-check.mjs --time [page options]
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const timed = process.argv.includes('--time');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const hash = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const median = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];
const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: timed ? { width: 1920, height: 1080 } : { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference')) errors.push(m.text().slice(0, 600));
  });
  await page.goto(pathToFileURL('artifacts/lod-water/page.html').href + '#' + hash);
  await page.waitForFunction(() => window.lab, undefined, { timeout: 20000 });
  if (timed) await time(page);
  else for (const [shape, radius] of [['plane'], ['sphere', 600_000], ['cylinder', 600]]) if (!only || only === shape) await check(page, shape, radius);
  assert.deepEqual(errors, []);
  console.log('passed');
} finally {
  await browser.close();
}

async function check(page, shape, radius) {
  const got = await page.evaluate(async ({ shape, radius }) => {
    const { lab } = window;
    const { T, renderer } = lab;
    lab.world(shape, radius);
    const start = performance.now();
    lab.addCoast();
    const bakeMs = performance.now() - start;
    const { water, coast } = lab;
    water.sprayRate = 0;
    const target = new T.RenderTarget(64, 64, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    const read = async () => {
      renderer.setRenderTarget(target);
      lab.draw();
      renderer.setRenderTarget(null);
      const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 64, 64);
      const { gl, state } = renderer.backend;
      if (gl) state.bindFramebuffer(gl.FRAMEBUFFER, null);
      return pixels;
    };
    const height = (x, z) => water.heightAt(lab.frameAt(x, z, 0).elements.slice(12, 15));

    // The drawn surface against the height that physics reads, as in check.mjs. Rolling, breaking and up on the sand.
    coast.group.visible = false;
    water.viewingRadius = 0.06;
    water.setLook({ deep: '#ff0000', shallow: '#ff0000', zenith: '#00ff00', horizon: '#00ff00', foam: '#00ff00' });
    const off = [];
    for (const [sea, x, z, t] of [[0.35, 20, 20, 3], [1.6, -8, 10, 21.7], [1.6, 12, 14, 44.1], [1.6, 26, 18, 9e4], [1.6, 32, 20, 13.3], [3.5, 5, 0, 70], [3.5, 30, 12, 1234.5], [3.5, -45, 40, 8]]) {
      water.waveHeightM = sea;
      water.time = t;
      const level = height(x, z);
      const wetAt = async (h) => {
        lab.view(x, z, h, 0.4, 0);
        return (await read())[4 * (32 * 64 + 32) + 1] < 1e-4;
      };
      let [lo, hi] = [level - 0.5, level + 0.5];
      if (!(await wetAt(lo)) || (await wetAt(hi))) { off.push(Infinity); continue; }
      for (let n = 0; n < 8; n++) {
        const mid = (lo + hi) / 2;
        if (await wetAt(mid)) lo = mid; else hi = mid;
      }
      off.push(Math.abs((lo + hi) / 2 - level));
    }
    water.viewingRadius = 0.35;
    water.setLook('realistic');

    // Looking down along the breakers with the ground taken away: only water may show.
    const sky = lab.scene.children.find((c) => c.renderOrder === -100);
    sky.visible = false;
    lab.scene.background = new T.Color(1000, 0, 1000);
    water.waveHeightM = 2.5;
    let holes = 0;
    for (let n = 0; n < 8; n++) {
      water.time = 30 + 1.7 * n;
      lab.view(-10 + 6 * n, 40 - 11 * n, 7 + 3 * n, 0.8 * n, -1.05);
      const pixels = await read();
      for (let i = 0; i < pixels.length; i += 4) if (!(pixels[i] < 200)) holes++;
    }
    lab.scene.background = null;
    sky.visible = true;
    coast.group.visible = true;

    // The boat's inside and the view through the tunnel look the same as with no water at all.
    water.waveHeightM = 0.8;
    const same = async () => {
      const wet = await read();
      water.object.visible = false;
      const update = water.update;
      water.update = () => undefined;
      const without = await read();
      water.update = update;
      let worst = 0;
      for (let y = 28; y < 36; y++) for (let x = 28; x < 36; x++) for (let c = 0; c < 3; c++) {
        const i = 4 * (y * 64 + x) + c;
        worst = Math.max(worst, Math.abs(wet[i] - without[i]));
      }
      return worst;
    };
    let boat = 0;
    for (let n = 0; n < 6; n++) {
      for (let i = 0; i < 40; i++) coast.advance(1 / 60);
      water.time += 0.9;
      coast.advance(1 / 60);
      // Straight down on the middle of the boat, wherever that is on this world.
      const middle = new T.Vector3().setFromMatrixPosition(coast.boat.matrix);
      const [x, z] = coast.where();
      const deck = middle.distanceTo(new T.Vector3(...lab.frameAt(x, z, 0).elements.slice(12, 15)));
      lab.view(x, z, 3 + deck, 0, -Math.PI / 2 + 0.02);
      boat = Math.max(boat, await same());
    }
    lab.view(-72, 10, -3.4, 0, -0.35);
    const tunnel = await same();
    lab.view(-72, 10, -3.4, Math.PI / 2, 0); // Out through the glass there must be sea.
    const outside = await same();

    // A wake grows behind the boat and dies away after it stops.
    lab.view(-60, 10, 12, 0.6, -0.6);
    for (let i = 0; i < 90; i++) { lab.advance(1 / 60); water.update(lab.camera); }
    const awake = water.u.wake.value;
    for (let i = 0; i < 700; i++) { water.time += 0.1; water.update(lab.camera); }
    return { bakeMs, off, holes, boat, tunnel, outside, awake, asleep: water.u.wake.value };
  }, { shape, radius });
  console.log(shape, `shore ready in ${got.bakeMs.toFixed(0)} ms (scene included), drawn against physics (mm): ${got.off.map((o) => (o * 1000).toFixed(0)).join(' ')},`,
    `holes ${got.holes}, boat ${got.boat.toFixed(4)}, tunnel ${got.tunnel.toFixed(4)}, outside ${got.outside.toFixed(3)}, wake ${got.awake} then ${got.asleep}`);
  assert.ok(got.off.every((o) => o < 0.04), `${shape}: drawn breakers differ from the physics height`);
  assert.equal(got.holes, 0, `${shape}: ${got.holes} pixels show through the water`);
  assert.ok(got.boat < 0.004 && got.tunnel < 0.004, `${shape}: water shows inside a dry space`);
  assert.ok(got.outside > 0.02, `${shape}: no sea outside the tunnel`);
  assert.ok(got.awake === 1 && got.asleep === 0, `${shape}: the wake did not start or did not settle`);
}

async function time(page) {
  const rows = [];
  const views = { beach: [1.6, [38, 20, 3.2, 0.35, -0.12]], storm: [3.5, [44, 20, 6, 1.2, -0.16]], over: [1.6, [60, 70, 42, 0.9, -0.55]], boat: [0.8, [-60, 22, 6, 0.5, -0.3]], tunnel: [0.8, [-72, 10, -3.4, 0.4, 0.1]] };
  await page.evaluate(() => { window.lab.world('plane'); window.lab.addCoast(); });
  for (const look of ['realistic', 'stylized']) for (const [name, [wave, view]] of Object.entries(views)) {
    const samples = await page.evaluate(async ({ look, wave, view }) => {
      const { lab } = window;
      const { water } = lab;
      water.setLook(look);
      water.waveHeightM = wave;
      lab.view(...view);
      for (let i = 0; i < 90; i++) { lab.advance(1 / 60); water.update(lab.camera); }
      const batch = async (on) => {
        const start = performance.now();
        for (let i = 0; i < 24; i++) {
          if (on) { water.time += 1 / 60; lab.coast.advance(1 / 60); water.update(lab.camera); } else water.object.visible = false;
          lab.renderer.render(lab.scene, lab.camera);
        }
        await lab.settled();
        return (performance.now() - start) / 24;
      };
      const cpu = () => {
        const start = performance.now();
        for (let i = 0; i < 60; i++) { water.time += 1 / 60; lab.coast.advance(1 / 60); water.update(lab.camera); }
        return (performance.now() - start) / 60;
      };
      const out = [];
      for (let i = 0; i < 10; i++) {
        const first = i % 2 === 0;
        const a = await batch(first);
        const b = await batch(!first);
        if (i > 1) out.push(first ? a - b : b - a);
      }
      return { out, cpu: cpu() };
    }, { look, wave, view });
    rows.push({ look, name, waterMs: +median(samples.out).toFixed(3), worstMs: +Math.max(...samples.out).toFixed(3), cpuMs: +samples.cpu.toFixed(3) });
  }
  console.table(rows);
  await writeFile('artifacts/lod-water/shore-times.json', JSON.stringify(rows, null, 2));
}
