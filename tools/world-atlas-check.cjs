const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const polar = process.argv[2] === 'polar';
  const dir = polar ? 'artifacts/094/coasts/check/' : 'artifacts/094/atlas/check/';
  fs.mkdirSync(dir,{recursive:true});
  const browser = await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:polar ? {width:2550,height:1302} : {width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if (/validation error|uncaptured|invalid shader|uncaught|WGSL/i.test(m.text())) errors.push(m.text().slice(0,300));});
    await page.goto(`http://triangular-demo.localhost:4200/planet-showcase?seed=${polar ? 42 : 17}&detail=world`);
    await page.waitForFunction(()=>{
      const el=document.querySelector('app-planet-showcase');
      return el && window.ng?.getComponent(el)?.startup.combined;
    },undefined,{timeout:60000});
    await page.evaluate(()=>{
      window.demo=ng.getComponent(document.querySelector('app-planet-showcase'));
      window.sites=demo.population().sites;
    });
    if (polar) {
      await checkPolarShore(page, dir);
      assert.deepEqual(errors, []);
      return;
    }
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    async function shot(name,morph=0) {
      await page.waitForFunction(()=>!demo.animation);
      const state=await page.evaluate(async()=>{
        for (let i=0;i<40;i++) await new Promise(requestAnimationFrame);
        const land=demo.land().terrain(), sea=demo.sea().terrain();
        return {centre:demo.centre(),tiles:demo.tiles(),land:land.stats.drawn,sea:sea.stats.drawn,
          bend:land.surface.morphState.morph,water:sea.surface.morphState.morph,
          props:demo.population().visible,same:sites===demo.population().sites,
          fans:[land,sea].map(l=>l.surface.poleFanStats?.rays)};
      });
      console.log(name,JSON.stringify(state));
      assert(state.land && state.sea && state.same);
      assert.equal(state.bend,morph);
      assert.equal(state.water,morph);
      assert.equal(state.props,morph===0);
      if (morph>0) assert.deepEqual(state.fans,[64,64]);
      const frame = await page.screenshot({path:dir+name+'.jpg',quality:92});
      if (name === 'half') {
        // Earth 17's tilted projection pole lies in the snowy north. The old
        // flat turquoise fan covered all 560 pixels of this strip.
        const strip = await require('sharp')(frame).extract({left:710,top:51,width:80,height:7})
          .removeAlpha().raw().toBuffer();
        let cyan = 0;
        for(let i=0;i<strip.length;i+=3) {
          if(strip[i]<135 && strip[i+1]-strip[i]>52 && strip[i+2]-strip[i]>52) cyan++;
        }
        assert(cyan < 56, 'Unexpected turquoise pole patch: '+cyan+' pixels');
      }
      return state;
    }
    await shot('region');
    await click('Voronoi'); await shot('natural');
    await click('Hex'); await shot('regular');
    await click('Atlas');
    const start=await shot('sphere');
    // Exercise both sliders while partially bent. Sample the actual uniforms
    // and upload frames after rendering, before the next input is applied.
    await page.evaluate(async()=>{
      const uniforms=demo.land().morphUniforms();
      if(uniforms!==demo.sea().morphUniforms()) throw Error('Split projection inputs');
      const {uMorph,uProjForward}=uniforms;
      const layers=[demo.land().terrain(),demo.sea().terrain()];
      const camera=demo.engine.camera;
      const forward=uProjForward.value.clone();
      const input=(name,value)=>{
        const control=document.querySelector('input[aria-label="'+name+'"]');
        control.value=String(value);
        control.dispatchEvent(new Event('input',{bubbles:true}));
      };
      for(const zoom of [1,2,5,8]) {
        input('Atlas zoom',zoom);
        for(const lon of [179.8,179.9,180,-179.9,-179.8,180,179.9]) {
          input('Longitude',lon);
          input('Projection',0.5);
          await new Promise(resolve=>{
            const sub=demo.engine.renderComplete$.subscribe(()=>{sub.unsubscribe();resolve();});
          });
          camera.getWorldDirection(forward).negate();
          if(Math.abs(demo.centre().lonDeg-lon)>1e-6 || demo.magnification()!==zoom ||
            uMorph.value!==0.5 || forward.distanceTo(uProjForward.value)>1e-6 ||
            layers.some(l=>!l.stats.drawn || l.surface.morphState.morph!==0.5 ||
              l.surface.morphFrame.map.basis.forward.some((v,i)=>Math.abs(v-forward.getComponent(i))>1e-6))) {
            throw Error('Out of step at '+lon+' degrees, zoom '+zoom);
          }
        }
      }
      demo.openAtlas();
    });
    await page.evaluate(()=>demo.scrubMap(0.5));
    await shot('half',0.5);
    await click('Flat map');
    await shot('flat',1);
    await click('East 120°');
    await page.waitForFunction(()=>demo.animation?.turn);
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
    await page.waitForFunction(()=>demo.animation?.turn);
    await click('Exit atlas');
    await shot('interrupted');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

