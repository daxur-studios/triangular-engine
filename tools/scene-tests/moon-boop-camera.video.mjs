import assert from 'node:assert/strict';
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1360, height: 880 },
  pointer: { x: 1060, y: 490 },
  browser: { channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=d3d11'] },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'pick', narration: 'Six cats in a tower. One human on duty. Let’s pick our volunteer.' },
    { id: 'follow', narration: 'The camera follows the collector, even when the lift starts moving.' },
    { id: 'lift', narration: 'Cat four needs a head pat. Up we go.' },
    { id: 'purr', narration: 'Cat four is purring. All six cats are still on the tower.' },
  ],
  async ready(page) {
    await page.goto('/cat-space-program');
    await page.waitForFunction(() => window.moonBoopDemo?.ready() && !!window.moonBoopDemo.shot);
    assert(await page.evaluate(() => window.moonBoopDemo.act('reset', 'petting') && window.moonBoopDemo.act('pause')));
    await page.waitForFunction(() => !window.moonBoopDemo.shot().moving &&
      window.moonBoopDemo.targets().some(t => t.id === 'collector'));
  },
  async run({ page, video }) {
    const click = name => video.click(page.getByRole('button', { name, exact: true }));
    const waitForShot = (view, id) => page.waitForFunction(({ view, id }) => {
      const shot = window.moonBoopDemo.shot();
      return shot.view === view && !shot.moving && shot.focus?.id === id &&
        document.querySelector('.focus-overlay text')?.textContent.trim() === (id === 'collector' ? 'COLLECTOR' : 'CAT 4');
    }, { view, id });
    await video.segment('pick', async () => {
      const point = await page.evaluate(() => {
        const rect = document.querySelector('scene canvas').getBoundingClientRect();
        const target = window.moonBoopDemo.targets().find(t => t.id === 'collector');
        return {
          x: rect.left + rect.width * (target.x + target.width / 2) / 100,
          y: rect.top + rect.height * (target.y + target.height / 2) / 100,
        };
      });
      await video.clickAt(point.x, point.y);
      assert.equal(await page.evaluate(() => window.moonBoopDemo.selection()), 'collector');
      await click('Show focus box');
      await waitForShot('care', 'collector');
      await video.hold(1300);
    });
    await video.segment('follow', async () => {
      await click('Follow human');
      await waitForShot('collector', 'collector');
      await click('Resume');
      await video.hold(650);
    });
    await video.segment('lift', async () => {
      await click('Pet Cat 4');
      await page.waitForFunction(() => window.moonBoopDemo.read().collector.y > 0 &&
        window.moonBoopDemo.shot().focus?.id === 'collector');
      await page.waitForFunction(() => window.moonBoopDemo.read().pets === 1);
      assert(await page.evaluate(() => window.moonBoopDemo.act('select', 'cat-4')));
      await waitForShot('collector', 'cat-4');
      await video.hold(700);
    });
    await video.segment('purr', async () => {
      await click('Care cam');
      await waitForShot('care', 'cat-4');
      const state = await page.evaluate(() => window.moonBoopDemo.read());
      assert.equal(state.cats.find(c => c.id === 4).careBy, 'human');
      assert.equal(state.cats.filter(c => c.place === 'stacked').length, 6);
      assert.equal(state.departures, 0);
      await video.hold(1400);
    });
  },
});
