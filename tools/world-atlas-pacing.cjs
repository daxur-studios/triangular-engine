// Paired headless diagnostic of the full-map view. Keep the same camera and world.
const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const dir='artifacts/094/atlas/';
  fs.mkdirSync(dir,{recursive:true});
  const browser = await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world');
    await page.waitForFunction(()=>{
      const el=document.querySelector('app-planet-showcase');
      return el && window.ng?.getComponent(el)?.startup.combined;
    },undefined,{timeout:60000});
    const info=await page.evaluate(()=>{
      const c=window.c=ng.getComponent(document.querySelector('app-planet-showcase'));
      c.openAtlas();
      c.setTiles('Hex');
      window.lon=c.centre().lonDeg;
      c.scrubMap(1);
      return c.flightAdapter.environment();
    });
    console.log(info);
    const live=process.argv[2]==='live';
    const rays=live ? 'live' : Number(process.argv[2] || 1024);
    // For the controlled comparison keep the two settings independent of the demo's automatic choice.
    if(!live) await page.evaluate(()=>{ c.panQuality=()=>{}; });
    const samples=[];
    for (const metric of live ? [null,null] : [true,false,false,true]) {
      for (const motion of ['still','pan','bend']) {
        const run=await page.evaluate(async ({metric,motion,rays})=>{
          const {engine}=c, land=c.land().terrain(), sea=c.sea().terrain();
          const sampler=engine.fpsController.frameSampler;
          c.pan(lon);
          c.scrubMap(1);
          if (metric!==null) {
            for(const layer of [land,sea]) layer.surface.setPoleFanRays(rays);
            land.setMorphMetric(metric);
            sea.setMorphMetric(metric);
          }
          for (let i=0;i<60;i++) await new Promise(requestAnimationFrame);
          const rows=[];
          let last;
          sampler.start();
          await new Promise(resolve=>{
            const sub=engine.renderComplete$.subscribe(({renderedAt})=>{
              if (last) rows.push([renderedAt-last,land.selectionMs+sea.selectionMs,land.stats.drawn,sea.stats.drawn]);
              last=renderedAt;
              if (rows.length===180) {sub.unsubscribe();resolve();return;}
              const t=(1-Math.cos(2*Math.PI*(rows.length+1)/180))/2;
              if (motion==='pan') c.pan(lon+120*t);
              if (motion==='bend') c.scrubMap(1-t);
            });
          });
          const s=sampler.stop();
          const q=(i,f)=>rows.map(r=>r[i]).sort((a,b)=>a-b)[Math.ceil(rows.length*f)-1];
          return {metric,motion,median:q(0,.5),p95:q(0,.95),selection:q(1,.5),over:rows.filter(r=>r[0]>1000/60).length,
            missing:rows.filter(r=>!r[2]||!r[3]).length,gpu:s.gpuMedianMs,selfTest:s.gpuPasses?.selfTest?.passed,rows};
        },{metric,motion,rays});
        const {rows,...summary}=run;
        console.log(JSON.stringify(summary));
        samples.push(run);
        if(motion==='pan') await page.screenshot({path:dir+'pan-'+rays+'-'+metric+'.jpg',quality:94});
      }
    }
    fs.writeFileSync(dir+'pacing-'+rays+'.json',JSON.stringify({info,rays,samples}));
    if(samples.some(s=>s.missing)) throw Error('Empty map');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
