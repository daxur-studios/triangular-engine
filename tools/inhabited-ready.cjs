const sharp = require('sharp');
// Wait for actual sunlit land under the towns. Leaf selection can finish before WebGPU compilation.
module.exports = async function ready(page) {
  const {width,height}=page.viewportSize();
  const clip={x:Math.floor(width*0.26),y:Math.floor(height*0.33),width:Math.floor(width*0.48),height:Math.floor(height*0.34)};
  const end=Date.now()+90000;
  let last, attempts=0;
  do {
    last=await page.screenshot({clip});
    const data=await sharp(last).removeAlpha().raw().toBuffer();
    let hits=0;
    for(let i=0;i<data.length;i+=3) if(data[i+1]>100 && data[i+1]>data[i+2]+20) hits++;
    if(hits*3/data.length>0.27) return;
    if (++attempts===12) {
      await page.screenshot({path:'artifacts/094/inhabited/wait.jpg'});
      console.log('Still waiting',hits*3/data.length,await page.evaluate(()=>{
        const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
        return [c.zoom(),c.engine.camera.position.toArray(),c.population().visible,c.land().terrain().stats.drawn,window.faults];
      }));
    }
    if(attempts%12===0) await page.evaluate(async()=>{
      const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
      const target=c.zoom();
      c.seek(0);
      for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);
      c.seek(target);
    });
    else if(attempts%6===0)await page.evaluate(()=>{
      const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
      c.seek(c.zoom());
    });
    await page.waitForTimeout(200);
  } while(Date.now()<end);
  throw Error('Terrain not visible');
};
