import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const out = resolve('artifacts/capsule-human');
const hardware = process.argv.includes('--hardware');
const browser = await chromium.launch({
  headless: true,
  channel: hardware ? 'chrome' : undefined,
  args: hardware ? ['--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1024, height: 820 },
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const url = pathToFileURL(resolve(out, 'humans.html')).href;
  const save = async (name) => {
    await page.screenshot({ path: resolve(out, name + '.png'), timeout: 90000 });
    assert.deepEqual(errors, []);
    console.log(name);
  };
  const selected = ['shaggy', 'pigtails'].find((name) => process.argv.includes('--' + name));
  await page.goto(url + '?still&style=' + (selected ?? 'shaggy'));
  const click = (selector) => page.locator(selector).evaluate((el) => el.click());
  const quick = process.argv.includes('--quick');
  async function hairSheet() {
    const name = selected ?? 'shaggy';
    await page.setViewportSize({ width: 1120, height: 536 });
    assert.equal(await page.locator('#' + name).getAttribute('aria-pressed'), 'true');
    await click('#close');
    const sheet = await page.evaluate((width) => {
      const source = document.querySelector('canvas');
      const target = document.createElement('canvas');
      const height = source.height;
      target.width = width * 4;
      target.height = height * 2 + 48;
      const ctx = target.getContext('2d');
      ctx.fillStyle = '#f9eed9';
      ctx.fillRect(0, 0, target.width, target.height);
      // Read each WebGL frame in the same event as the turn, before presentation.
      for (const [column, angle] of [0, 35, 90, 180].entries()) {
        document.querySelector('[data-angle="' + angle + '"]').click();
        for (const row of [0, 1]) {
          const center = source.width * (0.25 + row * 0.5);
          ctx.drawImage(
            source,
            center - width / 2,
            0,
            width,
            height,
            column * width,
            row * (height + 48),
            width,
            height,
          );
        }
      }
      return target.toDataURL().split(',')[1];
    }, name === 'shaggy' ? 430 : 560);
    assert.deepEqual(errors, []);
    await writeFile(resolve(out, name + '-hair.png'), Buffer.from(sheet, 'base64'));
  }
  if (process.argv.includes('--idle')) await idleViews();
  else if (process.argv.includes('--hair')) await hairSheet();
  else await views();

  async function idleViews() {
    await page.setViewportSize({ width: 1080, height: 630 });
    // Advance the viewer's own frame loop deterministically, without sleeping.
    await page.evaluate(() => {
      let tick;
      window.requestAnimationFrame = (callback) => { tick = callback; return 1; };
      window.cancelAnimationFrame = () => { tick = undefined; };
      window.advance = (ms) => tick?.(ms);
    });
    const advance = (ms) => page.evaluate(t => window.advance(t), ms);
    for (const style of ['shaggy', 'pigtails']) {
      await click('#' + style);
      await click('#rest');
      await click('[data-angle="0"]');
      await click('#play');
      await advance(0);
      await click('#close');
      await advance(800);
      await save(style + '-blink');
      await advance(1400);
      await save(style + '-tilt');
      await click('#play');
      assert.equal(await page.textContent('#play'), 'Resume');
      await advance(3000);
      await click('[data-angle="90"]');
      await save(style + '-tilt-side');
      await click('#play');
      await advance(3000);
      await advance(6800);
      await click('#close');
      await click('[data-angle="35"]');
      await save(style + '-breath');
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url);
    assert.equal(await page.textContent('#play'), 'Idle');
    await page.setViewportSize({ width: 390, height: 730 });
    await click('#pigtails');
    await click('#play');
    assert.equal(await page.textContent('#play'), 'Pause');
    await click('#rest');
    assert.equal(await page.textContent('#play'), 'Idle');
    await save('mobile');
  }

  async function views() {
    for (const name of selected ? [selected] : ['shaggy', 'pigtails']) {
      await click('#' + name);
      for (const [view, degrees] of Object.entries({
        oblique: 35,
        front: 0,
        side: 90,
        back: 180,
      })) {
        if (quick && view !== 'oblique' && view !== 'back') continue;
        await click('[data-angle="' + degrees + '"]');
        await save(name + '-' + view);
      }
      if (quick) continue;
      await click('[data-angle="35"]');
      await click('#close');
      await page.setViewportSize({ width: 1120, height: 536 });
      await save(name + '-face');
      for (const degrees of [0, 90, 180]) {
        await click('[data-angle="' + degrees + '"]');
        await save(name + '-face-' + degrees);
      }
      await click('#close');
      await page.setViewportSize({ width: 1024, height: 820 });
    }
    if (selected) return;
    if (quick) await page.setViewportSize({ width: 390, height: 730 });
    await page.goto(url);
    await click('#rest');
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
      await page.click('[data-angle="0"]');
      await save('mobile-face');
      await page.click('#close');
      await save('mobile');
    }
  }
} finally {
  await browser.close();
}
