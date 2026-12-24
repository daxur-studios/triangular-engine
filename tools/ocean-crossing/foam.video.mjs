import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

// Compare a saved earlier build with the current page from the same camera.
const pages={before:'OceanShoreBefore.html',after:'OceanShore.html'};
async function open(page,which,label) {
  await page.goto(pathToFileURL('artifacts/ocean-crossing/'+pages[which]).href+'?stepped');
  await page.waitForFunction(()=>!!window.crossingLab,undefined,{timeout:20000});
  await page.addStyleTag({content:`header,footer,nav{display:none!important}
    #shot{position:fixed;left:32px;top:28px;padding:10px 18px;border-radius:10px;background:#041928db;font:600 24px system-ui}`});
  await page.evaluate(()=>{
    const tag=document.createElement('div');
    tag.id='shot';
    document.body.append(tag);
  });
  await shot(page,label,'plane',1.1,.53);
}
const shot=(page,label,world,swell,height)=>page.evaluate(([label,world,swell,height])=>{
  const lab=window.crossingLab;
  document.querySelector('#shot').textContent=label;
  lab.world(world);
  lab.weather(swell);
  lab.seek(height);
},[label,world,swell,height]);
const style=page=>page.evaluate(()=>document.querySelector('#look').click());

export default defineVideo({
  captureMode:'stepped', captureFps:24, viewport:{width:1280,height:720},
  pointer:{x:1270,y:710}, browser:{channel:'chromium',args:['--use-angle=d3d11']},
  audioProvider:kokoroNarration(),
  stepFrame:(page,ms)=>page.evaluate(dt=>window.crossingLab.frame(dt/1000),ms),
  segments:[
    {id:'before',narration:'This is the foam from before. It switches on and off with each wave, and the pattern looks like a net.'},
    {id:'after',narration:'Here is the new foam, from the same camera. Breaking waves leave it behind. The wash carries it, and it thins into threads. The sand stays wet, then dries.'},
    {id:'above',narration:'From above, you can see the backwash stretch the foam into streaks.'},
    {id:'storm',narration:'This is the storm.'},
    {id:'stylized',narration:'And this is the stylized look. It is the same water and the same foam, with flat colours and bolder shapes.'},
    {id:'worlds',narration:'Both looks also work on the planet, and inside the spinning cylinder.'},
  ],
  ready:page=>open(page,'before','Before'),
  async run({page,video}) {
    await video.segment('before',()=>video.hold(6500));
    await open(page,'after','After · realistic');
    await video.segment('after',()=>video.hold(11000));
    await shot(page,'Realistic · from above','plane',1.1,0);
    await video.segment('above',()=>video.hold(6000));
    await shot(page,'Realistic · storm','plane',2.75,.8);
    await video.segment('storm',()=>video.hold(5500));
    await style(page);
    await shot(page,'Stylized','plane',1.1,.53);
    await video.segment('stylized',()=>video.hold(8000));
    await shot(page,'Stylized · planet','planet',1.1,.53);
    await video.segment('worlds',async()=>{
      await video.hold(3200);
      await style(page);
      await shot(page,'Realistic · inside the cylinder','cylinder',1.1,1);
      await video.hold(3800);
    });
  },
});
