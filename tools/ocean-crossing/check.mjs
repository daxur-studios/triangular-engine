import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';

const out = 'artifacts/ocean-crossing/';
const timed = process.argv.includes('--time');
const browser = await chromium.launch({channel:'chromium',args:['--use-angle=d3d11','--enable-webgl','--enable-webgl-draft-extensions']});
try {
  const page = await browser.newPage({viewport:timed ? {width:1920,height:1080} : {width:960,height:540}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  await page.goto(pathToFileURL(out+'Ocean.html').href+'?stepped');
  assert.deepEqual(errors,[]);
  const adapter = await page.evaluate(()=>{
    const {gl} = window.crossingLab;
    return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      !!gl.getExtension('EXT_disjoint_timer_query_webgl2')];
  });
  console.log(adapter);
  const measurements = [];
  const states = [['high',0],['approach',.24],['low',.51],['near',.67],['split',.72],['under',.87]];
  let done = 0;
  for (const shape of ['planet','cylinder','plane']) {
    await page.evaluate(s=>window.crossingLab.world(s),shape);
    for (const [name,p] of states) {
      await page.evaluate(value=>window.crossingLab.seek(value),p);
      if (timed) {
        const result = await page.evaluate(async()=>{
          const {gl,prepare,draw} = window.crossingLab;
          const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
          const samples = [[],[]];
          const pixel = new Uint8Array(4);
          const sync = ()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          const count = 8;
          for(let pair=-2;pair<12;pair++) {
            for(const index of [pair&1,1-(pair&1)]) {
              prepare();
              draw(!!index);
              sync();
              const query = ext && gl.createQuery();
              if(ext) gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
              const start = performance.now();
              for(let n=0;n<count;n++) draw(!!index);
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
          return {timer:ext?'GPU':'synchronized wall',copy:stats(samples[0]),water:stats(samples[1]),
            extra:stats(samples[1].map((v,i)=>v-samples[0][i]))};
        });
        console.log(shape,name,JSON.stringify(result));
        measurements.push({shape,name,...result});
      } else {
        if(name==='split') {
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
        await page.screenshot({path:out+shape+'-'+name+'.jpg',quality:88});
        assert.equal(await page.evaluate(()=>window.crossingLab.gl.getError()),0);
      }
      console.log(JSON.stringify({type:'progress',unit:'views',done:++done,total:18,message:shape+' '+name}));
    }
  }
  if (timed) {
    await writeFile(out+'times.json',JSON.stringify({adapter,measurements},null,2));
  } else {
    await page.setViewportSize({width:390,height:844});
    await page.click('#surface');
    await page.click('[data-world=planet]');
    assert.equal(await page.textContent('#height'),'0.00 m');
    await page.screenshot({path:out+'mobile.jpg'});
    await page.click('#high');
    await page.click('#play');
    await page.evaluate(()=>window.crossingLab.frame(1));
    assert.ok(Number(await page.inputValue('#path'))>0);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
