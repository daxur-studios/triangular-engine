import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

// Compare a saved earlier build with the current page from the same camera.
const pages={before:'OceanShoreStretched.html',after:'OceanShore.html'};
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

// Enlarge the surf between the stakes and the rocks.
const zoom=(page,scale)=>page.evaluate(scale=>{
  const {style}=document.querySelector('canvas');
  style.transformOrigin='62% 22%';
  style.transform=`scale(${scale})`;
},scale);

export default defineVideo({
  captureMode:'stepped', captureFps:24, viewport:{width:1280,height:720},
  pointer:{x:1270,y:710}, browser:{channel:'chromium',args:['--use-angle=d3d11']},
  audioProvider:kokoroNarration(),
  stepFrame:(page,ms)=>page.evaluate(dt=>window.crossingLab.frame(dt/1000),ms),
  segments:[
    {id:'before',narration:'This is the last version, zoomed in. As the wave passes, the foam gets pulled into straight lines.'},
    {id:'after',narration:'Here is the same wave with the fix. The foam still rides in and out with the water, but the pattern keeps its shape.'},
    {id:'above',narration:'From above, the foam slides up the beach and back.'},
    {id:'storm',narration:'This is the storm, where the old foam folded over itself.'},
    {id:'stylized',narration:'And the stylized look uses the same motion.'},
  ],
  ready:page=>open(page,'before','Before · zoomed in'),
  async run({page,video}) {
    await zoom(page,1.8);
    await video.segment('before',()=>video.hold(7000));
    await open(page,'after','Fixed · zoomed in');
    await zoom(page,1.8);
    await video.segment('after',()=>video.hold(8500));
    await zoom(page,1);
    await shot(page,'Fixed · from above','plane',1.1,0);
    await video.segment('above',()=>video.hold(6000));
    await shot(page,'Fixed · storm','plane',2.75,.53);
    await video.segment('storm',()=>video.hold(6000));
    await style(page);
    await shot(page,'Fixed · stylized','plane',1.1,.53);
    await video.segment('stylized',()=>video.hold(5000));
  },
});
