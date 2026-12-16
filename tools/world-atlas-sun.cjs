const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const label = process.argv[2] || 'check';
assert.match(label, /^[\w-]+$/);
const dir = 'artifacts/094/sun/' + label + '/';
fs.mkdirSync(dir, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/validation error|uncaptured|invalid shader|uncaught|WGSL/i.test(m.text()))
        errors.push(m.text().slice(0, 500));
    });
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world');
    await page.waitForFunction(
      () =>
        document.querySelector('app-planet-showcase') &&
        window.ng?.getComponent(document.querySelector('app-planet-showcase'))?.startup.combined,
      undefined,
      { timeout: 90000 },
    );
    const info = await page.evaluate(() => {
      window.c = ng.getComponent(document.querySelector('app-planet-showcase'));
      c.setTiles('Hex');
      c.seek(1);
      return c.flightAdapter.environment();
    });
    console.log(info);
    if (label === 'cycle') await page.getByRole('button', { name: 'Day / night' }).click();
    const samples = [];
    if (label !== 'check') {
      for (const pose of ['globe', 'sphere', 'bend', 'flat', 'bend', 'sphere', 'globe']) {
        const result = await page.evaluate(async (pose) => {
          if (pose === 'globe') c.seek(1);
          else {
            c.openAtlas();
            c.scrubMap(pose === 'sphere' ? 0 : 1);
          }
          const sampler = c.engine.fpsController.frameSampler;
          for (let i = 0; i < 70; i++) await new Promise(requestAnimationFrame);
          const rows = [];
          let last;
          sampler.start();
          await new Promise((resolve) => {
            const sub = c.engine.renderComplete$.subscribe(({ renderedAt }) => {
              if (last) rows.push(renderedAt - last);
              last = renderedAt;
              if (rows.length === 240) {
                sub.unsubscribe();
                resolve();
                return;
              }
              if (pose === 'bend') c.scrubMap((1 + Math.cos((2 * Math.PI * (rows.length + 1)) / 240)) / 2);
            });
          });
          const s = sampler.stop();
          rows.sort((a, b) => a - b);
          return {
            pose,
            median: rows[119],
            p95: rows[227],
            over: rows.filter((t) => t > 1000 / 60).length,
            gpu: s.gpuMedianMs,
            ok: s.gpuPasses?.selfTest?.passed,
          };
        }, pose);
        console.log(result);
        samples.push(result);
        console.log(
          JSON.stringify({ type: 'progress', done: samples.length, total: 7, unit: 'poses', message: pose }),
        );
      }
      fs.writeFileSync(dir + 'times.json', JSON.stringify({ info, samples }, null, 2));
      assert(samples.every((s) => s.ok));
    }
    if (label === 'check') {
      const click = (name) => page.getByRole('button', { name, exact: true }).click();
      const input = (name, value) =>
        page.getByLabel(name, { exact: true }).evaluate((el, v) => {
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }, value);
      const shot = async (name) => {
        await page.evaluate(async () => {
          for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame);
          const { sunlight: s } = c;
          if (
            !c.surfaces()[0].stackKey.includes('lighting:inhabitedSun') ||
            s.bend.value !== c.morph() ||
            s.air.value !== Number(c.atmosphere()) ||
            s.density.value !== c.strength() ||
            c.halo.mesh.visible !== (!!c.centre() && c.atmosphere()) ||
            c.limb.visible !== (!c.centre() && c.atmosphere())
          )
            throw Error('Air out of step');
          if (c.cycle()) {
            const angle = ((12 - c.hour()) * Math.PI) / 12;
            if (
              Math.hypot(
                s.direction.value.x - Math.sin(angle) * Math.cos(Math.PI / 10),
                s.direction.value.z - Math.cos(angle) * Math.cos(Math.PI / 10),
              ) > 1e-6
            )
              throw Error('Sun moved relative to geography');
          }
        });
        const buffer = await page.screenshot({ path: dir + name + '.png' });
        const sharp = require('sharp');
        const values = await sharp(buffer)
          .extract({ left: 685, top: 370, width: 70, height: 70 })
          .raw()
          .toBuffer();
        const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
        console.log(name, mean.toFixed(1));
        return mean;
      };
      await shot('globe');
      await input('Scattering strength', 0);
      await shot('globe-clear');
      await input('Scattering strength', 3);
      await shot('globe-dense');
      await input('Scattering strength', 1);
      await click('Atlas');
      await click('Day / night');
      await page.waitForFunction(() => c.hour() > 15.1);
      await click('Pause');
      await shot('paused');
      await click('Play');
      await click('Off');
      await input('Solar time', 12);
      assert(!(await page.evaluate(() => c.running())));
      await input('Longitude', 0);
      for (const bend of [0, 0.5, 1]) {
        await input('Projection', bend);
        await input('Solar time', 12);
        const day = await shot('day-' + bend);
        await input('Solar time', 0);
        const night = await shot('night-' + bend);
        assert(day > night * 1.45, 'Expected noon brighter than midnight');
        await input('Solar time', 18);
        await shot('dusk-' + bend);
      }
      await input('Longitude', 180);
      await shot('seam');
      await input('Longitude', -180);
      await shot('wrap');
      await click('Atmosphere');
      await shot('bare');
      await click('Atmosphere');
      await click('Play');
      await click('Sphere');
      await page.waitForFunction(() => c.morph() < 0.7);
      await shot('moving');
      await click('Flat map');
      await page.waitForFunction(() => !c.animation);
      await shot('reversed');
      await click('Day / night');
      await shot('fixed');
      await click('Exit atlas');
      await shot('exit');
      await click('Bridge');
      await shot('bridge');
      await input('Scattering strength', 2.5);
      await shot('bridge-dense');
      await input('Scattering strength', 1);
      await click('Day / night');
      await input('Solar time', 3);
      await shot('bridge-night');
      await click('Dusk');
      const horizon = await shot('horizon');
      const dusk = await page.evaluate(() => c.hour());
      await input('Solar time', (dusk + 0.32) % 24);
      assert(horizon > (await shot('shadow')) * 1.5, 'No shift of the twilight shadow');
      await click('Globe');
      // A clean comparison at a single instant, with the same crossing centred.
      await click('Atlas');
      const lon = await page.evaluate(() => c.centre().lonDeg);
      await input('Solar time', (12 - lon / 15 + 4 + 24) % 24);
      await page.addStyleTag({
        content: 'app-planet-showcase section,engine-stats,.capture-controls{visibility:hidden!important}',
      });
      const panels = [];
      const sharp = require('sharp');
      for (const bend of [0, 0.5, 1]) {
        await input('Projection', bend);
        const name = 'sunset-' + bend;
        await shot(name);
        const image = sharp(dir + name + '.png');
        const width = [870, 1100, 1440][panels.length];
        const inputImage = await image
          .extract({ left: (1440 - width) / 2, top: 0, width, height: 810 })
          .resize(972)
          .toBuffer();
        panels.push({
          input: inputImage,
          top: panels.reduce((sum, p) => sum + p.height, 0),
          left: 0,
          height: Math.round((972 * 810) / width),
        });
      }
      const height = panels.reduce((sum, p) => sum + p.height, 0);
      await sharp({ create: { width: 972, height, channels: 3, background: '#0f1415' } })
        .composite(panels.map(({ input, left, top }) => ({ input, left, top })))
        .jpeg({ quality: 94 })
        .toFile(dir + 'sunset.jpg');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
