const assert=require('node:assert/strict');
module.exports=async function checkLayers(page,frame) {
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const set=(name,v)=>page.getByRole('slider',{name,exact:true}).fill(String(v));
  const counts=()=>page.evaluate(()=>({
    trees:lab.coast.woods.count,submitted:lab.coast.woods.submitted,
    density:lab.coast.weather.volume.densityBakes,
    light:lab.coast.weather.volume.lightBakes,
    error:lab.error()
  }));
  await frame('end');
  console.log(await counts());
  await click('Bay'); await frame('bay');
  await click('Grove'); await frame('grove');
  const start=await counts();
  console.log(start);
  await click('Trees · Auto LOD');await frame('paint');
  assert.equal((await counts()).submitted,0);
  await click('Trees · Paint only');
  await click('Clouds');await click('Air');await click('Water');await frame('dry');
  await click('Clouds');await click('Air');await click('Water');
  await set('Unfold',500); await frame('opening');
  await set('Unfold',1000);await frame('plan');
  await click('Overview');await set('Seam',130);await frame('flat');
  const end=await counts();
  console.log(end);
  assert.equal(end.error,'');
  assert.equal(end.submitted,0);
  assert.ok(start.trees>start.submitted && start.submitted>0);
  assert.equal(end.density,1);assert.equal(end.light,1);
  await click('Clouds');await frame('clear');
  await click('Planet layers');await frame('bare');
  await click('Bare coast');await click('Clouds');
  await set('Unfold',0);await set('Seam',0);
  if(!process.argv.includes('--quick')) await require('./cylinder-lap-check.cjs')(page,frame);
};
