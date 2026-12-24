import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  captureMode:'stepped', captureFps:24, viewport:{width:1280,height:720},
  pointer:{x:60,y:390}, browser:{channel:'chromium',args:['--use-angle=d3d11']},
  audioProvider:kokoroNarration(),
  stepFrame:(page,ms)=>page.evaluate(dt=>window.crossingLab.frame(dt/1000),ms),
  segments:[
    {id:'planet',narration:'On the planet, watch the water move between the posts. They are one metre apart. Each small wave leaves a thin edge of foam.'},
    {id:'storm',narration:'Here comes the storm. The waves steepen as they reach shallow water. Watch how far the wash climbs up the sand.'},
    {id:'ring',narration:'Inside the spinning cylinder, the ocean curves up overhead. Compare the same beach in calm water, then in a storm.'},
    {id:'flat',narration:'Here is the flat world. Switch off the foam and you can still see the shape of the breakers. The water itself is moving.'},
  ],
  async ready(page) {
    await page.goto(pathToFileURL('artifacts/ocean-crossing/OceanShore.html').href+'?stepped');
    await page.waitForFunction(()=>!!window.crossingLab);
  },
  async run({page,video}) {
    const press=selector=>video.click(page.locator(selector));
    const calm=()=>press('[data-sea="0.24"]'),storm=()=>press('[data-sea="2.75"]');
    await video.segment('planet',async()=>{
      await video.hold(5200);
      await press('[data-sea="1.1"]');
      await video.hold(3100);
    });
    await video.segment('storm',async()=>{
      await storm();
      await video.hold(4200);
      await press('#high');
      await video.hold(4400);
    });
    await video.segment('ring',async()=>{
      await press('[data-world=cylinder]');
      await press('#below');
      await calm();
      await video.hold(3700);
      await storm();
      await video.hold(4600);
    });
    await video.segment('flat',async()=>{
      await press('[data-world=plane]');
      await calm();
      await video.hold(2500);
      await press('#surface');
      await storm();
      await video.hold(1600);
      await press('#boat');
      await video.hold(3300);
      await press('#boat');
      await video.hold(2800);
    });
  },
});
