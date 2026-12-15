const sharp = require('sharp');

// Leaf selection can precede the asynchronous WebGPU terrain pipeline.
// Check clear ground on both sides of the road before recording or warming.
module.exports = async function valleyReady(page) {
  const {width,height} = page.viewportSize();
  const clip = { x:Math.round(width*0.32), y:Math.round(height*0.31),
    width:Math.round(width*0.36), height:Math.round(height*0.38) };
  const end = Date.now()+90000;
  do {
    const pixels = await sharp(await page.screenshot({clip})).removeAlpha().raw().toBuffer();
    let ground = 0;
    for (let i=0;i<pixels.length;i+=3) {
      if (pixels[i+1] > 120 && pixels[i+1] > pixels[i+2]+25) ground++;
    }
    if (ground*3/pixels.length>0.31) return;
    await page.waitForTimeout(150);
  } while (Date.now()<end);
  throw Error('The terrain never appeared beneath the village');
};

// Seed 3 has open ocean west of the site at the globe preset. The water
// pipeline can finish later than the terrain on a cold start.
module.exports.globe = async function globe(page) {
  const {width,height} = page.viewportSize();
  const clip = { x:Math.round(width*0.37),y:Math.round(height*0.41),
    width:Math.round(width*0.026),height:Math.round(height*0.05) };
  const end = Date.now()+90000;
  while (Date.now()<end) {
    const {channels} = await sharp(await page.screenshot({clip})).stats();
    if (channels[2].mean>channels[0].mean+50 && channels[0].mean<35) return;
    await page.waitForTimeout(200);
  }
  throw Error('Waiting for the sea west of the valley');
};
