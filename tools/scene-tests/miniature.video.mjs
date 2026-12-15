import sharp from 'sharp';
import valleyReady from '../valley-ready.cjs';
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

async function globe(page, original) {
  await page.goto('/planet-showcase?seed=3&detail=valley'+(original?'&scale=real':'&layout=single'));
  await page.getByRole('button', { name:'Village',exact:true }).waitFor({timeout:90000});
  await page.addStyleTag({content:'app-planet-showcase section:has(input[aria-label="Distance"]) {margin-bottom:74px} .capture-controls {display:none!important}'});
  await page.waitForFunction(() => {
    const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
    return c.valley().instances && c.land()?.terrain()?.stats.drawn && c.engine.fpsController;
  });
  await valleyReady(page);
  const camera = await page.evaluate(async original => {
    const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
    c.seek(original ? 2 : 1);
    await new Promise(resolve => {
      let frames = 0;
      const sub = c.engine.renderComplete$.subscribe(() => {
        if (c.land()?.terrain()?.stats.drawn && ++frames >= 120) {
          sub.unsubscribe();
          resolve();
        }
      });
    });
    const cam = c.engine.camera;
    return [...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov];
  },original);
  // The independent water pipeline can finish later than the graded terrain.
  const end = Date.now()+45000;
  while (Date.now()<end) {
    const {channels} = await sharp(await page.screenshot({clip:{x:535,y:332,width:40,height:42}})).stats();
    if (channels[2].mean>channels[0].mean+50) return camera;
    await page.waitForTimeout(200);
  }
  throw Error('Waiting for the sea west of the valley');
}

export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1440, height: 810 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist'] },
  captureFps: 30,
  pointer: { x: 66, y: 609 },
  audioProvider: kokoroNarration(),
  segments: [
    { id:'original',caption:'01    /    Original scale    •    Still',
      narration:'The original village is right in the middle, smaller than a pixel.' },
    { id:'miniature',caption:'02    /    Miniature    •    Same camera',
      narration:'Now look for the green clearing. Same planet, much bigger landmarks.' },
    { id:'approach',caption:'03    /    Globe to street',
      narration:'Follow the gold fields and the teal roof as we fly in. The new village has nine houses around one tall hall.' },
    { id:'return',caption:'04    /    Street to globe',
      narration:'Watch the trees on the climb. The smaller crowns flatten first. The hall stays in three dimensions all the way out.' },
    { id:'region',caption:'05    /    Region and village',
      narration:'Here is the regional view, then the village. Can you still pick out the road and the hall at both scales?' },
  ],
  async ready(page) {
    const before = await globe(page,true);
    const still = await page.screenshot({type:'png'});
    const after = await globe(page,false);
    if (before.some((n,i)=>Math.abs(n-after[i])>0.0001)) throw Error('Orbital cameras differ '+JSON.stringify({before,after}));
    await page.evaluate(async png=>{
      const img = new Image();
      img.id = 'original-globe';
      img.src = 'data:image/png;base64,'+png;
      await img.decode();
      img.style.cssText = 'position:fixed;inset:0;z-index:999999;pointer-events:none';
      document.body.append(img);
    },still.toString('base64'));
  },
  async run({page,video}) {
    const click = name => video.click(page.getByRole('button',{name,exact:true}));
    await video.segment('original',async()=>{ await video.hold(3800); });
    await video.segment('miniature',async()=>{
      await page.locator('#original-globe').evaluate(el=>el.remove());
      await video.hold(3700);
    });
    await video.segment('approach',async()=>{ await click('Fly'); await video.hold(9900); });
    await video.segment('return',async()=>{
      await page.waitForFunction(()=>window.ng.getComponent(document.querySelector('app-planet-showcase')).zoom()===1,undefined,{timeout:18000});
      await video.hold(750);
    });
    await video.segment('region',async()=>{
      await click('Region');
      await video.hold(3400);
      await click('Village');
      await video.hold(3600);
    });
  }
});
