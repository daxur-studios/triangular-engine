import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browser, start } from './preview.mjs';
import { durations } from './flight.mjs';

const chrome = await chromium.launch(browser);
async function run(legacy) {
  const page = await chrome.newPage({ viewport:{width:1280,height:720} });
  await page.addInitScript(flag=>{window.legacy=flag;},legacy);
  console.log(legacy?'Per tile':'Pooled');
  const errors = await start(page,'earth-scene','earth-worker');
  console.log('Adapter',await page.evaluate(async ()=>(await navigator.gpu.requestAdapter()).info.vendor));
  if (process.argv.includes('--preview')) {
    const {instant,blended,unexpected,overlapping}=await page.evaluate(()=>window.transitions());
    console.log({instant,blended,unexpected,overlapping});
    assert.ok(instant>10000 && Math.max(...blended)<instant/4);
    assert.ok(unexpected+overlapping<100,'Unexpected intermediate colours');
    for (let i=0; i<durations.length; i++) {
      await page.evaluate(i=>window.setShot(i),i);
      for (let n=0;n<4;n++) {
        await page.evaluate(t=>window.show(t),i>=6 ? [0,1800,550,1175][n] : n ? durations[i]*0.31 : 0);
        await page.screenshot({path:'artifacts/volume/frame-'+i+'-'+n+'.jpg'});
      }
    }
  } else {
    const {cold,delayedFrames,swaps,samples,stats} = await page.evaluate(()=>window.measure());
    console.log({cold,delayedFrames,swaps,stats});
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
  await page.close();
}
try {
  if (process.argv.includes('--compare')) await run(true);
  await run(false);
  if (process.argv.includes('--reverse')) await run(true);
} finally {
  await chrome.close();
}
