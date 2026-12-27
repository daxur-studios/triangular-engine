import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browser, start } from './preview.mjs';
import { durations } from './flight.mjs';

await mkdir('artifacts/volume',{recursive:true});
const chrome = await chromium.launch(browser);
function load() {
  const times=cpus().map(c=>c.times);
  return [times.reduce((s,t)=>s+t.idle,0),times.flatMap(Object.values).reduce((s,t)=>s+t,0)];
}
async function run(legacy,reference=false) {
  const page = await chrome.newPage({ viewport:{width:1280,height:720} });
  await page.addInitScript(flags=>Object.assign(window,flags),{legacy,reference,
    repeatTunnel:process.argv.includes('--repeat-tunnel'),verifyPool:process.argv.includes('--preview')});
  const mode=legacy?'per-tile':reference?'pooled':'packed';
  console.log(mode);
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
    const [idle,total]=load();
    const {cold,delayedFrames,swaps,samples,stats,flights} = await page.evaluate(()=>window.measure());
    const [endIdle,endTotal]=load();
    const cpuPercent=Math.round(100*(1-(endIdle-idle)/(endTotal-total)));
    const path='artifacts/volume/'+mode+'-'+Date.now()+'.json';
    console.log({cold,delayedFrames,swaps,stats,cpuPercent,path});
    await writeFile(path,JSON.stringify({cold,delayedFrames,swaps,samples,stats,cpuPercent,flights}));
    assert.equal(stats?.fallbacks??0,0);
    assert.equal(swaps,95);
    for (const [name,rows] of Object.entries(flights)) {
      const timed=rows.filter(row=>row.interval!==undefined);
      const slow=timed.filter(row=>row.interval>1000/60);
      console.log(name,'MB',Math.round(timed.reduce((sum,r)=>sum+(r.upload??0),0)/1e6),
        'slow with upload / wrap / CPU > 8ms',slow.filter(r=>r.upload).length,
        slow.filter(r=>r.wrap).length,slow.filter(r=>r.cpu>8).length);
      for (const key of ['cpu','draw','submit']) samples[name+'_'+key]=timed.map(row=>row[key]);
    }
    for (const [name,list] of Object.entries(samples)) {
      const sorted=[...list].sort((a,b)=>a-b);
      const p=q=>sorted[Math.ceil(q*list.length)-1].toFixed(2);
      console.log(name,list.length,'median / p95 / worst',p(0.5),p(0.95),p(1));
      if (name in flights || name==='frames') {
        console.log(name,'over 16.67 / 33.33 ms',list.filter(x=>x>16.67).length,list.filter(x=>x>33.33).length);
      }
    }
  }
  assert.deepEqual(errors,[]);
  await page.close();
}
try {
  const worker=process.argv.includes('--worker');
  if (process.argv.includes('--compare')) await run(!worker,worker);
  await run(false,!worker && (process.argv.includes('--compare') || process.argv.includes('--reverse')));
  if (process.argv.includes('--reverse')) await run(!worker,worker);
} finally {
  await chrome.close();
}
