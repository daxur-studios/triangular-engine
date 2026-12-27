import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Offline sensitivity check only. Keep the measured frame and solver
// schedules fixed. A deeper history would also delay player feedback.
const dir=process.argv[2];
if (!dir) throw Error('Pass the output directory from rover-run.mjs --compare');
for (const delay of [0,27]) {
  const {frames,arrivals,events,epoch}=JSON.parse(await readFile(join(dir,'worker-'+delay+'.json'),'utf8'));
  const builds=events.filter(e=>e.request>0).map(e=>[e.buildEnd-epoch-e.build,e.buildEnd-epoch]);
  const overlaps=(start,end)=>builds.some(([a,b])=>start<b && end>a);
  function replay(extraTicks) {
    let previous=-1, repeated=0, duringBuild=0, streak=0, longest=0;
    for (const f of frames) {
      // Retain the live one-tick prediction cap. Ignore initial settling
      // and the final clamp, where a held pose is intentional.
      const sample=Math.min(f.tick+1,Math.max(0,f.target-extraTicks));
      if (!extraTicks && f.tick) assert.ok(Math.abs(f.tick-1+f.alpha-sample)<1e-6);
      if (f.tick>30 && f.tick<arrivals.length-2 && sample===previous) {
        repeated++;
        if (overlaps(f.start,f.start+f.interval)) duringBuild++;
        streak+=f.interval;
        longest=Math.max(longest,streak);
      } else streak=0;
      previous=sample;
    }
    return {delay,extraTicks,repeated,duringBuild,longestMs:longest.toFixed(1)};
  }
  console.table([0,1,2].map(replay));
}
