import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

export default defineVideo({
  ...settings,
  segments: [
    { id: 'idle', narration: 'Watch the ears. A little flick, a glance to the side, and then a slow blink.' },
    { id: 'sit', narration: 'Here’s the chunky kitty sitting down. The back paws tuck forward, and the tail curls out to the side.' },
    { id: 'space', narration: 'Even in the space suit, the kitty keeps breathing and looking around.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=43&elevation=.094');
    await shot(page, {}, 'idle');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({ page, video }) {
    await video.segment('idle', async () => { await video.hold(6600); });
    await video.segment('sit', async () => {
      await shot(page, { girth: 14, fur: '#8090a5', tux: true, muzzle: true }, 'sit');
      await video.hold(7100);
    });
    await video.segment('space', async () => {
      await shot(page, { girth: 10, gear: true, fur: '#302d31' }, 'reset');
      await video.hold(6300);
    });
  },
});
