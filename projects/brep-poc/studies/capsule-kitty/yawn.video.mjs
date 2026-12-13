import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

export default defineVideo({
  ...settings,
  segments: [
    { id: 'wake', narration: 'A long stretch, followed by an even bigger yawn.' },
    { id: 'close', narration: 'Here it is up close. Watch for the little pink tongue.' },
    { id: 'orbit', narration: 'And now the whole crew is yawning.' },
  ],
  async ready(page) {
    await page.goto(url+'?still&angle=39&elevation=.065');
    await shot(page, {}, 'loaf');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({page,video}) {
    await video.segment('wake', async () => {
      await video.hold(400);
      await page.evaluate(() => document.getElementById('idle').click());
      await video.hold(5750);
    });
    await video.segment('close', async () => {
      await shot(page,{girth:14, speed:80, fur:'#8090a5', tux:true, muzzle:true},'stretch','face');
      await video.hold(7080);
    });
    await video.segment('orbit', async () => {
      await shot(page,{gear:true, girth:10, speed:100, fur:'#302d31'},'stretch');
      await video.hold(5660);
    });
  },
});
