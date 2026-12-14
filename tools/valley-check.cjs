/** Headless only. Use ae queue run --exclusive for --measure. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');

function gpuSnapshot() {
  try {
    return execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu,power.draw,clocks.sm,temperature.gpu','--format=csv'],
      {encoding:'utf8',windowsHide:true}).trim();
  } catch { return 'No hardware telemetry'; }
}
const dir = 'artifacts/094/valley/';
const measure = process.argv.includes('--measure');
fs.mkdirSync(dir,{ recursive:true });

async function check() {
  const hardware = measure ? { before:gpuSnapshot() } : {};
  const browser = await chromium.launch({channel:'chrome',args:['--enable-webgpu-developer-features','--enable-unsafe-webgpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
  const results = [];
  const errors = [];
  try {
    for (const bare of measure ? [true,false] : [false]) {
      const page = await browser.newPage({viewport:measure?{width:1920,height:1080}:{width:1280,height:720}});
      page.on('pageerror',e => { console.log(e.message.slice(0,300)); errors.push(e.message); });
      page.on('console',m => { if (m.type()==='error' || /validation error|uncaptured|invalid shader/i.test(m.text())) console.log(m.text().slice(0,450)); });
      page.setDefaultTimeout(90000);
      await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley'+(bare?'&bare':''));
      await page.waitForFunction(() => document.querySelector('app-planet-showcase') && window.ng?.getComponent(document.querySelector('app-planet-showcase'))?.ready());
      const info = await page.evaluate(() => {
        const c = window.demo = ng.getComponent(document.querySelector('app-planet-showcase'));
        window.faults = [];
        window.startup = [];
        window.measuring = false;
        c.engine.error$.subscribe(e=>{
          const list = e.phase==='gpuTiming' && !window.measuring ? window.startup : window.faults;
          list.push(e.phase+' '+String(e.error));
        });
        if (!c.valley()) throw Error('No site');
        return { env:c.adapter.environment(), costs:c.valley().costs, grade:c.valley().grade,
          browser:navigator.userAgent, ratio:devicePixelRatio, backend:c.engine.renderer.backend?.constructor.name };

      });
      console.log(info);
      await page.waitForFunction(() => window.demo.valleyReady());
      await page.evaluate(async () => {
        const c = window.demo;
        await new Promise(resolve => {
          let count = 0;
          const sub = c.engine.renderComplete$.subscribe(() => {
            if (c.land()?.terrain()?.stats.drawn && ++count >= 120) {
              sub.unsubscribe();
              resolve();
            }
          });
        });
      });
      await require('./valley-ready.cjs')(page);
      info.startupWarnings = await page.evaluate(()=>window.startup.slice());
      if (info.startupWarnings.length) console.warn('Before sampling',info.startupWarnings);
      if (!measure) {
        for (const [mode,t] of [['Auto',0.26],['Auto',0],['Paint',0.26],['Auto',0.6],['Auto',1],['Meshes',0.6],['Terrain',0.26],['Auto',2]]) {
          await page.evaluate(([m,t]) => {demo.detail.set(m);demo.seek(t);}, [mode,t]);
          await page.waitForTimeout(420);
          await page.screenshot({path:dir+mode+t+'.jpg',quality:92});
          const view = await page.evaluate(() => ({
            instances:demo.valley().instances, drawn:demo.land().terrain().stats.drawn,
            weights:demo.valley().bands.map(b=>b.opacity.value),distance:demo.distance()
          }));
          console.log(mode,t,view);
          if (!view.drawn || (mode==='Auto' && t>=1 && view.instances) ||
              (mode==='Auto' && t===0 && !view.instances) || (mode==='Paint' && view.instances)) throw Error('Incorrect view');
        }
      }
      if (measure) {
        if (info.env['gpu.backend']!=='webgpu' || !info.env['gpu.vendor'] || info.env.canvas!=='1920x1080' || info.ratio!==1) throw Error('Unexpected resolution');
        if (/swiftshader|llvmpipe/i.test(JSON.stringify(info.env))) throw Error('Software adapter');
        const modes = bare ? ['Terrain'] : ['Paint','Meshes','Auto'];
        for (let pass = 0; pass < 3; pass++) {
          hardware[(bare?'bare':'detail')+pass] = gpuSnapshot();
          for (let i=0; i<modes.length; i++) {
            const mode = modes[(i+pass)%modes.length];
            const data = await page.evaluate(async mode => {
              const c = window.demo;
              const sampler = c.engine.fpsController.frameSampler;
              const frames = [];
              c.detail.set(mode);
              const next = () => new Promise(resolve => {
                const sub = c.engine.renderComplete$.subscribe(() => {
                  sub.unsubscribe();
                  resolve(performance.now());
                });
              });
              // Run a short complete trip to warm the render pipelines, then settle.
              for (let k=0; k<80; k++) {
                c.seek(k < 60 ? 0.5+0.5*Math.cos(2*Math.PI*k/60) : 1);
                await next();
              }
              let last = performance.now();
              window.measuring = true;
              sampler.start();
              try {
                for (let k=1; k<=360; k++) {
                  const t = 0.5+0.5*Math.cos(2*Math.PI*k/360);
                  c.seek(t);
                  const now = await next();
                  const land = c.land().terrain();
                  if (!land.object.visible || !land.stats.drawn || c.activeRings() || c.clouds() || document.hidden) throw Error('Scene changed');
                  const render = c.engine.renderer.info.render;
                  frames.push({ t, distance:c.distance(), ms:now-last, draws:render.drawCalls,
                    triangles:render.triangles, instances:c.valley().instances, leaves:land.stats.drawn });
                  last = now;
                }
              } finally {
                if (frames.length !== 360) sampler.stop();
              }
              const { gpuPasses, ...summary } = sampler.stop();
              window.measuring = false;
              const range = key => {
                const values = frames.map(f=>f[key]);
                return [Math.min(...values),Math.max(...values)];
              };
              return { summary, timer:gpuPasses?.selfTest, worstMs:range('ms')[1],
                draws:range('draws'), instances:range('instances'), frames };
            },mode);
            if (!data.timer?.passed || !data.summary.gpuSamples || data.summary.invalidReasons.length) {
              errors.push('Timing not verified: '+pass+' '+mode);
            }
            results.push({ pass,mode,info,...data });
            console.log(pass, mode, data.summary, data.timer, data.worstMs, data.draws, data.instances);
            fs.writeFileSync(dir+'results.json',JSON.stringify({ results,errors }));
          }
        }
      }
      if (!measure && process.argv.includes('--thresholds')) {
        const focal = 720/(2*Math.tan(22*Math.PI/180));
        for (const size of [0.22,2,5,8,11,21]) for (const pixels of [13,8,3.8]) {
          const distance = size*focal/pixels;
          if (distance < 36 || distance > 7200) continue;
          await page.evaluate(t=>demo.seek(t), Math.log(distance/36)/Math.log(200));
          await page.waitForTimeout(240);
          await page.screenshot({path:dir+'handoff-'+size+'m-'+pixels+'px.jpg',quality:94});
        }
      }
      errors.push(...await page.evaluate(()=>window.faults));
      await page.close();
    }
  } finally { await browser.close(); }
  if (measure) {
    hardware.after = gpuSnapshot();
    fs.writeFileSync(dir+'results.json',JSON.stringify({results,errors,hardware}));
    console.log(hardware);
  }
  if (errors.length) throw Error(errors.slice(0,3).join('\n'));
}
check().catch(e=>{console.error(e);process.exitCode=1;});
