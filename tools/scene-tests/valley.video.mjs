import valleyReady from '../valley-ready.cjs';
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1440, height: 810 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  captureFps: 30,
  pointer: { x: 120, y: 620 },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'ground', caption: '01    /    Village footprints',
      narration: 'Start with the painted ground. Follow the curved road past the grain fields to the teal roof.' },
    { id: 'volume', caption: '02    /    Same sites in 3D',
      narration: 'Now the roofs and trees rise from those same spots. The sun stays fixed for this comparison.' },
    { id: 'orbit', caption: '03    /    Seed 3    •    From orbit',
      narration: 'Here is where the village sits on the planet. Watch the clearing as we come down.' },
    { id: 'close', caption: '04    /    Automatic detail    •    Approach',
      narration: 'The hall comes first. Then the smaller houses and the forest take shape. Look for the stones along the road.' },
    { id: 'return', caption: '05    /    Automatic detail    •    Climb',
      narration: 'On the way back out, the small stones go first. The grove and the larger roofs stay visible much longer.' },
  ],
  async ready(page) {
    await page.goto('/planet-showcase?seed=3&detail=valley&scale=real');
    await page.getByRole('button', { name: 'Village', exact: true }).waitFor({timeout:90000});
    // Reserve the bottom strip for the recorder's captions.
    await page.addStyleTag({content: 'app-planet-showcase section:has(input[aria-label="Distance"]) {margin-bottom:74px} .capture-controls {display:none!important}'});
    await page.waitForFunction(() => {
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      return c.valley().instances && c.land()?.terrain()?.stats.drawn && c.engine.fpsController;
    });
    await page.evaluate(() => {
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      c.detail.set('Paint');
    });
    await page.evaluate(async () => {
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      await new Promise(resolve => {
        let frames = 0;
        const sub = c.engine.renderComplete$.subscribe(() => {
          if (c.land()?.terrain()?.stats.drawn && ++frames >= 120) {
            sub.unsubscribe();
            resolve();
          }
        });
      });
    });
    await valleyReady(page);
  },
  async run({page,video}) {
    const click = name => video.click(page.getByRole('button', {name,exact:true}));
    await video.segment('ground',async () => { await video.hold(4000); });
    await video.segment('volume',async () => { await click('Auto'); await video.hold(3400); });
    await video.segment('orbit',async () => { await click('From orbit'); await video.hold(5950); });
    await video.segment('close',async () => { await video.hold(9800); });
    await video.segment('return',async () => {
      await page.waitForFunction(() => document.querySelector('app-planet-showcase section')?.textContent.includes('7200 m'), undefined, {timeout:20000});
      await video.hold(800);
      await click('Village');
      await video.hold(2350);
    });
  },
});
