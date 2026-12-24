import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  captureMode:'stepped', captureFps:20, viewport:{width:1280,height:720},
  pointer:{x:180,y:640}, browser:{channel:'chromium',args:['--use-angle=d3d11']},
  audioProvider:kokoroNarration(),
  stepFrame:(page,ms)=>page.evaluate(dt=>window.crossingLab.frame(dt/1000),ms),
  segments:[
    {id:'orbit', narration:'This is a water planet the size of Earth. Watch the horizon flatten as we descend. The same surface continues all the way down to these markers.'},
    {id:'line', narration:'At sea level, a small viewing sphere lets us see both sides. Follow the anchor below the surface.'},
    {id:'ring', narration:'Inside a rotating cylinder, the ocean wraps all the way overhead. The pale bands show the curve of the far wall.'},
    {id:'flat', narration:'On the infinite plane, the horizon stays straight. The ripples are visual for now. Physical waves come next.'},
  ],
  async ready(page) {
    await page.goto(pathToFileURL('artifacts/ocean-crossing/Ocean.html').href+'?stepped');
    await page.waitForFunction(()=>!!window.crossingLab);
  },
  async run({page,video}) {
    const press = selector=>video.click(page.locator(selector));
    await video.segment('orbit',async()=>{
      await video.hold(750);
      await press('#play');
      await video.advanceUntil(()=>page.evaluate(()=>Number(document.querySelector('#path').value)>=6930),{maxFrames:320});
    });
    await video.segment('line',async()=>{
      await press('#surface');
      await video.hold(2800);
      await press('#play');
      await video.hold(4500);
    });
    await video.segment('ring',async()=>{
      await press('#high');
      await press('[data-world=cylinder]');
      await video.hold(1700);
      await press('#play');
      await video.advanceUntil(()=>page.evaluate(()=>Number(document.querySelector('#path').value)>=6050),{maxFrames:270});
    });
    await video.segment('flat',async()=>{
      await press('[data-world=plane]');
      await video.hold(2600);
      await press('#surface');
      await video.hold(3300);
    });
  },
});
