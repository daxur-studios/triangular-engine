import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

export default defineVideo({
  ...settings,
  segments: [
    { id: 'walk', narration: 'Four little steps, and a tail that swings behind each turn.' },
    { id: 'eyes', narration: 'Watch the pupils bounce. One settles just after the other.' },
    { id: 'waddle', narration: 'With a bigger belly, the steps get shorter, and the whole cat waddles.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=52&elevation=0.07');
    await shot(page, {speed: 90}, 'walk');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({ page, video }) {
    await video.segment('walk', async () => { await video.hold(4250); });
    await video.segment('eyes', async () => {
      await shot(page, { speed: 65 }, 'face');
      await video.hold(4250);
    });
    await video.segment('waddle', async () => {
      await shot(page, { speed: 100, wobble: 135, girth: 14, fur:'#8090a5', tux:true, muzzle:true }, 'reset');
      await video.hold(5200);
    });
  },
});
