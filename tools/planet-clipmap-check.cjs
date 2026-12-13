/** Run against the live demo via ae queue run --exclusive. No screenshot readback during timing. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const seams=process.argv.includes('--seams');
const dir = 'artifacts/094/terrain'+(seams?'/seams':'');
fs.mkdirSync(dir, { recursive: true });

async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 240));
    });
    page.setDefaultTimeout(90000);
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase');
    await page
      .getByText(/Seed 3/)
      .first()
      .waitFor();
    await page.waitForTimeout(4500);
    console.log(
      await page.evaluate(() => {
        const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
        if (c.clouds()) c.toggleSky();
        window.flyTerrain=(path,a)=>{
          const camera=c.engine.camera;
          const pos=camera.position;
          const r=c.radius;
          if(path==='low'){
            c.place([12+0.48*Math.sin(a),7-0.48*Math.cos(a),.25,12,8]);
          }else{
            const t=.035*Math.sin(a);
            pos.set(1+t,path==='corner'?1-t:.24+.01*Math.cos(a),1).setLength(r);
          }
          pos.setLength(r);
          const ground=Math.max(0,c.land().terrain().source.heightAt(pos.x,pos.y,pos.z));
          const height=path==='low'?110+60*Math.sin(2*a):3500;
          pos.setLength(r+ground+height);
          camera.up.copy(pos).normalize();
          const forward=pos.clone();
          if(path==='low')forward.set(-.3*Math.sin(a),1,0);
          else forward.set(1,-.5,-1);
          camera.lookAt(forward.projectOnPlane(camera.up).setLength(height*2.2).add(pos).addScaledVector(camera.up,-height));
          c.forest?.updateDistance(pos);
          c.harbour?.updateDistance(pos);
        };
        const canvas = document.querySelector('canvas');
        return [
          canvas.width,
          canvas.height,
          c.engine.renderer.backend.constructor.name,
          c.land().terrain().settings.cellPixels,
        ];
      }),
    );
    for (const rings of [false, true]) {
      for (const view of seams?['low','edge','corner']:['Quay', 'Crater', 'Bay']) {
        await page.evaluate(
          ({ rings, view }) => {
            const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
            c.rings.set(rings);
            if(['low','edge','corner'].includes(view)) window.flyTerrain(view,0); else c.go(view);
          },
          { rings, view },
        );
        await page.waitForTimeout(650);
        const state = await page.evaluate(() => {
          const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
          const b = c.land().terrain();
          return { clip: c.activeRings(), drawn: b.stats.drawn, depth: b.stats.deepestLevel };
        });
        if (state.clip !== rings) throw Error('wrong mode ' + view);
        console.log(view, state);
        await page
          .locator('canvas')
          .first()
          .screenshot({ path: dir + '/' + view + '-' + (rings ? 'rings' : 'tree') + '.jpg', quality: 95 });
      }
    }
    for (const path of seams?['low','edge','corner']:['coast', 'climb']) {
      for (const rings of [false, true, true, false]) {
        const data = await page.evaluate(
          async ({ rings, path }) => {
            const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
            const body = c.land().terrain();
            const sampler = c.engine.fpsController.frameSampler;
            c.rings.set(rings);
            const frames = 480;
            const samples = [];
            for (let i = -90; i < frames; i++) {
              const a = (i * 2 * Math.PI) / frames;
              const pose =
                path === 'coast'
                  ? [12 + 6 * Math.sin(a), 8 - 6 * Math.cos(a), 2.7 + 1.1 * Math.sin(2 * a), 12, 8]
                  : [45 * Math.sin(a), -40 - 65 * Math.cos(a), 6 + 75 * (1 - Math.cos(a)), -15, 18];
              if(path==='coast'||path==='climb')c.place(pose);else window.flyTerrain(path,a);
              if (i === 0) sampler.start();
              await new Promise(requestAnimationFrame);
              if (i < 0) continue;
              if (c.activeRings() !== rings || (body.selector === c.clip) !== rings) throw Error('selector fallback');
              const s = body.selector.stats;
              if(rings && (s.capHit || s.leaves>4096))throw Error("clipmap cap");
              samples.push([body.selectionMs, s.drawn, s.leaves, s.deepestLevel, s.geometryMeasured]);
            }
            const { gpuPasses, ...summary } = sampler.stop();
            const percentiles = samples[0].map((_, k) => {
              const v = samples.map((row) => row[k]).sort((a, b) => a - b);
              return [v[240], v[456], v[479]];
            });
            return { path, rings, summary, percentiles, samples };
          },
          { rings, path },
        );
        fs.appendFileSync(dir + '/samples.jsonl', JSON.stringify(data) + '\n');
        delete data.samples;
        console.log(JSON.stringify(data));
      }
    }
    await page.evaluate(async () => {
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      c.rings.set(true);
      c.go('Quay');
      for (const amount of [0, 0.25, 1, 0]) {
        c.flatten(amount);
        for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        if (c.activeRings() !== (amount === 0)) throw Error('morph fallback');
      }
    });
    console.log('Morph fallback passed');
    if (errors.length) throw Error(errors[0]);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
