const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async (page,dir,info) => {
  const click = name => page.getByRole('button',{name,exact:true}).click();
  await click('Boat');
  await page.waitForFunction(() => lab.actorView.actor.step > 120);
  await page.screenshot({path:dir+'/lake.jpg'});
  const draft = await page.evaluate(() => lab.actorView.actor.immersion);
  assert.ok(Math.abs(draft-.22)<.01);
  await click('River');
  await page.waitForFunction(() => lab.actorView.actor.current > 1);
  await click('Cut flow');
  const speed = await page.evaluate(() => lab.actorView.actor.current);
  await page.waitForFunction(v => lab.actorView.actor.current < v*.7,speed);
  await click('Start flow');
  await click('Restart');
  await page.waitForFunction(() => lab.actorView.actor.distance > 1);
  await page.screenshot({path:dir+'/river.jpg'});
  const result = await page.evaluate(async () => {
    const c=window.lab, a=c.actorView.actor;
    const reference=new a.constructor(a.world.core,a.scale,'River');
    const times=[];
    let last=performance.now(), splits=0, maxError=0, frame=0;
    try {
      while(!a.finished) {
        await new Promise(requestAnimationFrame);
        if(c.error() || a!==c.actorView.actor || !c.air() || !c.water() || !c.clouds() || !c.models())
          throw Error(c.error() || 'Boat or environment lost');
        const now=performance.now();
        times.push(now-last);
        last=now;
        while(reference.step<a.step) reference.advance(c.flight.omega);
        if(a.world.stateHash!==reference.world.stateHash) throw Error('Diverged on tick '+a.step);
        maxError=Math.max(maxError,Math.abs(a.immersion-.22));
        if(c.actorView.meshes[1].visible) splits++;
        const t=(frame++ % 240)/240;
        c.scrub((1-Math.cos(t*2*Math.PI))/2);
        if(frame%120===0) c.placeCut(false);
        else c.seam.set(t*360);
        if(frame>10000) throw Error('No finish');
      }
      times.sort((a,b)=>a-b);
      return {frames:frame,splits,maxError,ms50:times[Math.floor(frame*.5)],ms95:times[Math.floor(frame*.95)],
        ticks:a.step,hash:a.world.stateHash.toString(16),distance:a.distance,speed:a.speed,flow:a.current};
    } finally {reference.dispose();}
  });
  console.log(result);
  fs.writeFileSync(dir+'/boat.json',JSON.stringify({info,result}, null, 2));
  assert.ok(result.frames>240 && result.splits>0 && result.maxError<.015 && result.distance>=68);
  await click('Flat map');
  await click('Center here');
  await page.waitForFunction(()=>lab.flat()===1);
  await page.screenshot({path:dir+'/flat.jpg'});
};
