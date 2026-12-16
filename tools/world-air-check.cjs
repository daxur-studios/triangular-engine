const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'artifacts/094/sun/worlds/';
const origin = 'http://triangular-demo.localhost:4200/';
const timed = process.argv.includes('time');
fs.mkdirSync(dir, { recursive: true });

async function verifyCaptures() {
  const sharp = require('sharp');
  const mean = async (name) => {
    const pixels = await sharp(dir + name + '.png')
      .extract({ left: 500, top: 265, width: 440, height: 240 })
      .raw()
      .toBuffer();
    return pixels.reduce((sum, x) => sum + x, 0) / pixels.length;
  };
  // The exterior crop is clear of both the projected wall and the HUD.
  // A camera-distance sky fade lights it even when the ray misses the bore.
  const difference = async (name, left, top, width, height) => {
    const crop = (suffix) =>
      sharp(dir + name + suffix + '.png')
        .extract({ left, top, width, height })
        .raw()
        .toBuffer();
    const a = await crop(''),
      b = await crop('-clear');
    return a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length;
  };
  for (const name of ['outside', 'far']) {
    const space = await difference(name, 1020, 340, 110, 100);
    const interior = await difference(name, 610, 240, 195, 85);
    console.log(name, { space, interior });
    assert(space < 0.25, 'Air spilled outside the cylinder');
    assert(interior > 1, 'Interior air disappeared from space');
  }
  assert((await difference('inside-12', 440, 150, 560, 320)) > 1, 'No scattering in the grove');
  assert((await difference('sunrise', 450, 90, 540, 240)) > 10, 'Missing plane sky');
  assert((await mean('noon')) > 2 * (await mean('night')), 'Plane did not get dark');
  assert((await mean('sunrise')) > 45, 'Blank or dark sunrise');
  assert((await mean('inside-12')) > 2 * (await mean('inside-0')), 'Habitat did not get dark');
  assert((await mean('wall-day')) > 1.5 * (await mean('bend-1')), 'Map lost the cycle');
}

async function sample({ pose, cycle }) {
  const cylinder = !!c.coast;
  const sampler = c.engine.fpsController.frameSampler;
  if (cylinder) {
    c.view(pose === 'inside' ? 'Grove' : 'End');
    c.scrub(pose === 'flat' ? 1 : 0);
    if (pose === 'outside' || pose === 'far') {
      c.turn = pose === 'outside' ? 0.27 : 0.7;
      c.zoom = pose === 'outside' ? 0.61 : 1.5;
    }
    c.playing.set(cycle);
  } else {
    c.high.set(pose === 'overhead');
    c.play.set(cycle);
    c.fly.set(true);
  }
  c.cycle.set(cycle);
  c.hour.set(16);
  const rows = [];
  let previous;
  await new Promise((resolve) => {
    let n = 0;
    const sub = c.engine.renderComplete$.subscribe(({ renderedAt }) => {
      if (++n === 80) sampler.start();
      if (n > 80) rows.push(renderedAt - previous);
      previous = renderedAt;
      if (rows.length === 240) {
        sub.unsubscribe();
        resolve();
        return;
      }
      if (pose === 'bend') c.scrub(0.5 - 0.5 * Math.cos(Math.PI * 2 * (n < 80 ? n / 80 : rows.length / 240)));
    });
  });
  const s = sampler.stop();
  rows.sort((a, b) => a - b);
  return {
    pose,
    cycle,
    median: rows[119],
    p95: rows[227],
    max: rows.at(-1),
    over: rows.filter((t) => t > 1000 / 60).length,
    gpu: s.gpuMedianMs,
    ok: s.gpuPasses?.selfTest?.passed,
    issues: s.gpuPasses?.selfTest?.issues,
  };
}

