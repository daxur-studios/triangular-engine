const { chromium } = require('playwright');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const dir = 'artifacts/cylinder-coast/' + Date.now();
fs.mkdirSync(dir, { recursive: true });
console.log(dir);
(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    args: [
      '--use-angle=d3d11',
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
    ],
  });
  try {
    const page = await b.newPage({ viewport: { width: 1600, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => {
      if (errors.length < 3) console.error(e);
      errors.push(String(e));
    });
    page.on('console', (m) => {
      if (m.type() === 'error' && errors.length < 3) {
        console.log(m.text().slice(0, 350));
        errors.push(m.text());
      }
    });
    await page.routeWebSocket(/.*/, () => {});
    await page.goto(
      (process.argv[2] || 'http://triangular-demo.localhost:4200') +
        '/cylinder-coast?hull',
    );
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 30;
    });
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click();
    const snap = async (name) => {
      const metrics = await page.evaluate(async () => {
        const wait = (n) =>
          new Promise((resolve) => {
            const start = lab.frames;
            const s = lab.engine.renderComplete$.subscribe(() => {
              if (lab.frames >= start + n) {
                s.unsubscribe();
                resolve();
              }
            });
          });
        await wait(22);
        const v = [],
          start = performance.now();
        let last = start;
        const sub = lab.engine.renderComplete$.subscribe(() => {
          const now = performance.now();
          v.push(now - last);
          last = now;
        });
        await wait(120);
        sub.unsubscribe();
        const a = lab.actorView?.actor;
        return [
          lab.mode(),
          lab.scale(),
          lab.info(),
          a?.step,
          lab.error(),
          v.sort((a, b) => a - b)[113],
          v.at(-1),
        ];
      });
      console.log(name, metrics);
      await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 90 });
      assert.equal(metrics[4], '');
    };
    if (process.argv.includes('--departure')) {
      await require('./cylinder-departure.cjs').inspect(page, click, snap, process.argv[process.argv.indexOf('--departure')+1]);
      assert.deepEqual(errors, []);
      return;
    }
    await snap('outside');
    console.log(await page.evaluate(() => lab.environment()));
    for (const size of ['0.25', '0.5', '10', '1']) {
      await page.getByLabel('Habitat size').selectOption(size);
      await page.waitForFunction((s) => lab.flight.scale === Number(s), size);
      assert.equal(
        await page.evaluate(() =>
          Math.round(lab.flight.omega ** 2 * 3200 * lab.flight.scale * 100),
        ),
        981,
      );
    }
    await click('Industrial · 16 bays');
    await snap('industrial');
    await click('Cutaway');
    await snap('section');
    await page.getByLabel('Section', { exact: true }).fill('152');
    await snap('cut');
    await click('Walk');
    await page.waitForFunction(() => lab.actorView.actor.step >= 200);
    await snap('walk');
    await page.keyboard.down('d');
    await page.waitForFunction(() => lab.actorView.actor.heading < -0.24);
    await page.keyboard.up('d');
    await click('Stop');
    await click('Flat map');
    await page.waitForFunction(() => lab.flat() === 1);
    await snap('map');
    await click('Cylinder');
    await page.waitForFunction(() => lab.flat() === 0);
    await click('Fly plane');
    await snap('start');
    await page.waitForFunction(
      () => lab.actorView.actor.clearance > 7,
      undefined,
      { timeout: 70000 },
    );
    await snap('flight');
    await click('Flat map');
    await page.waitForFunction(() => lab.flat() === 1);
    await snap('plane-map');
    await click('Cylinder');
    if (process.argv.includes('--land')) {
      await page.waitForFunction(
        () => lab.actorView.actor.stopped || lab.actorView.actor.outside,
        undefined,
        { timeout: 125000 },
      );
      await snap('land');
      const result = await page.evaluate(() => {
        const { stopped, peak, takeoff, touchdown, sink, rebound, x, z } =
          lab.actorView.actor;
        return { stopped, peak, takeoff, touchdown, sink, rebound, x, z };
      });
      console.log(result);
      assert.ok(result.stopped && result.peak > 5 && result.rebound < 0.3);
    }
    await click('Take control');
    await page.getByLabel('Throttle').fill('40');
    await page.keyboard.down('q');
    assert.ok(
      await page.evaluate(
        () =>
          !lab.actorView.actor.auto &&
          lab.actorView.actor.throttle === 0.4 &&
          lab.actorView.actor.rudder === 1,
      ),
    );
    await page.keyboard.up('q');
    await click('Rover');
    await snap('rover');
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
