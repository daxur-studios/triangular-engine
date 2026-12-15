const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const dir = 'artifacts/094/atlas/';
  fs.mkdirSync(dir,{recursive:true});
  const browser = await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if (/validation error|uncaptured|invalid shader|uncaught|WGSL/i.test(m.text())) errors.push(m.text().slice(0,300));});
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world');
    await page.waitForFunction(()=>{
      const el=document.querySelector('app-planet-showcase');
      return el && window.ng?.getComponent(el)?.startup.combined;
    },undefined,{timeout:60000});
    await page.evaluate(()=>{
      window.demo=ng.getComponent(document.querySelector('app-planet-showcase'));
      window.sites=demo.population().sites;
    });
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    async function shot(name,morph=0) {
      await page.waitForFunction(()=>!demo.animation);
      await page.waitForFunction(()=>!demo.overviewMotion);
      const state=await page.evaluate(async()=>{
        for (let i=0;i<40;i++) await new Promise(requestAnimationFrame);
        const land=demo.land().terrain(), sea=demo.sea().terrain();
        return {centre:demo.centre(),tiles:demo.tiles(),land:land.stats.drawn,sea:sea.stats.drawn,
          bend:land.surface.morphState.morph,water:sea.surface.morphState.morph,
          props:demo.population().visible,same:sites===demo.population().sites,overview:demo.overviewMotion};
      });
      console.log(name,JSON.stringify(state));
      assert(state.land && state.sea && state.same);
      assert.equal(state.bend,morph);
      assert.equal(state.water,morph);
      assert.equal(state.props,morph===0);
      assert.equal(state.overview,false);
      await page.screenshot({path:dir+name+'.jpg',quality:92});
      return state;
    }
    await shot('region');
    await click('Voronoi'); await shot('natural');
    await click('Hex'); await shot('regular');
    await click('Atlas');
    const start=await shot('sphere');
    await page.evaluate(()=>demo.scrubMap(0.5));
    await shot('half',0.5);
    await click('Flat map');
    await shot('flat',1);
    await click('East 120°');
    await page.waitForFunction(()=>demo.overviewMotion);
    await shot('east',1);
    await click('Centre crossing');
    await click('Voronoi');
    const end=await shot('home',1);
    assert(Math.abs(end.centre.lonDeg-start.centre.lonDeg)<1e-6);
    await click('Off');
    await click('Zoom in');
    await shot('close',1);
    await click('Fit map');
    await click('Sphere');
    await shot('return');
    await click('Exit atlas');
    await shot('back');
    await click('Atlas');
    await click('Flat map');
    await page.waitForFunction(()=>!demo.animation);
    await click('East 120°');
    await page.waitForFunction(()=>demo.overviewMotion);
    await click('Exit atlas');
    await shot('interrupted');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
