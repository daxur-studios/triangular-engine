// Record both sides with tools/world-atlas-motion.cjs <before|after> film.
// Replay the last actual Chrome frame at each source time. Never interpolate geography.
import { defineVideo } from '@daxur-studios/stop-motion-ui';

import { resolve } from 'node:path';
import { kokoroNarration } from '../kokoro-narration.mjs';

const clips = [
  { id:'open', take:'fold', start:-300, length:4300, rate:1,
    caption:'Globe to Equal Earth',
    narration:'Same world, same crossing. The original is on the left. Watch the first movement of the coastline.' },
  { id:'slow', take:'fold', start:0, length:1700, rate:0.25,
    caption:'Opening  /  quarter speed',
    narration:'Here are those first moments at quarter speed. Follow the edge of the globe against the dark background.' },
  { id:'close', take:'close', start:-200, length:3300, rate:1,
    caption:'5× zoom  /  across 180°',
    narration:'At five times zoom, turning the map used to plunge the land into darkness. Now the light follows the sheet.' },
  { id:'detail', take:'close', start:650, length:1400, rate:0.25,
    caption:'Crossing the seam  /  quarter speed',
    narration:'Watch the grid at quarter speed. The camera, land and water now use one projection for each frame.' },
  { id:'wide', take:'wide', start:-200, length:3350, rate:1,
    caption:'Whole map  /  pan and stop',
    narration:'Watch the poles as the map stops. The plain strips still lack terrain detail.' },
  { id:'back', take:'fold', start:3600, length:4100, rate:1,
    caption:'Back to the globe',
    narration:'And back to the globe. These are screen recordings. Capture can still repeat frames.' },
];

export default defineVideo({
  baseURL:'http://triangular-demo.localhost:4200',
  viewport:{width:1440,height:810}, captureFps:30,
  pointer:{x:1435,y:806}, audioProvider:kokoroNarration(),
  segments:clips.map(({id,narration})=>({id,narration})),
  async ready(page) {
    const root=resolve('artifacts/094/atlas');
    await page.route('**/atlas-replay/**',route=>{
      const file=new URL(route.request().url()).pathname.slice('/atlas-replay/'.length);
      if (!file) return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
      if (!/^(before|after)\/(fold|wide|close)\/(times\.json|\d+\.jpg)$/.test(file)) return route.abort();
      return route.fulfill({path:resolve(root,file)});
    });
    await page.goto('/atlas-replay/');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      *{box-sizing:border-box} body{background:#0b121d;color:#f3f6fa;font:26px "Segoe UI",sans-serif;margin:0}
      header,footer{display:flex;justify-content:space-between;align-items:center;margin:42px 48px}
      h1{margin:0;font-size:38px;font-weight:600} strong{color:#70e3c5;font-size:30px}
      main{display:flex;gap:4px;background:#273449} section{background:#121f2d;width:718px}
      b{display:block;letter-spacing:3px;padding:16px 32px;font-size:22px}
      section+section b{color:#70e3c5}canvas{width:718px;display:block}
      footer{color:#aabacd;font-size:22px;margin-top:30px}progress{accent-color:#70e3c5;width:450px;height:10px}
      </style><header><h1></h1><strong></strong></header>
      <main><section><b>BEFORE</b><canvas width="718" height="404"></canvas></section>
      <section><b>AFTER</b><canvas width="718" height="404"></canvas></section></main>
      <footer>Cell Planet Atlas &nbsp; / &nbsp; Seed 17 <progress value="0"></progress> Recorded frames</footer>`);
    await page.evaluate(()=>{
      window.prepare=async clip=>{
        const canvases=[...document.querySelectorAll('canvas')];
        const sides=await Promise.all(['before','after'].map(async(side,n)=>{
          const dir='/atlas-replay/'+side+'/'+clip.take+'/';
          const times=await (await fetch(dir+'times.json')).json();
          const frames=new Map();
          const indices=Array.from({length:Math.ceil(clip.length*30/1000/clip.rate)},(_,i)=>
            Math.max(0,times.findLastIndex(ms=>ms<=clip.start+i*clip.rate*1000/30)));
          for(const index of new Set(indices)){
            const img=fetch(dir+index+'.jpg').then(r=>r.blob()).then(blob=>createImageBitmap(blob,{resizeWidth:718,resizeHeight:404,resizeQuality:'high'}));

            frames.set(index,img);
          }
          await Promise.all([...frames].map(async ([i,img])=>frames.set(i,await img)));
          return { draw: i=>canvases[n].getContext('2d').drawImage(frames.get(indices[Math.min(i,indices.length-1)]),0,0),
            close: ()=>{ for(const img of frames.values()) img.close(); } };
        }));
        document.querySelector('h1').textContent=clip.caption;
        document.querySelector('strong').textContent=clip.rate+'×';
        const paint=t=>{
          for(const side of sides) side.draw(Math.floor(t*30/1000));
          document.querySelector('progress').value=Math.min(1,t*clip.rate/clip.length);
        };
        paint(0);
        window.play=()=>new Promise(done=>{
          const start=performance.now();
          const tick=()=>{
            const t=performance.now()-start;
            paint(t);
            if(t*clip.rate<clip.length) requestAnimationFrame(tick);
            else {for(const side of sides) side.close();window.play=null;done();}
          };
          tick();
        });
      };
    });
    await page.evaluate(clip=>window.prepare(clip),clips[0]);
  },
  async run({page,video}) {
    for(const clip of clips) {
      if(clip!==clips[0]) await page.evaluate(c=>window.prepare(c),clip);
      await video.segment(clip.id,async()=>{
        await video.hold(450);
        await page.evaluate(()=>window.play());
        await video.hold(700);
      });
    }
  },
});
