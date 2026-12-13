import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

const select = (page, mode) => page.evaluate(id => document.getElementById(id).click(),mode);

export default defineVideo({
  ...settings,
  segments: [
    { id: 'peach', narration: 'One little peek. Then paws out, bum up, and a big stretch.' },
    { id: 'heavy', narration: 'A little slower this time. Watch the belly wobble as those paws come back in.' },
    { id: 'orbit', narration: 'Space kitty keeps the stretch short. Got to leave room for those boots.' },
  ],
  async ready(page) {
    await page.goto(url+'?still&angle=58&elevation=.115');
    await shot(page, {}, 'loaf');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({page,video}) {
    await video.segment('peach', async () => {
      await video.hold(620);
      await select(page,'idle');
      await video.hold(5850);
    });
    await video.segment('heavy', async () => {
      await shot(page,{girth:14, speed:65, wobble:130, fur:'#8090a5', tux:true, muzzle:true},'stretch');
      await video.hold(8520);
    });
    await video.segment('orbit', async () => {
      await shot(page,{gear:true, girth:10, speed:100, wobble:100, fur:'#302d31'},'stretch');
      await video.hold(5900);
    });
  },
});
