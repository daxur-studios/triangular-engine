import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browser, start } from './preview.mjs';
import { durations } from './flight.mjs';

const chrome = await chromium.launch(browser);
try {
  const page = await chrome.newPage({ viewport:{width:1280,height:720} });
  const errors = await start(page,'earth-scene','earth-worker');
  console.log('Adapter',await page.evaluate(async ()=>(await navigator.gpu.requestAdapter()).info.vendor));
  if (process.argv.includes('--preview')) {
    for (let i=0; i<durations.length; i++) {
      await page.evaluate(i=>window.setShot(i),i);
      for (let n=0;n<4;n++) {
        await page.evaluate(t=>window.show(t),n ? durations[i]*0.31 : 0);
        await page.screenshot({path:'artifacts/volume/frame-'+i+'-'+n+'.jpg'});
      }
    }
  } else {
    const {cold,delayedFrames,swaps,samples} = await page.evaluate(()=>window.measure());
    console.log({cold,delayedFrames,swaps});
    for (const [name,list] of Object.entries(samples)) {
      const sorted=[...list].sort((a,b)=>a-b);
      const p=q=>sorted[Math.ceil(q*list.length)-1].toFixed(2);
      console.log(name,list.length,'median / p95 / worst',p(0.5),p(0.95),p(1));
      if (['descent','tunnel','frames'].includes(name)) {
        console.log(name,'over 16.67 / 33.33 ms',list.filter(x=>x>16.67).length,list.filter(x=>x>33.33).length);
      }
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await chrome.close();
}
