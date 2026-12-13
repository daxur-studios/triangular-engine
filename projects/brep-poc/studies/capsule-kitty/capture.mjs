import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const folder = resolve('artifacts/capsule-kitty');
const url = pathToFileURL(resolve(folder,'kitty.html')).href;
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 800 } });
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  const save = async (name, opts = {}) => {
    if ('running' in opts) {
      await page.evaluate(running => document.getElementById(running ? 'running' : 'stand').click(), opts.running);
      delete opts.running;
    }
    await page.evaluate(values => {
      for (const [key, v] of Object.entries(values)) {
        document.getElementById(key)[typeof v === 'boolean' ? 'checked' : 'value'] = v;
      }
      document.querySelector('aside').dispatchEvent(new Event('input'));
    }, opts);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: resolve(folder, name+'.png') });
    console.log(name);
  };
  await page.goto(url+'?still&angle=58&elevation=-0.046');
  await save('hind-legs', { fur: '#8090a5', tux: true, muzzle: true });
  await page.goto(url+'?still');
  await save('peach');
  await save('space-peach', {gear: true, running: true});
  await save('bare', { gear: false, tux: true, muzzle: true, fur: '#302d31' });
  await save('orbit', { gear: true });
  await save('slim', { gear: false, fur: '#f0b589', tux: false, muzzle: false, running: false, size: 85, girth: 8 });
  await save('wide', { size: 100, girth: 14 });
  await save('chubby', { gear: true, fur: '#8090a5', tux: true, size: 100, girth: 14 });
  await page.goto(url+'?still&angle=14');
  await save('front', { gear: false, running: false });
  await page.goto(url+'?still&angle=90');
  await save('side');
  await save('side-kit', { gear: true, running: true });
  await page.goto(url+'?still&angle=62&elevation=-1.3');
  await save('belly');
  await save('belly-run', { running: true });
  await page.goto(url+'?still&angle=60');
  await page.evaluate(() => document.getElementById('walk').click());
  const scrub = async (name, phase) => {
    await page.locator('#phase').evaluate((slider, value) => {
      slider.value = value;
      slider.dispatchEvent(new Event('input', {bubbles:true}));
    }, phase);
    await page.screenshot({ path: resolve(folder, name+'.png') });
  };
  await scrub('step', 790);
  await save('walk-slim',{girth:8});
  await save('walk-chonky',{girth:14, fur:'#8090a5', tux:true, muzzle:true, wobble:150});
  await scrub('walk-chonky-2', 130);
  await scrub('walk-chonky-3', 450);
  await save('walk-gear',{gear:true});
  await page.goto(url+'?still&angle=73&elevation=0.06');
  await page.evaluate(() => document.getElementById('run').click());
  await scrub('run-flight', 855);
  await scrub('run-catch', 165);
  await scrub('run-gather', 380);
  await scrub('run-push', 620);
  await save('run-heavy', {girth:14, fur:'#8090a5', tux:true, muzzle:true, wobble:150});
  await scrub('run-heavy-flight', 870);
  await save('run-kit', {gear:true, girth:10, fur:'#302d31', wobble:100});
  await save('run-slim', {girth:8, wobble:150});
  await scrub('run-slim-gather', 355);
  await page.goto(url+'?still&angle=60&elevation=.05');
  await page.evaluate(() => document.getElementById('jump').click());
  await scrub('jump-crouch', 200);
  await scrub('jump-launch', 250);
  await scrub('jump-apex', 410);
  await scrub('jump-catch', 570);
  await scrub('jump-squish', 620);
  await save('jump-heavy', { girth:14, fur:'#8090a5', tux:true, muzzle:true, wobble:150 });
  await scrub('jump-settle', 665);
  await scrub('jump-heavy-apex', 410);
  await save('jump-max', { size:125, gear:true });
  await save('jump-slim', { size:100, girth:8, fur:'#302d31' });
  await scrub('jump-slim-catch', 585);
  await page.goto(url+'?still&angle=46');
  await page.evaluate(() => document.getElementById('idle').click());
  await scrub('idle', 310);
  await scrub('blink', 160);
  await page.evaluate(() => document.getElementById('sit').click());
  await scrub('sit', 70);
  await save('sit-heavy', {girth:14, fur:'#8090a5', tux:true, muzzle:true});
  await save('sit-max', {size:125, gear:true});
  await save('sit-slim', {size:100, girth:8, fur:'#302d31'});
  const tuck = async (value) => {
    await page.locator('#seat').evaluate((slider,value) => {
      slider.value = value;
      slider.dispatchEvent(new Event('input', {bubbles:true}));
    },value);
  };
  await tuck(490);
  await save('tuck-heavy',{gear:false,girth:14});
  await save('tuck-slim',{gear:true,girth:8});
  await page.goto(url+'?still&angle=90&elevation=.04');
  await page.evaluate(() => document.getElementById('sit').click());
  await scrub('sit-side', 0);
  await save('sit-kit', {gear:true});
  await tuck(490);
  await save('tuck-kit');
  await save('tuck-side',{gear:false});
  await tuck(245);
  await save('tuck-lean');
  await page.goto(url+'?still&angle=143&elevation=.15');
  await page.evaluate(() => document.getElementById('sit').click());
  await scrub('sit-rear', 10);
  await save('sit-rear-heavy',{girth:14});
  assert.deepEqual(errors, []);
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 50);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('#phase').press('Home');
  assert.equal(await page.locator('#eyesValue').textContent(), '75%');
  await page.getByRole('button', {name:'Run', exact:true}).click();
  assert.equal(await page.locator('#run').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#play').textContent(), 'Play');
  assert.equal(await page.locator('#phase').inputValue(), '0');
  await page.getByRole('button', {name:'Play', exact:true}).click();
  await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 50);
  await page.getByRole('button', {name:'Pause'}).click();
  await page.getByRole('button', {name:'Walk', exact:true}).click();
  await page.getByRole('button', {name:'Jump', exact:true}).click();
  assert.equal(await page.locator('#phase').inputValue(), '0');
  assert.equal(await page.locator('#play').textContent(), 'Play');
  await scrub('jump-controls', 410);
  await page.getByRole('button', {name:'Play', exact:true}).click();
  await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 500);
  await page.getByRole('button', {name:'Pause'}).click();
  await page.getByRole('button', {name:'Walk', exact:true}).click();
  for (const label of ['Idle','Sit']) {
    await page.getByRole('button', {name:label,exact:true}).click();
    assert.equal(await page.locator('#phase').inputValue(), '0');
    assert.equal(await page.locator('#play').textContent(), 'Play');
    await page.getByRole('button', {name:'Play',exact:true}).click();
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 75);
    await page.getByRole('button', {name:'Pause'}).click();
    await scrub(label.toLowerCase()+'-controls', 310);
  }
  await page.getByText('Face view').click();
  await scrub('sit-blink', 719);
  await page.getByText('Reset view').click();
  assert.equal(await page.locator('#seat').inputValue(),'1000');
  await page.locator('#play').click();
  await page.locator('#idle').click();
  await page.waitForFunction(() => document.getElementById('seat').valueAsNumber === 0);
  await page.locator('#sit').click();
  await page.waitForFunction(() => document.getElementById('seat').valueAsNumber > 360);
  const reversed = await page.evaluate(() => {
    const seat = document.getElementById('seat');
    const before = seat.valueAsNumber;
    document.getElementById('idle').click();
    return before === seat.valueAsNumber && before < 1000;
  });
  assert.equal(reversed,true);
  await page.waitForFunction(() => document.getElementById('seat').valueAsNumber === 0);
  await page.locator('#sit').click();
  await page.waitForFunction(() => document.getElementById('seat').valueAsNumber === 1000);
  await tuck(490);
  assert.equal(await page.locator('#play').textContent(),'Play');
  await page.screenshot({path:resolve(folder,'tuck-controls.png')});
  assert.equal(await page.locator('#seat').inputValue(),'490');
  await page.getByRole('button', {name:'Walk',exact:true}).click();
  await page.locator('#eyes').press('Home');
  assert.equal(await page.locator('#eyesValue').textContent(), '0%');
  await page.locator('#eyes').press('End');
  assert.equal(await page.locator('#eyesValue').textContent(), '150%');
  await page.locator('#speed').press('End');
  await page.locator('#wobble').press('End');
  await page.getByRole('button', { name: 'Play', exact:true }).click();
  await page.waitForFunction(() => document.getElementById('phase').valueAsNumber > 50);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Charcoal' }).click();
  await page.locator('#girth').press('End');
  assert.equal(await page.locator('#girthValue').textContent(), '140%');
  await page.locator('#tux').check();
  await page.getByText('Face view').click();
  await page.screenshot({ path: resolve(folder, 'eyes.png') });
  await page.getByText('Reset view').click();
  await save('controls');
  await page.locator('#size').press('End');
  await page.locator('#gear').check();
  await save('large');
  await page.getByRole('button', {name: 'Stand',exact:true}).click();
  assert.equal(await page.locator('#walkControls').isVisible(), false);
  await page.getByRole('button', {name: 'Run pose'}).click();
  await page.getByRole('button', {name: 'Walk',exact:true}).click();
  assert.equal(await page.locator('#walkControls').isVisible(), true);
  const [portrait] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save portrait' }).click(),
  ]);
  assert.equal(portrait.suggestedFilename(), 'capsule-kitty.png');
  assert.equal(await portrait.failure(), null);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