(async () => {
  if (process.argv.includes('review')) return verifyCaptures();
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/validation error|uncaptured|invalid shader|uncaught|WGSL/i.test(m.text()))
        errors.push(m.text().slice(0, 500));
    });
    if (!timed) {
      await page.goto(origin);
      await page
        .locator('a[href="/plane-atmosphere"]')
        .first()
        .waitFor({ state: 'attached', timeout: 10000 })
        .catch(() => errors.push('Index link missing'));
    }
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    const hour = (t) =>
      page.getByLabel('Solar time', { exact: true }).evaluate((el, v) => {
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, t);
    const strength = (value) =>
      page.getByLabel('Scattering strength', { exact: true }).evaluate((el, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
    async function pair(name) {
      await shot(name);
      await strength(0);
      await shot(name + '-clear');
      await strength(1);
    }
    async function shot(name) {
      await page.evaluate(async () => {
        for (let i = 0; i < 40; i++) await new Promise(requestAnimationFrame);
        if (c.error?.()) throw Error(c.error());
      });
      await page.screenshot({ path: dir + name + '.png' });
      console.log(name);
    }
    const samples = [];
    const worlds =
      timed && process.argv.includes('plane') ? ['plane-atmosphere'] : ['plane-atmosphere', 'cylinder-coast'];
    for (const world of worlds) {
      await page.goto(origin + world);
      await page.waitForFunction(
        (world) => {
          const el = document.querySelector('app-' + world);
          if (!el || !window.ng) return false;
          window.c = ng.getComponent(el);
          return c?.engine?.renderer?.domElement?.width && (!c.coast || c.frames > 30);
        },
        world,
        { timeout: 60000 },
      );
      console.log(
        await page.evaluate(
          () => c.environment?.() ?? c.engine.renderer.backend.device?.adapterInfo?.architecture,
        ),
      );
      if (timed) {
        // The initial WebGPU pipeline can compile asynchronously after
        // renderComplete starts firing. Let the first draw and timestamps drain.
        await page.waitForTimeout(2000);
        for (const cycle of [false, true, true, false]) {
          for (const pose of world === 'plane-atmosphere'
            ? ['horizon', 'overhead']
            : ['inside', 'outside', 'far', 'bend', 'flat']) {
            const result = await page.evaluate(sample, { pose, cycle });
            console.log(result);
            samples.push(result);
            console.log(
              JSON.stringify({
                type: 'progress',
                done: samples.length,
                total: worlds.length === 1 ? 8 : 28,
                unit: 'poses',
                message: pose,
              }),
            );
          }
        }
        continue;
      }
      if (world === 'plane-atmosphere') {
        await page.waitForTimeout(1600);
        await hour(6.2);
        await pair('sunrise');
        await hour(12);
        await shot('noon');
        await hour(0);
        await shot('night');
        await click('Overhead');
        await hour(18);
        await shot('bands');
        await click('Fly east');
        await page.waitForFunction(() => c.east() > 500);
        await click('Stop');
        await click('Day / night');
        await shot('always');
      } else {
        await click('Day / night');
        await hour(16);
        await shot('end');
        for (const [name, turn, zoom] of [
          ['outside', 0.27, 0.61],
          ['far', 0.7, 1.5],
        ]) {
          await page.evaluate(
            ([turn, zoom]) => {
              c.turn = turn;
              c.zoom = zoom;
            },
            [turn, zoom],
          );
          console.log(
            await page.evaluate(async () => {
              await new Promise(requestAnimationFrame);
              return c.engine.camera.position.toArray();
            }),
          );
          await pair(name);
        }
        await page.evaluate(() => c.view('Grove'));
        for (const time of [12, 18, 0]) {
          await hour(time);
          if (time === 12) await pair('inside-12');
          else await shot('inside-' + time);
        }
        await page.evaluate(() => c.view('Dock'));
        await hour(12);
        await pair('dock');
        await page.evaluate(() => c.view('Ride'));
        await shot('rover');
        await page.evaluate(() => c.view('End'));
        await hour(16);
        for (const bend of [0.25, 0.5, 0.75, 1]) {
          await page.evaluate((v) => c.scrub(v), bend);
          await shot('bend-' + bend);
        }
        await page.evaluate(() => c.seam.set(180));
        await shot('moved');
        await click('Play');
        await page.evaluate(() => c.unfold(0));
        await page.waitForFunction(() => c.flat() < 0.5);
        await page.evaluate(() => c.unfold(1));
        await page.waitForFunction(() => !c.animation);
        assert(await page.evaluate(() => c.hour() > 16 && c.flat() === 1));
        await click('Day / night');
        await shot('wall-day');
      }
    }
    if (timed) {
      fs.writeFileSync(
        dir + (worlds.length === 1 ? 'plane.json' : 'timing.json'),
        JSON.stringify(samples, null, 2),
      );
      assert(samples.every((s) => s.ok && s.gpu > 0));
    } else await verifyCaptures();
    assert.deepEqual(errors, []);
  } finally {
    if (errors.length) console.log(errors.slice(0, 4));
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
