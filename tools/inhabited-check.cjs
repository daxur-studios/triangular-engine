/** Headless verification of the same trip across forests and settlements. Run --measure in isolation. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const dir = 'artifacts/094/networks/';
const measure = process.argv.includes('--measure');
fs.mkdirSync(dir,{recursive:true});
function gpu() {
  try {return execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu,power.draw,clocks.sm,temperature.gpu','--format=csv'],
    {encoding:'utf8',windowsHide:true}).trim();} catch {return 'unavailable';}
}
async function check() {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-webgpu-developer-features','--enable-unsafe-webgpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
  const results=[], errors=[], hardware=[];
  try {
    for (const seed of [3,17,42]) {
      const page = await browser.newPage({viewport:measure?{width:1920,height:1080}:{width:1280,height:720}});
      page.on('pageerror',e=>{console.log(e.message);errors.push(e.message);});
      page.on('console',m=>{if(m.type()==='error'|| /validation error|uncaptured|invalid shader/i.test(m.text())) console.log(m.text().slice(0,250));});
      page.setDefaultTimeout(90000);
      await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed='+seed+'&detail=world');
      const load=async()=>{
        await page.waitForFunction(()=>{
          const c=document.querySelector('app-planet-showcase') && window.ng?.getComponent(document.querySelector('app-planet-showcase'));
          if(c && !window.monitor){
            window.monitor=c.engine.error$.subscribe(e=>{if(e.phase!=='gpuTiming')console.error(e.phase,String(e.error));});
          }
          return c?.valleyReady() && c.population()?.costs.readyMs;
        },undefined,{timeout:55000}).catch(async error=>{
          console.log(await page.evaluate(()=>{
            const c=ng.getComponent(document.querySelector('app-planet-showcase'));
            return [c.ready(),c.valleyReady(),c.population()?.costs,c.land()?.terrain()?.stats];
          }));
          throw error;
        });
        return page.evaluate(()=>{
          const c=ng.getComponent(document.querySelector('app-planet-showcase')),m=c.population();
          const at=performance.now();
          const {sites,roads,trees}=m.layout;
          let hash=0;
          function bytes(v){for(const x of v)hash=Math.imul(hash^x,16777619);}
          bytes(new Uint8Array(c.drainage.baked.texels.buffer));
          bytes(c.drainage.rivers);
          bytes(new TextEncoder().encode(JSON.stringify([sites.map(s=>[s.features,s.fields,s.roads,s.origin,s.east,s.south]),roads,trees])));
          return {at,hash,costs:m.costs,roads:roads.map(r=>[r.a,r.b,r.line.length])};
        });
      };
      const cold=await load();
      console.log(seed,'cold',cold.costs,cold.roads);
      if(cold.costs.cached||!cold.costs.savedBytes||!cold.costs.links)throw Error('Unexpected cold load');
      await page.reload();
      const warm=await load();
      console.log(seed,'warm',warm.costs,cold.at,warm.at);
      if(!warm.costs.cached||warm.hash!==cold.hash)throw Error('Restored geometry differs '+cold.hash+' '+warm.hash);
      const info = await page.evaluate(()=>{
        const c=window.demo=ng.getComponent(document.querySelector('app-planet-showcase'));
        window.faults=[];
        c.engine.error$.subscribe(e=>{if(e.phase!=='gpuTiming')window.faults.push(e.phase+' '+String(e.error));});
        const map=c.population();
        return {env:c.adapter.environment(),browser:navigator.userAgent,ratio:devicePixelRatio,costs:map.costs,
          sites:map.sites.map(r=>({light:r.origin.dot({x:-0.6,y:-0.48,z:0.64})/600000,origin:r.origin.toArray(),
            width:r.features[0].width,fields:r.fields.length,halls:r.features.filter(f=>f.kind==='hall').length}))};
      });
      Object.assign(info,{cold,warm});
      console.log(seed,info.sites.slice(0,2));
      if (!info.sites.length) throw Error('Missing crossings');
      if (measure && (info.env['gpu.backend']!=='webgpu'||!info.env['gpu.vendor']||info.env.canvas!=='1920x1080'||info.ratio!==1||/swiftshader|llvmpipe/i.test(JSON.stringify(info.env)))) throw Error('Unexpected hardware');
      await page.evaluate(()=>demo.seek(0.32));
      await page.waitForFunction(()=>demo.land()?.terrain()?.stats.drawn && demo.population().instances);
      await require('./inhabited-ready.cjs')(page);
      {
        fs.writeFileSync(dir+seed+'.json',JSON.stringify(info));
        for (const t of [0.32,0,0.57,0.72,1,0.85]) {
          await page.evaluate(t=>demo.seek(t),t);
          await page.waitForTimeout(t===0.32?2600:620);
          await page.screenshot({path:dir+seed+'-'+t+'.jpg',quality:93});
        }
        if(info.costs.links){
          await page.evaluate(()=>{demo.travel();window.trip=demo.trip;demo.trip=undefined;});
          for(const t of [0,0.5,1]){
            await page.evaluate(t=>{demo.trip=window.trip;demo.routePose(t);demo.trip=undefined;},t);
            await page.waitForTimeout(530);
            await page.screenshot({path:dir+seed+'-road-'+t+'.jpg',quality:93});
          }
        }
        const other = info.sites.findIndex((s,i)=>i>0&&s.light>0.56);
        if (other>0) {
          await page.evaluate(i=>{demo.moveSite(i-demo.focus());demo.seek(0.32);},other);
          await page.waitForTimeout(500);
          await page.screenshot({path:dir+seed+'-other.jpg',quality:93});
        }
      }
      if (measure) {
        // A separate regional pan includes the change of close-up plot midway.
        // Keep this out of the existing 45 zoom timing windows.
        const trip=await page.evaluate(async()=>{
          const c=demo, frames=[];
          const next=()=>new Promise(resolve=>{
            const sub=c.engine.renderComplete$.subscribe(()=>{sub.unsubscribe();resolve(performance.now());});
          });
          c.travel();
          const route=c.trip;
          c.trip=undefined;
          for(let i=0;i<80;i++)await next();
          let last=performance.now();
          for(let k=1;k<=360;k++){
            c.trip=route;
            c.routePose(k/360);
            c.trip=undefined;
            const now=await next();
            frames.push(now-last);
            last=now;
          }
          return {from:route.from,to:route.to,frames};
        });
        const ordered=trip.frames.slice().sort((a,b)=>a-b);
        console.log('pan',seed,trip.from,trip.to,ordered[341],ordered[359],trip.frames[179]);
        fs.writeFileSync(dir+seed+'-trip.json',JSON.stringify(trip));
        for (const [pairs,density] of [[1,0],[12,0],[48,0],[48,0.25],[48,1]]) {
          hardware.push(gpu());
          const costs=await page.evaluate(([pairs,density])=>{
            demo.populate(pairs,density);
            demo.seek(0.32);
            return demo.population().costs;
          },[pairs,density]);
          if(costs.pairs!==Math.min(pairs,info.sites.length))throw Error('Unexpected settlement count');
          await require('./inhabited-ready.cjs')(page);
          for (let pass=0;pass<3;pass++) {
            const data=await page.evaluate(async()=>{
              const c=demo, sampler=c.engine.fpsController.frameSampler;
              const frames=[];
              const next=()=>new Promise(resolve=>{
                const sub=c.engine.renderComplete$.subscribe(()=>{sub.unsubscribe();resolve(performance.now());});
              });
              for(let k=0;k<80;k++){
                c.seek(k<60?0.5+0.5*Math.cos(2*Math.PI*k/60):1);
                await next();
              }
              let last=performance.now();
              sampler.start();
              try {
                for (let k=1;k<=360;k++) {
                  const t=0.5+0.5*Math.cos(2*Math.PI*k/360);
                  c.seek(t);
                  const now=await next(),land=c.land().terrain(),pop=c.population(),render=c.engine.renderer.info.render;
                  if(!land.object.visible||!land.stats.drawn||!pop.visible||c.activeRings()||c.clouds()||document.hidden)throw Error('Scene changed');
                  frames.push({t,ms:now-last,draws:render.drawCalls,triangles:render.triangles,instances:pop.instances});
                  last=now;
                }
              }finally{if(frames.length!==360)sampler.stop();}
              const {gpuPasses,...summary}=sampler.stop();
              return {summary,timer:gpuPasses?.selfTest,frames};
            });
            if(!data.timer?.passed||!data.summary.gpuSamples||data.summary.invalidReasons.length) errors.push('Unverified timing '+[seed,pairs,density,pass]);
            results.push({seed,pairs,density,pass,costs,info,...data});
            console.log(seed,pairs,density,pass,data.summary.gpuMedianMs,data.summary.verdict);
            fs.writeFileSync(dir+'results.json',JSON.stringify({results,hardware,errors}));
          }
        }
      }
      if(info.sites.some(s=>s.halls!==2)||info.costs.day===info.sites.length||!info.costs.trees)errors.push('Incomplete world '+seed);
      errors.push(...await page.evaluate(()=>window.faults));
      await page.close();
    }
  } finally {await browser.close();}
  if(measure)fs.writeFileSync(dir+'results.json',JSON.stringify({results,hardware,errors}));
  if(errors.length)throw Error(errors.slice(0,4).join('\n'));
}
check().catch(e=>{console.error(e);process.exitCode=1;});
