/** Run via ae queue run --exclusive --label "triangular earth grading" -- node tools/planet-grade-check.cjs */
const { chromium } = require('playwright');
const fs = require('node:fs');
const dir = 'artifacts/094/terrain/grade-bank/';
fs.mkdirSync(dir, { recursive: true });
async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
    page.setDefaultTimeout(90000);
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=3&terrain=clipmap');
    await page.getByRole('button', { name: 'Base', exact: true }).click();
    await page.waitForTimeout(3500);
    console.log(await page.evaluate(() => {
      const c = window.demo = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      if (c.clouds()) c.toggleSky();
      window.phase = 'capture';
      window.faults = [];
      c.engine.error$.subscribe(e => window.faults.push(window.phase + ' ' + e.phase + ' ' + e.error));
      const body = c.land().terrain();
      return [c.base().grade.heightM, c.activeRings(), body.settings.leafCap, body.stats.drawn];
    }));
    const capture = async name => {
      await page.waitForTimeout(500);
      await page.locator('canvas').first().screenshot({ path: dir + name + '.jpg', quality: 94 });
    };
    const button = name => page.getByRole('button', { name, exact: true }).click();
    await button('Grade');
    await capture('natural');
    await button('Grade');
    await capture('level');
    for (const delta of [-24, 24]) {
      await page.getByRole('slider', { name: /Pad height/ }).evaluate((el, value) => {
        el.value = String(value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, delta);
      await capture(delta < 0 ? 'cut' : 'fill');
    }
    for (const t of [0.25, 1, 0]) {
      await page.evaluate(t => window.demo.flatten(t), t);
      await capture('map-' + t);
    }
    await page.waitForTimeout(1100);
    const results = [];
    for (const rings of [true, false]) {
      await page.evaluate(rings => window.demo.rings.set(rings), rings);
      await page.waitForTimeout(700);
      for (const live of [false, true, true, false]) {
        const result = await page.evaluate(async ({ live, rings }) => {
          const c = window.demo, base = c.base(), body = c.land().terrain();
          const { selector, surface } = body, camera = c.engine.camera;
          const centre = base.upAxis.clone().multiplyScalar(c.radius + base.grade.heightM);
          const sampler = c.engine.fpsController.frameSampler, samples = [];
          window.phase = 'orbit ' + rings + ' ' + live;
          c.editPad(0);
          let maxError = 0;
          for (let i = -90; i < 480; i++) {
            const angle = i * Math.PI / 240;
            const offset = live ? 24 * Math.sin(2 * angle) : 0;
            if (live) c.editPad(offset);
            camera.position.set(170 * Math.sin(angle), 96, 170 * Math.cos(angle)).applyQuaternion(base.quaternion).add(centre);
            camera.lookAt(centre);
            if (!i) sampler.start();
            await new Promise(requestAnimationFrame);
            if (body.selector !== selector || body.surface !== surface || body !== c.land().terrain() ||
                c.activeRings() !== rings || !body.stats.drawn) throw Error('Selector, mesh or terrain changed or empty');
            const height = body.source.heightAt(...base.upAxis.clone().multiplyScalar(c.radius).toArray());
            maxError = Math.max(maxError, Math.abs(height - base.grade.heightM - offset));
            if (i >= 0) samples.push(body.selectionMs);
          }
          const { gpuPasses, ...summary } = sampler.stop();
          if (maxError > 0.001) throw Error('Ground mismatch ' + maxError);
          samples.sort((a,b) => a-b);
          return { rings, live, maxError, median: samples[240], p95: samples[456], summary };
        }, { live, rings });
        console.log(JSON.stringify(result).slice(0, 650));
        results.push(result);
      }
    }
    errors.push(...await page.evaluate(() => window.faults));
    fs.writeFileSync(dir + 'results.json', JSON.stringify({ errors, results }));
    if (errors.length) console.log(errors);
    if (errors.some(e => !e.startsWith('capture gpuTiming '))) throw Error(errors.slice(0, 4).join('\n'));
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
