// Run on its own for pacing. Capture frames in a separate pass with "film".
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const label = process.argv[2] || 'current';
assert.match(label,/^[a-zA-Z0-9_-]+$/);
const film = process.argv.includes('film');
const dir = 'artifacts/094/atlas/' + label;
fs.mkdirSync(dir,{recursive:true});

async function motion({name,zoom,pan,reverse}) {
  const {engine} = c;
  c.magnification.set(zoom);
  c.pan(pan ? 165 : homeLon);
  c.scrubMap(pan ? 1 : 0);
  const layers = [c.land().terrain(),c.sea().terrain()];
  await new Promise(resolve=>{
    let stable=0;
    const sub=engine.renderComplete$.subscribe(()=>{
      // The old reference run had a pending detail restoration after each pan.
      if (!c.overviewMotion && layers.every(l=>l.stats.drawn && l.surface.morphState.morph===c.morph())) {
        if (++stable===60) { sub.unsubscribe(); resolve(); }
      } else stable=0;
    });
  });
  const marker = c.borders.marker.value.clone();
  const camera = engine.camera;
  const axis = marker.clone();
  const centre = marker.clone();
  const rows = [];
  let last, end, start, epoch, turned = false;
  await new Promise(resolve=>{
    const sub = engine.renderComplete$.subscribe(({renderedAt})=>{
      if (!last) {
        start = last = renderedAt;
        epoch = performance.timeOrigin + performance.now();
        if (pan) c.rotateMap(zoom===1 ? 120 : 30);
        else c.animateMap(1);
        return;
      }
      const [land,sea] = layers.map(l=>l.surface.morphState);
      const forward = camera.getWorldDirection(axis).negate();
      const error = state=>state.morph ? Math.hypot(...state.map.basis.forward.map((v,i)=>v-forward.getComponent(i))) : 0;
      // On a centred flat map even a stale normal points through the origin.
      // Check tilt separately from the pixel offset on a partially bent surface.
      centre.fromArray(land.map?.basis.forward ?? forward.toArray())
        .multiplyScalar(land.map?.shift ?? c.radius).project(camera);
      const dt = renderedAt-last;
      last = renderedAt;
      const phase = end ? 'settle' : turned ? 'return' : name;
      const sun=c.sunlight;
      const angle=c.cycle?.() ? (12-c.hour())*Math.PI/12 : 0;
      const sunError=c.cycle?.() ? Math.max(
        Math.abs(sun.bend.value-c.morph()),sun.forward.value.distanceTo(forward),
        Math.abs(sun.direction.value.x-Math.sin(angle)*Math.cos(Math.PI/10)),
        Math.abs(sun.direction.value.z-Math.cos(angle)*Math.cos(Math.PI/10))
      ) : 0;
      rows.push({phase,dt,t:last-start,m:c.morph(),lon:c.centre().lonDeg,land:land.morph,sea:sea.morph,
        sunError,
        angle:Math.max(error(land),error(sea)),offset:Math.hypot(720*centre.x,405*centre.y),
        packs:layers.map(l=>l.surface.packCount),
        marker:marker.distanceTo(c.borders.marker.value),draw:layers.map(l=>l.stats.drawn),
        selection:layers.reduce((sum,l)=>sum+l.selectionMs,0)});
      if (!pan && !turned && (!c.animation || (reverse && c.morph()>=0.58))) {
        c.animateMap(0);
        turned = true;
      }
      if (!c.animation) end ??= last;
      if (end && last-end>=650) { sub.unsubscribe(); resolve(); }
    });
  });
  return {rows,epoch};
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world');
    await page.waitForFunction(()=>document.querySelector('app-planet-showcase') && window.ng?.getComponent(document.querySelector('app-planet-showcase'))?.startup.combined,undefined,{timeout:90000});
    const info=await page.evaluate(()=>{
      window.c=ng.getComponent(document.querySelector('app-planet-showcase'));
      c.openAtlas();
      c.setTiles('Hex');
      window.homeLon=c.centre().lonDeg;
      return c.flightAdapter.environment();
    });
    console.log(info);
    if (process.argv.includes('sun')) await page.evaluate(()=>c.toggleCycle());
    const session = film && await page.context().newCDPSession(page);
    const frames = [];
    if (film) {
      await page.addStyleTag({content:'app-planet-showcase section,engine-stats,.capture-controls{visibility:hidden!important}'});
      session.on('Page.screencastFrame',({data,metadata,sessionId})=>{
        session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
        frames.push({ms:metadata.timestamp*1000,data});
      });
    }
    const cases=[
      {name:'fold',zoom:1},{name:'reverse',zoom:5,reverse:true},
      {name:'wide',zoom:1,pan:true},{name:'close',zoom:5,pan:true},{name:'max',zoom:8,pan:true}
    ];
    if (process.argv.includes('repeat')) cases.push({name:'reverseAgain',zoom:5,reverse:true});
    const samples={};
    let mismatches=0;
    for (const test of cases) {
      if (film && !['fold','close','wide'].includes(test.name)) continue;
      if (film) await session.send('Page.startScreencast',{format:'jpeg',quality:93});
      const {rows,epoch}=await page.evaluate(motion,test);
      if (film) {
        await session.send('Page.stopScreencast');
        const folder=dir+'/'+test.name;
        fs.mkdirSync(folder,{recursive:true});
        fs.writeFileSync(folder+'/times.json',JSON.stringify(frames.map(f=>f.ms-epoch)));
        frames.forEach((f,i)=>fs.writeFileSync(folder+'/'+i+'.jpg',Buffer.from(f.data,'base64')));
        frames.length=0;
      }
      samples[test.name]=rows;
      const settled=rows.filter(r=>r.phase==='settle');
      const last=rows.at(-1);
      assert.equal(last.m,test.pan?1:0);
      assert.equal(last.lon,test.pan?(test.zoom===1?-75:-165):rows[0].lon);
      assert(settled.every(r=>r.m===last.m && r.lon===last.lon));
      if (test.pan && label!=='before') {
        assert(settled.every(r=>r.packs.every((count,i)=>count===last.packs[i])), 'Late pan repack');
      }
      for(const phase of new Set(rows.map(r=>r.phase))) {
        const part=rows.filter(r=>r.phase===phase);
        const times=part.map(r=>r.dt).sort((a,b)=>a-b);
        const bad=part.filter(r=>r.sunError>1e-6 || r.angle>1e-6 || r.offset>0.01 || r.land!==r.m || r.sea!==r.m || r.marker || r.draw.includes(0));
        mismatches+=bad.length;
        console.log(test.name,phase,part.length,'median/p95/max',...[.5,.95,1].map(q=>times[Math.ceil(times.length*q)-1].toFixed(1)),
          'over',times.filter(t=>t>1000/60).length,'mismatch',bad.length,'peak degrees', (Math.max(...part.map(r=>r.angle))*180/Math.PI).toFixed(3));
      }
      fs.writeFileSync(dir+(film?'/film.json':'/trace.json'),JSON.stringify({info,samples,errors}));
    }
    assert.deepEqual(errors,[]);
    assert.equal(mismatches,0);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

