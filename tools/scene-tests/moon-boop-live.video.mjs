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
    { id: 'follow', narration: 'The cats block our usual view. Watch the camera step sideways.' },
    { id: 'return', narration: 'Once the path clears, it waits two seconds, then slides back.' },
    { id: 'hold', narration: 'Leaves briefly cover the collector. We keep the side view.' },
  ],
  async ready(page) {
    await page.goto('/cat-space-program');
    await page.waitForFunction(() => window.moonBoopDemo?.ready() && !!window.moonBoopDemo.shot);
    assert(await page.evaluate(() => window.moonBoopDemo.act('reset', 'departure')));
    await page.waitForFunction(() => !window.moonBoopDemo.read().cats.some(c => c.id === 4));
    assert(await page.evaluate(() => {
      const d = window.moonBoopDemo;
      return d.act('pause') && d.act('select', 'collector') && d.act('highlights');
    }));
    await page.waitForFunction(() => !window.moonBoopDemo.shot().moving &&
      document.querySelector('.focus-overlay text')?.textContent.trim() === 'COLLECTOR');
  },
  async run({ page, video }) {
    const click = name => video.click(page.getByRole('button', { name, exact: true }));
    await video.segment('follow', async () => {
      await click('Auto follow');
      await page.waitForFunction(() => {
        const shot = window.moonBoopDemo.shot();
        return !shot.moving && ['left', 'right', 'quarter'].includes(shot.auto?.angle) &&
          shot.auto.visibility === 1 && shot.auto.profileVisibility < 1;
      });
    });
    await video.segment('return', async () => {
      await click('Resume');
      await click('Start collecting cats');
      await page.waitForFunction(() => {
        const shot = window.moonBoopDemo.shot();
        return shot.auto?.angle === 'profile' && !shot.moving;
      });
    });
    await video.segment('hold', async () => {
      await page.waitForFunction(() => {
        const d = window.moonBoopDemo;
        return d.read().collector.phase === 'returning' && d.shot().auto.visibility === 1;
      });
      await video.hold(1200);
      const shot = await page.evaluate(() => window.moonBoopDemo.shot());
      assert.equal(shot.auto.angle, 'profile');
      assert.equal(shot.focus?.id, 'collector');
    });
  },
});
