import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const out = resolve('artifacts/capsule-human');
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--use-angle=d3d11'],
});
try {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.setDefaultTimeout(90000);
  const url = pathToFileURL(resolve(out, 'workshop.html')).href;
  await page.addInitScript(() => {
    window.calls = [];
    for (const method of ['start', 'stop']) {
      const original = AudioBufferSourceNode.prototype[method];
      AudioBufferSourceNode.prototype[method] = function (...args) {
        window.calls.push(method);
        return original.apply(this, args);
      };
    }
  });
  const save = async (name) => {
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.screenshot({ path: resolve(out, 'workshop-' + name + '.png') });
    console.log(name);
  };
  await page.goto(url);
  console.log('Opened workshop');
  assert.deepEqual(errors, []);
  await page.waitForSelector('#gallery button:last-child[data-ready]');
  assert.equal(await page.locator('#gallery canvas').count(), 10);
  assert.equal(await page.textContent('#play span'), 'Play');
  await save('desktop');
  const express = async (name) => {
    await page.getByRole('button', { name, exact: true }).click();
    assert.equal(await page.textContent('#moods [aria-pressed="true"]'), name);
  };
  await page.click('#zoom');
  const calls = () => page.evaluate(() => window.calls);
  await express('Angry');
  assert.deepEqual(await calls(), []);
  await page.click('#sound');
  assert.deepEqual(await calls(), ['start']);
  await page.evaluate(() => {
    const repeat = document.querySelector('#moods [aria-pressed="true"]');
    repeat.click();
    repeat.click();
    document.querySelector('#sound').click();
  });
  assert.deepEqual((await calls()).slice(-4), [
    'start',
    'stop',
    'start',
    'stop',
  ]);
  await express('Natural');
  await page.click('#sound');
  const before = (await calls()).length;
  for (const name of [
    'Excited',
    'Terrified',
    'Delighted',
    'Clueless',
    'Angry',
    'Suspicious',
    'Sad',
    'Mischievous',
  ]) {
    await express(name);
    await save(name.toLowerCase());
  }
  assert.equal(
    (await calls()).slice(before).filter((c) => c === 'start').length,
    8,
  );
  await express('Natural');
  await page.click('#zoom');
  await page.click('text=3D guide');
  assert.equal(await page.inputValue('#head'), '91');
  assert.equal(await page.inputValue('#legs'), '66');
  await page.click('text=Drawing');
  assert.equal(await page.inputValue('#head'), '81');
  await page.click('#reset');
  assert.equal(await page.inputValue('#legs'), '0');
  await page.click('#play');
  await page.selectOption('#gait', 'walk');
  await page.selectOption('#gait', 'run');
  await page.click('#play');
  await save('run');
  await page.selectOption('#gait', 'idle');
  await page.click('#shuffle');
  const seed = await page.inputValue('#seed');
  const hash = () => page.evaluate(() => location.hash);
  const shuffled = await hash();
  await page.click('#reset');
  await page.fill('#seed', seed);
  await page.click('#roll');
  assert.equal(await hash(), shuffled);
  const select = (i) => page.locator('#gallery button').nth(i).click();
  await select(9);
  assert.equal(await page.textContent('#name'), 'Bruno');
  await page.click('#gear');
  await page.click('#zoom');
  await save('bruno');
  await page.click('[aria-label="Bare"]');
  await page.click('[aria-label="Wire"]');
  const wire = await hash();
  assert.match(wire, /^#C3-/);
  await save('bruno-wire');
  await page.click('[aria-label="Black cap"]');
  await page.click('[aria-label="Goggles"]');
  assert.equal(await page.getAttribute('[aria-label="Bare"]', 'aria-pressed'), 'true');
  await page.click('[aria-label="Wire"]');
  assert.equal(await hash(), wire);
  await page.click('#zoom');
  await select(4);
  await page.click('#hair');
  await page.click('[aria-label="Sea"]');
  await page.click('#zoom');
  await save('buns');
  for (const [i, name, control] of [
    [6, 'Bob cut', 'Length'],
    [7, 'Curly afro', 'Lift'],
    [8, 'Ponytail', 'Tie angle'],
  ]) {
    await select(i);
    assert.equal(await page.textContent('#name'), name);
    assert.equal(await page.textContent('[for="angle"]'), control);
    await save('cut-' + i);
    const start = await hash();
    await page.locator('#angle').press('End');
    await page.locator('#volume').press('End');
    assert.notEqual(await hash(), start);
    await page.selectOption('#gait', 'run');
    await page.click('#play');
    await save('motion-' + i);
    await page.click('#play');
    await page.selectOption('#gait', 'idle');
    await page.click('#reset');
    assert.equal(await hash(), start);
  }
  await select(4);
  await page.click('[aria-label="Sea"]');
  await page.click('#codes');
  const code = await page.inputValue('#code');
  await page.click('#close');
  await select(2);
  await page.click('#gear');
  await page.click('[aria-label="Curled"]');
  await page.locator('#goofy').press('End');
  await page.click('#front');
  await save('static');
  await page.click('#codes');
  await page.fill('#code', 'invalid');
  await page.click('#load');
  assert.equal(await page.textContent('#message'), 'Invalid code');
  await page.fill('#code', code);
  await page.click('#load');
  assert.equal(await hash(), '#' + code);
  await select(0);
  await page.click('[aria-label="Goggles"]');
  await save('goggles');
  await page.click('[aria-label="Classic"]');
  await page.click('[aria-label="Radio"]');
  await page.click('[aria-label="Glasses"]');
  await page.click('[aria-label="Beard"]');
  await page.click('[aria-label="Sky"]');
  await page.locator('#model').press('ArrowRight');
  await save('gear');
  const dressed = await hash();
  assert.match(dressed, /^#C2-/);
  await express('Delighted');
  await save('gear-laugh');
  assert.equal(await hash(), dressed);
  await page.click('#reset');
  assert.equal(
    await page.textContent('#moods [aria-pressed="true"]'),
    'Delighted',
  );
  assert.match(await hash(), /^#C1-/);
  await page.click('#codes');
  await page.fill('#code', dressed.slice(1));
  await page.click('#load');
  await page.reload();
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false');
  await page.waitForSelector('#gallery button:last-child[data-ready]');
  assert.equal(await page.textContent('#name'), 'Shaggy');
  assert.equal(
    await page.textContent('#moods [aria-pressed="true"]'),
    'Natural',
  );
  await page.click('#gear');
  for (const item of ['Beard', 'Glasses', 'Radio', 'Sky'])
    assert.equal(
      await page.getAttribute('[aria-label="' + item + '"]', 'aria-pressed'),
      'true',
    );
  await page.locator('#model').press('ArrowRight');
  await page.setViewportSize({ width: 390, height: 844 });
  await save('phone-gear');
  await page.fill('#seed', '2000000');
  await page.click('#roll');
  assert.equal(await page.textContent('#name'), 'Pigtails');
  await page.click('#zoom');
  await express('Mischievous');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await save('phone-pilot');
  await express('Natural');
  await page.click('#zoom');
  await page.evaluate(() => scrollTo(0, 0));
  await select(4);
  await page.click('#shape');
  await save('phone');
  await select(8);
  await save('phone-pony');
  await select(5);
  await page.click('#shape');
  await page.click('[aria-label="Capsule"]');
  await page.click('[aria-label="Tone 5"]');
  await page.locator('#legs').press('End');
  await page.locator('#head').press('Home');
  await page.click('#zoom');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await save('phone-edit');
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.click('#zoom');
  await page.click('#front');
  await save('compact');
  await select(7);
  await save('compact-afro');
  await page.click('#gear');
  await page.click('[aria-label="Goggles"]');
  await page.click('[aria-label="Radio"]');
  await page.selectOption('#gait', 'run');
  await express('Clueless');
  await page.click('#play');
  await save('compact-radio');
} finally {
  await browser.close();
}
