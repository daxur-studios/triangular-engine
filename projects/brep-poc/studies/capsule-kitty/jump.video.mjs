import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

export default defineVideo({
  ...settings,
  segments: [
    { id: 'jump', narration: 'A little crouch, then the back paws push off. The front paws catch the landing.' },
    { id: 'heavy', narration: 'Here’s the chunky cat at half speed. Watch the belly settle after the paws touch down.' },
    { id: 'space', narration: 'And here’s the space kitty at full speed, with a little bounce in the eyes.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=56&elevation=.065');
    await shot(page, { speed: 100 }, 'jump');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({ page, video }) {
    await video.segment('jump', async () => { await video.hold(5400); });
    await video.segment('heavy', async () => {
      await shot(page, { speed: 50, girth: 14, fur: '#8090a5', tux: true, muzzle: true }, 'reset');
      await video.hold(6100);
    });
    await video.segment('space', async () => {
      await shot(page, { speed: 100, girth: 10, gear: true, fur: '#302d31' }, 'reset');
      await video.hold(5400);
    });
  },
});