// Earth 42, Crossing 7. Come back to exactly the same pixels through
// different split/merge histories. Matching frame inputs alone missed this.
async function checkPolarShore(page, dir) {
  const sharp = require('sharp');
  await page.evaluate(() => {
    demo.openAtlas();
    demo.moveSite(6);
    demo.scrubMap(0);
  });
  const input = (name, value) => page.getByLabel(name, { exact: true }).evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  async function view(name, lon) {
    if (lon !== undefined) await input('Longitude', lon);
    const state = await page.evaluate(async () => {
      for (let i = 0; i < 14; i++) await new Promise(requestAnimationFrame);
      const land = demo.land().terrain(), sea = demo.sea().terrain();
      return {
        shared: land.selector === sea.selector, drawn: land.stats.drawn,
        centre: demo.centre(), zoom: demo.magnification(), morph: demo.morph(),
      };
    });
    console.log(name, state);
    assert(state.shared && state.drawn > 0);
    if (lon !== undefined) assert.equal(state.centre.lonDeg, lon);
    return page.screenshot({ path: dir + name + '.png' });
  }
  const first = await view('start', -124);
  await view('west', -157);
  const west = await view('again', -124);
  await view('east', -87);
  const east = await view('back', -124);
  for (const [t, name] of [[0.5, 'bend'], [1, 'flat'], [0.5, 'return']]) {
    await input('Projection', t);
    await view(name);
  }
  await input('Projection', 0);
  const end = await view('end');
  // A fixed patch of the generated ice shelf and two unfrozen shoals.
  // Check ownership as well as stability so a consistently missing shelf fails.
  for (const [left, top, width, height, ice] of [
    [1060, 135, 450, 170, true], [1730, 475, 60, 70, false], [1740, 675, 55, 64, false],
  ]) {
    let reference;
    for (const frame of [first, west, east, end]) {
      const bytes = await sharp(frame).removeAlpha().extract({ left, top, width, height }).raw().toBuffer();
      reference ??= bytes;
      let correct = 0, changed = 0;
      for (let i = 0; i < bytes.length; i += 3) {
        const r = bytes[i], g = bytes[i + 1], b = bytes[i + 2];
        if (ice ? r > 145 && g > 176 && b > 186 : g > r + 24 && b > r + 24) correct++;
        if (Math.max(Math.abs(r - reference[i]), Math.abs(g - reference[i+1]), Math.abs(b - reference[i+2])) > 35) changed++;
      }
      console.log({ left, top, correct, changed, total: width * height });
      assert(correct > width * height * 0.98 && changed < width * height * 0.005);
    }
  }
  await input('Atlas zoom', 2);
  await page.getByRole('button', { name: 'Hex', exact: true }).click();
  await view('hex');
  await page.getByRole('button', { name: 'Off', exact: true }).click();
  // Probe both geographic poles directly, independent of where towns exist.
  const latitude = latDeg => page.evaluate(latDeg => demo.centre.set({ ...demo.centre(), latDeg }), latDeg);
  await latitude(82);
  await view('north', 179);
  await view('seam', -179);
  await latitude(-82);
  await view('south', -179);
  for (const zoom of [5, 8]) {
    await input('Atlas zoom', zoom);
    await input('Projection', 0.35);
    await view('close-' + zoom, 179);
  }
  await page.getByRole('button', { name: 'Exit atlas', exact: true }).click();
  await view('exit');
}
