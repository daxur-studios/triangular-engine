import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

const select = (page, mode) => page.evaluate(id => document.getElementById(id).click(),mode);

export default defineVideo({
  ...settings,
  segments: [
    { id: 'peach', narration: 'Four little paws tuck away, the tail curls round, and we have a loaf.' },
    { id: 'heavy', narration: 'The sleepy one takes a nice slow breath. Watch that little ear.' },
    { id: 'orbit', narration: 'Even astronauts need a nap. Time to wake up, space kitty.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=52&elevation=.18');
    await shot(page, {}, 'idle');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({page,video}) {
    await video.segment('peach', async () => {
      await video.hold(450);
      await select(page,'loaf');
      await video.hold(5900);
    });
    await video.segment('heavy', async () => {
      await shot(page, {girth:14, wobble:130, fur:'#8090a5', tux:true, muzzle:true},'reset');
      await video.hold(6200);
    });
    await video.segment('orbit', async () => {
      await shot(page, {girth:10, gear:true, wobble:100, fur:'#302d31'},'reset');
      await video.hold(2700);
      await select(page,'idle');
      await video.hold(5650);
    });
  },
});
