import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

export default defineVideo({
  ...settings,
  segments: [
    { id: 'bound', narration: 'Watch the back paws push off. For a moment, all four paws are in the air.' },
    { id: 'heavy', narration: 'Here’s the chunky cat at half speed. The belly and tail follow the landing.' },
    { id: 'space', narration: 'Back at full speed, with the space boots and the gentler googly eyes.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=56&elevation=0.065');
    await shot(page, { speed: 100 }, 'run');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({ page, video }) {
    await video.segment('bound', async () => { await video.hold(5300); });
    await video.segment('heavy', async () => {
      await shot(page, { speed: 50, girth: 14, fur: '#8090a5', tux: true, muzzle: true }, 'reset');
      await video.hold(5600);
    });
    await video.segment('space', async () => {
      await shot(page, { speed: 100, girth: 10, gear: true, fur: '#302d31' }, 'reset');
      await video.hold(5100);
    });
  },
});
