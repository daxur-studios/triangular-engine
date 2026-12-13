import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const out = resolve('artifacts/capsule-human');
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1024, height: 820 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const url = pathToFileURL(resolve(out, 'humans.html')).href;
  const save = async (name) => {
    await page.screenshot({ path: resolve(out, name + '.png') });
    assert.deepEqual(errors, []);
    console.log(name);
  };
  await page.goto(url + '?still');
  const click = (selector) => page.locator(selector).evaluate((el) => el.click());
  const quick = process.argv.includes('--quick');
  for (const name of ['shaggy', 'pigtails']) {
    await click('#' + name);
    for (const [view, degrees] of Object.entries({ oblique: 35, front: 0, side: 90, back: 180 })) {
      if (quick && view !== 'oblique' && view !== 'back') continue;
      await click('[data-angle="' + degrees + '"]');
      await save(name + '-' + view);
    }
    if (quick) continue;
    await click('[data-angle="35"]');
    await click('#close');
    await page.setViewportSize({ width: 1120, height: 536 });
    await save(name + '-face');
    for (const degrees of [0, 90]) {
      await click('[data-angle="' + degrees + '"]');
      await save(name + '-face-' + degrees);
    }
    await click('#close');
    await page.setViewportSize({ width: 1024, height: 820 });
  }
  if (quick) await page.setViewportSize({ width: 390, height: 730 });
  await page.goto(url);
  if (quick) {
    await save('mobile');
  } else {
    await page.click('#pigtails');
    await page.click('#close');
    await page.click('[data-angle="0"]');
    await page.mouse.move(340, 300);
    await page.mouse.down();
    await page.mouse.move(390, 300);
    await page.mouse.up();
    assert.equal(await page.locator('input').inputValue(), '30');
    await save('controls');
    await page.setViewportSize({ width: 390, height: 730 });
    await page.click('#close');
    await save('mobile');
  }
} finally {
  await browser.close();
}
