import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browser,start } from './preview.mjs';

const physics=process.env.ROVER_PKG ?? process.argv[2];
if (!physics) throw Error('Pass the physics pkg directory');
const output='artifacts/volume/rover-'+Date.now();
await mkdir(output,{recursive:true});
console.log(output);
function load() {
  const times=cpus().map(c=>c.times);
  return [times.reduce((s,t)=>s+t.idle,0),times.flatMap(Object.values).reduce((s,t)=>s+t,0)];
}
const chrome=await chromium.launch(browser);
try {
  const page=await chrome.newPage({viewport:{width:1280,height:720}});
  const errors=await start(page,'rover-scene','rover-worker',physics);
  const vendor=await page.evaluate(async ()=>(await navigator.gpu.requestAdapter()).info.vendor);
  console.log(vendor);
  let first;
  for (const delay of process.argv.includes('--preview')?[27]:[0,27]) {
    const [idle,total]=load();
    let result;
    if (process.argv.includes('--preview')) {
      await page.evaluate(()=>window.begin());
      let last=0;
      for (const tick of [0,130,210,310,400,505,595,700,820,900,1040,1190,1200]) {
        await page.evaluate(t=>window.show(t),(tick-last)*1000/60);
        last=tick;
        await page.screenshot({path:output+'/'+tick+'.jpg',quality:85});
      }
      result=await page.evaluate(()=>window.finish());
    } else result=await page.evaluate(d=>window.measure(d),delay);
    const [endIdle,endTotal]=load();
    const cpuPercent=Math.round(100*(1-(endIdle-idle)/(endTotal-total)));
    await writeFile(output+'/'+delay+'.json',JSON.stringify({vendor,cpuPercent,...result}));
    const {path,physics,frames,events,...summary}=result;
    const swaps=events.filter(e=>e.swap>0);
    const far=Math.max(...path.map(p=>p[0])), end=path.at(-1)[0];
    console.log({delay,far,end,...summary});
    console.table(events);
    if (frames) {
      console.log({cpuPercent,frames:frames.length,missed:frames.filter(r=>r.interval>1000/60).length,
        over33:frames.filter(r=>r.interval>1000/30).length});
      function stats(k,values) {
        const sorted=values.sort((a,b)=>a-b);
        console.log(k,'p50/p95/max',...[0.5,0.95,1].map(q=>sorted[Math.ceil(q*values.length)-1]?.toFixed(2)));
      }
      stats('physics tick',physics);
      for (const key of ['sim','render','cpu','interval']) stats(key,frames.map(f=>f[key]));
      for (const key of ['worker','arrival','build','activate']) stats(key,swaps.map(e=>e[key]));
      assert.equal(result.stats.fallbacks,0);
    }
    assert.ok(far>28 && end< -30 && result.under>250 && result.crossings===14);
    assert.deepEqual(swaps.map(e=>e.index),[-1,0,1,0,-1,-2]);
    assert.ok(events.some(e=>e.index===2 && e.discard>e.prepared && e.swap===undefined));
    assert.equal(result.blocked,0);
    assert.ok(swaps.every(e=>e.prepared>=e.request+delay && e.swap>=e.prepared));
    assert.ok(result.maxDelta<0.1 && result.minMargin>5);
    if (first) {
      assert.equal(first.hash,result.hash);
      assert.ok(first.path.every((p,i)=>p.every((v,j)=>v===path[i][j])));
      console.log('Identical trajectory and final state');
    }
    first=result;
  }
  assert.deepEqual(errors,[]);
} finally { await chrome.close(); }
