import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';

const waves=process.argv.includes('--waves');
const shore=process.argv.includes('--shore');
const out = 'artifacts/ocean-crossing/'+(shore?'shore-':waves?'waves-':'');
const timed = process.argv.includes('--time');
const browser = await chromium.launch({channel:'chromium',args:['--use-angle=d3d11','--enable-webgl','--enable-webgl-draft-extensions']});
try {
  const page = await browser.newPage({viewport:timed ? {width:1920,height:1080} : {width:960,height:540}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  await page.goto(pathToFileURL('artifacts/ocean-crossing/'+(shore?'OceanShore':waves?'OceanWaves':'Ocean')+'.html').href+'?stepped');
  await page.waitForFunction(()=>!!window.crossingLab,undefined,{timeout:8000}).catch(e=>{throw Error(errors.join('\n')||e.message);});
  assert.deepEqual(errors,[]);
  const adapter = await page.evaluate(()=>{
    const {gl} = window.crossingLab;
    return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      !!gl.getExtension('EXT_disjoint_timer_query_webgl2')];
  });
  console.log(adapter);
  const measurements = [];
  const states = shore ? [['calm',.53],['swell',.53],['storm',.53],['low',1],['high',0]]
    : waves ? [['high',0],['calm',null],['swell',null],['storm',null],['split',.72],['under',.87]]
    : [['high',0],['approach',.24],['low',.51],['near',.67],['split',.72],['under',.87]];
  let done = 0;
  for (const shape of ['planet','cylinder','plane']) {
    await page.evaluate(s=>window.crossingLab.world(s),shape);
    for (const [name,p] of states) {
      if(shore) {
        const summary=await page.evaluate(({name,p,timed})=>{
          const lab=window.crossingLab;
          lab.weather(({calm:.24,swell:1.1})[name]??2.75);
          lab.seek(p);
          const edge=[],checks=[];
          let count=0;
          for(let i=0;i<60;i++) {
            lab.simulate(12);
            edge.push(lab.edge());
            if(i%5===0 && !timed && p===.53) {
              lab.frame();
              checks.push(...lab.probe());
              const {gl}=lab;
              const pixels=new Uint8Array(240*80*4);
              function read(){
                lab.draw();
                gl.readPixels(360,220,240,80,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                return pixels.slice();
              }
              const a=read();
              document.querySelector('#boat').click();
              const b=read();
              document.querySelector('#boat').click();
              if(a.some((v,j)=>Math.abs(v-b[j])>12)) count++;
            }
          }
          lab.frame();
          return {edge:[Math.min(...edge),Math.max(...edge)],samples:checks.length,
            height:Math.max(0,...checks.map(s=>s.height)),foam:Math.max(0,...checks.map(s=>s.foam)),
            wet:checks.filter(s=>!s.wet).length,changed:count};
        },{name,p,timed});
        console.log(shape,name,JSON.stringify(summary));
        measurements.push({shape,state:name,...summary});
      } else if(waves && p===null) {
        const report=await page.evaluate(({swell,timed})=>{
          const lab=window.crossingLab;
          lab.weather(swell);
          lab.boat();
          const errors=[], probes=[], tilts=[], cost=[];
          if(timed) {
            for(let batch=-2;batch<14;batch++) {
              const t=performance.now();
              lab.simulate(120);
              if(batch>=0) cost.push((performance.now()-t)/120);
            }
            lab.weather(swell);
          }
          for(let i=0;i<60;i++) {
            lab.simulate(12);
            lab.prepare();
            tilts.push(lab.state().tilt);
            errors.push(...lab.errors());
            if(i%5===0) {
              lab.draw();
              probes.push(...lab.probe());
            }
          }
          lab.frame();
          errors.sort((a,b)=>a-b);
          return {p95:errors[Math.floor(errors.length*.95)],max:errors.at(-1),
            gpuMax:Math.max(...probes),tilt:Math.max(...tilts),cpuMs:cost.sort((a,b)=>a-b)[6]};
        },{swell:({calm:.24,swell:1.1,storm:2.75})[name],timed});
        console.log(shape,name,report);
        measurements.push({shape,state:name,...report});
        assert.ok(report.max<.018 && report.gpuMax<.0002 && report.tilt<80 && report.tilt>.05);
      } else await page.evaluate(value=>window.crossingLab.seek(value),p);
      if (timed) {
        const result = await page.evaluate(async ({waves,shore})=>{
          const {gl,prepare,draw} = window.crossingLab;
          const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
          const samples = shore?[[],[],[]]:[[],[]];
          const pixel = new Uint8Array(4);
          const sync = ()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          const count = 8;
          for(let pair=-2;pair<12;pair++) {
            // Keep all variants at the same phase within a batch. Sample
            // different parts of the wash cycle instead of one lucky crest.
            if(shore) window.crossingLab.simulate(37);
            const order=shore?[0,1,2].map(i=>(pair+3+i)%3):[pair&1,1-(pair&1)];
            for(const index of order) {
              if(shore) {
                const button=document.querySelector('#boat');
                if((button.getAttribute('aria-pressed')==='true')!==(index!==2)) button.click();
              }
              prepare();
              const render=()=>draw(shore||waves||!!index,shore||!!index,shore&&!index);
              render();
              sync();
              const query = ext && gl.createQuery();
              if(ext) gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
              const start = performance.now();
              for(let n=0;n<count;n++) render();
              if(ext) gl.endQuery(ext.TIME_ELAPSED_EXT);
              sync();
              let ms = performance.now()-start;
              if(ext) {
                for(let i=0;i<100 && !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);i++)
                  await new Promise(resolve=>setTimeout(resolve,2));
                if(gl.getParameter(ext.GPU_DISJOINT_EXT) || !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))
                  throw Error('GPU timer invalid');
                ms = gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
                gl.deleteQuery(query);
              }
              if(pair>=0) samples[index].push(ms/count);
            }
          }
          const stats = values => {
            const sorted = values.toSorted((a,b)=>a-b);
            return [sorted[5], sorted[11]].map(n=>Number(n.toFixed(3)));
          };
          return {timer:ext?'GPU':'synchronized wall',[shore?'deep':waves?'meanSea':'copy']:stats(samples[0]),water:stats(samples[1]),
            ...(shore?{unshaded:stats(samples[2]),foam:stats(samples[1].map((v,i)=>v-samples[2][i]))}:{}),
            extra:stats(samples[1].map((v,i)=>v-samples[0][i]))};
        },{waves,shore});
        console.log(shape,name,JSON.stringify(result));
        measurements.push({shape,name,...result});
      } else {
        if(name==='split' && !waves) {
          const [below,above] = await page.evaluate(()=>{
            const {gl,draw} = window.crossingLab;
            function sample(y,on) {
              draw(on);
              const pixel = new Uint8Array(4);
              gl.readPixels(gl.drawingBufferWidth/2,gl.drawingBufferHeight*y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
              return pixel;
            }
            return [.32,.76].map(y=>{
              const dry = sample(y,false);
              const wet = sample(y,true);
              return Math.max(...dry.map((v,i)=>Math.abs(v-wet[i])));
            });
          });
          assert.ok(below>40,shape+' should absorb light below the line');
          if(shape!=='cylinder') assert.equal(above,0,shape+' should leave the sky alone');
        }
        await page.evaluate(()=>window.crossingLab.frame());
        await page.screenshot({path:out+shape+'-'+name+'.jpg',quality:92});
        assert.equal(await page.evaluate(()=>window.crossingLab.gl.getError()),0);
      }
      console.log(JSON.stringify({type:'progress',unit:'views',done:++done,total:states.length*3,message:shape+' '+name}));
    }
  }
  if (timed && shore) {
    // The foam and damp sand maps advance at 30 Hz, whatever the frame rate.
    for(const shape of ['planet','cylinder','plane']) {
      const ms=await page.evaluate(async shape=>{
        const lab=window.crossingLab,{gl}=lab;
        if(!lab.churn) return null;
        lab.world(shape);
        lab.weather(2.75);
        const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),samples=[],count=32;
        const pixel=new Uint8Array(4),sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if(!ext) return null;
        for(let batch=-2;batch<12;batch++) {
          lab.simulate(37);
          sync();
          const query=gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
          for(let i=0;i<count;i++) lab.churn();
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          sync();
          for(let i=0;i<100 && !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);i++)
            await new Promise(resolve=>setTimeout(resolve,2));
          if(gl.getParameter(ext.GPU_DISJOINT_EXT) || !gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))
            throw Error('GPU timer invalid');
          if(batch>=0) samples.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6/count);
          gl.deleteQuery(query);
        }
        samples.sort((a,b)=>a-b);
        return [samples[5],samples[11]].map(n=>Number(n.toFixed(3)));
      },shape);
      console.log(shape,'foam tick',JSON.stringify(ms));
      if(ms) measurements.push({shape,name:'foam tick',tick:ms});
    }
  }
  if (timed) {
    await writeFile(out+'times.json',JSON.stringify({adapter,measurements:shore?measurements.filter(m=>m.name):measurements},null,2));
  } else {
    if(waves) {
      await writeFile(out+'hull.json',JSON.stringify(measurements,null,2));
      await page.click('#boat');
      await page.click('#pause');
      const before=await page.evaluate(()=>window.crossingLab.state());
      const after=await page.evaluate(()=>{window.crossingLab.frame(.5);return window.crossingLab.state();});
      assert.deepEqual(after,before);
      await page.click('#pause');
      await page.click('#hold');
      const held=await page.evaluate(()=>{
        const lab=window.crossingLab,{gl}=lab;
        function pixels(dt) {
          lab.frame(dt);
          const p=new Uint8Array(128*32*4);
          gl.readPixels(320,97,128,32,gl.RGBA,gl.UNSIGNED_BYTE,p);
          return p;
        }
        const a=pixels(0),b=pixels(.5);
        return {state:lab.state(),changed:a.some((v,i)=>Math.abs(v-b[i])>3)};
      });
      assert.deepEqual(held.state,before);
      assert.ok(held.changed);
      await page.click('#hold');
    }
    await page.setViewportSize({width:390,height:844});
    await page.click('#surface');
    await page.click('[data-world=planet]');
    if(shore) {
      await writeFile(out+'surf.json',JSON.stringify(measurements,null,2));
      for(const summary of measurements.filter(m=>m.samples)) {
        assert.ok(summary.edge[0]<0 && summary.edge[1]>0 && summary.edge[0]>-16 && summary.edge[1]<16);
        // One 8-bit code value including interpolation and quantization.
        assert.ok(summary.height<.0002 && summary.foam<1/255 && summary.wet===0,JSON.stringify(summary));
        assert.ok(summary.changed>0);
      }
    }
    else if(!waves) assert.equal(await page.textContent('#height'),'0.00 m');
    else await page.click('#boat');
    await page.screenshot({path:out+'mobile.jpg'});
    await page.click('#high');
    await page.click(shore?'#below':'#play');
    await page.evaluate(()=>window.crossingLab.frame(1));
    assert.ok(Number(await page.inputValue('#path'))>0);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
