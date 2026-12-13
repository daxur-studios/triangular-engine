import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../../../../tools/kokoro-narration.mjs';

const url = pathToFileURL(resolve('artifacts/capsule-human/humans.html')).href;

export default defineVideo({
  viewport: { width: 1040, height: 720 },
  captureFps: 30,
  pointer: { x: 1038, y: 718 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11'] },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'shaggy', narration: 'Shaggy takes a breath. His eyes lead the turn, and his hair follows.' },
    { id: 'pigtails', narration: 'Watch the curls settle after each tilt. Both necks move in sync.' },
  ],
  async ready(page) {
    await page.goto(url + '?still');
    // Warm up both pairs before recording the live animation.
    await page.evaluate(() => {
      document.getElementById('pigtails').click();
      document.getElementById('shaggy').click();
    });
  },
  async run({ page, video }) {
    await video.segment('shaggy', async () => {
      await page.evaluate(() => document.getElementById('play').click());
      await video.hold(3370);
      await page.evaluate(() => {
        document.querySelector('[data-angle="0"]').click();
        document.getElementById('close').click();
      });
      await video.hold(3040);
    });
    await video.segment('pigtails', async () => {
      await page.evaluate(() => {
        document.getElementById('rest').click();
        document.getElementById('pigtails').click();
        document.getElementById('play').click();
      });
      await video.hold(3650);
      await page.evaluate(() => document.querySelector('[data-angle="35"]').click());
      await video.hold(4000);
    });
  },
});
