/** Summarise the raw, per-frame evidence saved by inhabited-check.cjs --measure. */
const {results,errors} = require('../artifacts/094/networks/results.json');
const median = a => a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
const round = (n,d=1)=>Number(n.toFixed(d));
const rows=[];
const groups = Map.groupBy(results,r=>[r.seed,r.pairs,r.density].join('/'));
for (const runs of groups.values()) {
  const {seed,costs:c} = runs[0];
  const frames = runs.flatMap(r=>r.frames);
  const metric = name => runs.map(r=>r.summary[name]);
  const peak = name => Math.max(...frames.map(f=>f[name]));
  if(c.trees && runs[0].density===1){
    const {cold,warm}=runs[0].info;
    const {frames:pan}=require('../artifacts/094/networks/'+seed+'-trip.json');
    const sorted=pan.slice().sort((a,b)=>a-b);
    console.log(seed,'navigation to scene flag ms',round(cold.at),round(warm.at),
      'pan p95 / worst / handoff ms',round(sorted[Math.ceil(pan.length*0.95)-1]),round(sorted.at(-1)),round(pan[179]),
      'over 16.67 ms',pan.filter(x=>x>1000/60).length);
    console.log(seed,'cold / warm generation ms',round(cold.costs.readyMs),round(warm.costs.readyMs),
      'route ms',round(cold.costs.routeMs),'links',c.links,'connected',c.linkedTowns,'largest',c.largest,
      'checksums',cold.hash,warm.hash);
  }
  rows.push({seed,towns:c.pairs*2,trees:c.trees,layout:round(c.totalMs),search:round(c.searchMs),
    gpu:round(median(metric('gpuMedianMs')),3),cpu:round(median(metric('cpuMedianMs'))),
    p95:round(median(metric('wallP95Ms'))),hi95:round(Math.max(...metric('wallP95Ms'))),
    worst:round(peak('ms')),over:frames.filter(f=>f.ms>1000/60).length,draws:peak('draws'),
    triangles:peak('triangles'),MiB:round(c.instanceBytes/1048576,2)});
}
console.table(rows);
console.log(results.length,'passes,',results.filter(r=>r.timer?.passed).length,'timer checks passed,',
  results.filter(r=>r.summary.verdict==='noisy').length,'noisy, errors:',errors);
if(results.length!==45||groups.size!==15||errors.length||results.some(r=>r.frames.length!==360||!r.timer?.passed))process.exitCode=1;
