import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  captureMode:'stepped', captureFps:20, viewport:{width:1280,height:720},
  pointer:{x:60,y:360}, browser:{channel:'chromium',args:['--use-angle=d3d11']},
  audioProvider:kokoroNarration(),
  stepFrame:(page,ms)=>page.evaluate(dt=>window.crossingLab.frame(dt/1000),ms),
  segments:[
    {id:'calm',narration:'Watch the tug beside the fixed marker. Eight points under the hull feel the same waves that we draw on screen.'},
    {id:'storm',narration:'Now a storm. The bow and stern lift at different times. The angle on the left shows how far the tug tilts.'},
    {id:'cylinder',narration:'Inside this spinning habitat, the ocean curves overhead. Hold the simulation, and the fine ripples still move.'},
    {id:'plane',narration:'Here is the flat ocean. At the waterline you can see a crest pass between you and the boat. Now look up from below.'},
  ],
  async ready(page) {
    await page.goto(pathToFileURL('artifacts/ocean-crossing/OceanWaves.html').href+'?stepped');
    await page.waitForFunction(()=>!!window.crossingLab);
  },
  async run({page,video}) {
    const press=selector=>video.click(page.locator(selector));
    await video.segment('calm',async()=>{
      await video.hold(3900);
      await press('[data-sea="1.1"]');
      await video.hold(4150);
    });
    await video.segment('storm',async()=>{
      await press('[data-sea="2.75"]');
      await video.hold(8300);
    });
    await video.segment('cylinder',async()=>{
      await press('[data-world=cylinder]');
      await video.hold(3900);
      await press('#hold');
      await video.hold(3250);
      await press('#hold');
    });
    await video.segment('plane',async()=>{
      await press('[data-world=plane]');
      await video.hold(1450);
      await press('[data-sea="1.1"]');
      await press('#surface');
      await video.hold(4450);
      await press('#below');
      await video.hold(2850);
    });
  },
});
