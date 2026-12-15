import valleyReady from '../valley-ready.cjs';
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1440, height: 810 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist'] },
  captureFps: 30,
  pointer: { x: 66, y: 609 },
  audioProvider: kokoroNarration(),
  segments: [
    { id:'overview',caption:'01    /    Two river towns',
      narration:'Between the teal hall and the red one, the road crosses two rivers.' },
    { id:'west',caption:'02    /    The western crossing',
      narration:'Start at the teal hall. The road bends south, then crosses the wider channel at an angle.' },
    { id:'east',caption:'03    /    Along the grain fields',
      narration:'The grain fields sit on dry ground. Just beyond them, a shorter bridge leads into the eastern town.' },
    { id:'approach',caption:'04    /    Globe to bridge',
      narration:'Now watch from orbit. Find the red roof near the coast. As we come down, you can trace the water through the forest.' },
    { id:'return',caption:'05    /    Bridge to globe',
      narration:'On the climb, look for the island by the long bridge. The river keeps its shape as the smaller trees flatten into the ground.' },
    { id:'paint',caption:'06    /    Surface paint and automatic detail',
      narration:'Here is the route with just the surface paint. Now the buildings and trees are back. Both bridges stay on the same banks.' },
  ],
  async ready(page) {
    await page.goto('/planet-showcase?seed=3&detail=valley');
    const button = name => page.getByRole('button',{name,exact:true});
    await button('Towns').waitFor({timeout:90000});
    await page.addStyleTag({content:'app-planet-showcase section:has(input[aria-label="Distance"]) {margin-bottom:74px;zoom:0.85} .capture-controls {display:none!important}'});
    await page.waitForFunction(()=>{
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      return c.valley().costs.bridge===2 && c.valley().instances && c.land()?.terrain()?.stats.drawn;
    });
    await valleyReady(page);
    await button('Globe').click();
    await valleyReady.globe(page);
    await button('Towns').click();
    await valleyReady(page);
  },
  async run({page,video}) {
    const click = name => video.click(page.getByRole('button',{name,exact:true}));
    await video.segment('overview',async()=>{await video.hold(4600);});
    await video.segment('west',async()=>{await click('Follow road'); await video.hold(7100);});
    await video.segment('east',async()=>{
      await page.waitForFunction(()=>{
        const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
        return c.zoom()===0 && c.roadStart===undefined;
      },undefined,{timeout:17000});
      await video.hold(1400);
    });
    await video.segment('approach',async()=>{await click('Fly'); await video.hold(9900);});
    await video.segment('return',async()=>{
      await page.waitForFunction(()=>window.ng.getComponent(document.querySelector('app-planet-showcase')).zoom()===1,undefined,{timeout:18000});
      await video.hold(1200);
    });
    await video.segment('paint',async()=>{
      await click('Paint');
      await click('Towns');
      await video.hold(3400);
      await click('Auto');
      await video.hold(4500);
    });
  }
});
