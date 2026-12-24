// Checks the drawn water in a real browser: node tools/lod-water/check.mjs [page options]
// Timings need a quiet machine:            node tools/lod-water/check.mjs --time [page options]
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const timed = process.argv.includes('--time');
const hash = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--ignore-gpu-blocklist',
    // Laptops with two GPUs: measure the slower one too.
    ...(process.argv.includes('--low-power') ? ['--use-webgpu-power-preference=force-low-power'] : [])],
});
const median = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];

try {
  const page = await browser.newPage({ viewport: timed ? { width: 1920, height: 1080 } : { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference')) errors.push(m.text().slice(0, 600));
  });
  await page.goto(pathToFileURL('artifacts/lod-water/page.html').href + '#' + hash);
  await page.waitForFunction(() => window.lab, undefined, { timeout: 20000 });
  const adapter = await page.evaluate(() => {
    const { backend } = window.lab.renderer;
    const info = backend.device?.adapterInfo;
    return info ? `WebGPU ${info.vendor} ${info.architecture} ${info.description}` : 'WebGL 2 fallback';
  });
  console.log(adapter);
  if (timed) await time(page, adapter);
  else await check(page);
  assert.deepEqual(errors, []);
  console.log('passed');
} finally {
  await browser.close();
}

async function check(page) {
  for (const shape of ['sphere', 'cylinder', 'plane']) {
    const result = await page.evaluate(async (shape) => {
      const { lab } = window;
      const { T, renderer } = lab;
      lab.world(shape);
      lab.things.clear();
      const { water } = lab;
      const target = new T.RenderTarget(64, 64, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      // Without this, WebGL 2 gives a target a 24-bit depth buffer even when depth is reversed.
      if (renderer.reversedDepthBuffer) target.depthTexture = new T.DepthTexture(64, 64, T.FloatType);
      const read = async () => {
        renderer.setRenderTarget(target);
        lab.draw();
        renderer.setRenderTarget(null);
        return renderer.readRenderTargetPixelsAsync(target, 0, 0, 64, 64);
      };
      const lens = water.viewingRadius;
      // Find the drawn surface with the camera: the pixel straight ahead turns from water to air as the eye rises past
      // it. Compare with the height physics gets.
      let worst = 0;
      let probes = 0;
      water.viewingRadius = 0.06;
      water.setLook({ deep: '#ff0000', shallow: '#ff0000', zenith: '#00ff00', horizon: '#00ff00' });
      for (const [sea, place, time] of [[0.35, 0, 3], [1.6, 700, 21], [1.6, 90_000, 1234.5], [5, -400, 77], [5, 3000, 9e5]]) {
        water.waveHeightM = sea;
        water.time = time;
        const ground = lab.frameAt(place, place * 0.37, 0);
        const height = water.heightAt(ground.elements.slice(12, 15));
        let lo = height - 0.4;
        let hi = height + 0.4;
        const wetAt = async (h) => {
          lab.view(place, place * 0.37, h, 0.4, 0);
          const pixels = await read();
          // Red water under a green sky: only a view that starts under water has no green at all.
          return pixels[4 * (32 * 64 + 32) + 1] < 1e-4;
        };
        if (!(await wetAt(lo)) || (await wetAt(hi))) throw Error(`No surface within 40 cm of ${height} m at ${place}`);
        for (let n = 0; n < 9; n++) {
          const mid = (lo + hi) / 2;
          if (await wetAt(mid)) lo = mid;
          else hi = mid;
        }
        worst = Math.max(worst, Math.abs((lo + hi) / 2 - height));
        probes++;
      }
      water.viewingRadius = lens;
      water.setLook('realistic');

      // Every pixel below the horizon must be water: no cracks where the grid meets the far surface.
      let holes = 0;
      const sky = lab.scene.children.find((c) => c.renderOrder === -100);
      const paint = sky.material;
      sky.material = new T.MeshBasicMaterial({ color: 0xff00ff, depthTest: false, depthWrite: false });
      sky.visible = false;
      lab.scene.background = new T.Color(1000, 0, 1000);
      for (const [h, pitch, sea] of [[4, -0.62, 0.35], [9, -0.62, 5], [40, -0.7, 1.6], [300, -0.8, 1.6], [900, -0.9, 5], [5000, -1, 5]]) {
        if (shape === 'cylinder' && h > 1200) continue;
        for (let turn = 0; turn < 6; turn++) {
          water.waveHeightM = sea;
          water.time = 5 + turn;
          lab.view(40 * turn, 0, h, turn * 1.05, pitch);
          const pixels = await read();
          for (let i = 0; i < pixels.length; i += 4) if (!(pixels[i] < 200)) holes++;
        }
      }
      // Under water, looking level or down, nothing of the background may show.
      for (let turn = 0; turn < 6; turn++) {
        water.waveHeightM = 1.6;
        lab.view(0, 0, -6, turn * 1.05, -0.5);
        const pixels = await read();
        for (let i = 0; i < pixels.length; i += 4) if (!(pixels[i] < 200)) holes++;
      }
      lab.scene.background = null;
      sky.material = paint;
      sky.visible = true;
      target.dispose();
      return { probes, worst, holes };
    }, shape);
    console.log(shape, `drawn against physics height: ${(result.worst * 1000).toFixed(1)} mm over ${result.probes} places,`, `holes: ${result.holes}`);
    assert.ok(result.worst < 0.03, `${shape}: the drawn surface is ${result.worst} m from the physics height`);
    assert.equal(result.holes, 0, `${shape}: ${result.holes} pixels show through the water`);
  }
  // One copy of colour and one of depth per frame, and none when no water is drawn.
  const copies = await page.evaluate(() => {
    const { lab } = window;
    const { backend } = lab.renderer;
    const real = backend.copyFramebufferToTexture;
    let count = 0;
    backend.copyFramebufferToTexture = function (...args) { count++; return real.apply(this, args); };
    lab.view(0, 0, 3, 0, -0.1);
    lab.draw();
    const drawn = count;
    lab.water.object.visible = false;
    delete backend.copyFramebufferToTexture;
    return drawn;
  });
  assert.equal(copies, 2, `Expected one colour and one depth copy, saw ${copies}`);
}

async function time(page, adapter) {
  const rows = [];
  const views = { high: [600, -0.35, 1.6], calm: [3, -0.08, 0.35], swell: [3.5, -0.1, 1.6], storm: [7, -0.1, 5], down: [40, -0.6, 1.6], under: [-3, 0.12, 1.6] };
  const jobs = ['sphere', 'cylinder', 'plane'].flatMap((shape) => Object.entries(views).map(([name, view]) => ({ shape, name, view })));
  for (const [done, { shape, name, view }] of jobs.entries()) {
    console.log(JSON.stringify({ type: 'progress', done, total: jobs.length, unit: 'views' }));
    const row = await page.evaluate(async ({ shape, view, look }) => {
      const { lab } = window;
      if (window.current !== shape) lab.world(window.current = shape);
      const { water } = lab;
      water.setLook(look);
      water.waveHeightM = view[2];
      lab.view(0, 0, view[0], 0, view[1]);
      // Whole frames, submitted together and waited for: this includes copying the scene, which pass timers miss.
      const batch = async (on) => {
        const frames = 24;
        const update = water.update.bind(water);
        if (!on) water.object.visible = false;
        const start = performance.now();
        for (let i = 0; i < frames; i++) {
          water.time += 1 / 60;
          if (on) update(lab.camera);
          lab.renderer.render(lab.scene, lab.camera);
        }
        const cpu = (performance.now() - start) / frames;
        await lab.settled();
        const whole = (performance.now() - start) / frames;
        const passes = (await lab.gpu()) / frames;
        return { whole, cpu, passes };
      };
      const samples = [];
      for (let i = 0; i < 9; i++) {
        const first = i % 2 === 0;
        const a = await batch(first);
        const b = await batch(!first);
        const [on, off] = first ? [a, b] : [b, a];
        if (i > 1) samples.push({ whole: on.whole - off.whole, passes: on.passes - off.passes, cpu: on.cpu - off.cpu, frame: on.whole });
      }
      return samples;
    }, { shape, view, look: hash.includes('stylized') ? 'stylized' : 'realistic' });
    const at = (key) => +median(row.map((r) => r[key])).toFixed(3);
    rows.push({ shape, name, addedMs: at('whole'), passMs: at('passes'), cpuMs: at('cpu'), frameMs: at('frame'), worstMs: +Math.max(...row.map((r) => r.whole)).toFixed(3) });
  }
  console.table(rows);
  await mkdir('artifacts/lod-water', { recursive: true });
  await writeFile(`artifacts/lod-water/times${hash ? '-' + hash : ''}${process.argv.includes('--low-power') ? '-low-power' : ''}.json`, JSON.stringify({ adapter, rows }, null, 2));
}
