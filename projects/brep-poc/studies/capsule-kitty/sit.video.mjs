import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { settings, shot, url } from './video-setup.mjs';

const select = (page, mode) => page.evaluate(id => document.getElementById(id).click(),mode);
async function sitAndRise(page,video,hold,rise) {
  await video.hold(550);
  await select(page,'sit');
  await video.hold(hold);
  await select(page,'idle');
  await video.hold(rise);
}

export default defineVideo({
  ...settings,
  segments: [
    { id: 'peach', narration: 'Front paws first. Then the back paws tuck in, and up we go again.' },
    { id: 'heavy', narration: 'At half speed, watch the belly settle just after the paws land.' },
    { id: 'orbit', narration: 'And back at full speed, the little space cat takes a seat.' },
  ],
  async ready(page) {
    await page.goto(url + '?still&angle=52&elevation=.075');
    await shot(page, {}, 'idle');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 20);
  },
  async run({page,video}) {
    await video.segment('peach', async () => {
      await sitAndRise(page,video,2900,2100);
    });
    await video.segment('heavy', async () => {
      await shot(page, {girth:14, speed:50, wobble:135, fur:'#8090a5', tux:true, muzzle:true},'reset');
      await sitAndRise(page,video,3700,3100);
    });
    await video.segment('orbit', async () => {
      await shot(page, {girth:10, gear:true, speed:100, wobble:100, fur:'#302d31'},'reset');
      await sitAndRise(page,video,2900,2100);
    });
  },
});
