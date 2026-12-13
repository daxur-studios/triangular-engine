import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { emotions } from './reaction.ts';

const folder = resolve('artifacts/capsule-kitty');
const url = pathToFileURL(resolve(folder,'kitty.html')).href;
const browser = await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:800,height:660}});
  const errors = [];
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.voices = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      window.voices.push(this.buffer.duration);
      return start.apply(this,args);
    };
  });
  await page.goto(url+'?still');
  const tap = id => page.evaluate(id => document.getElementById(id).click(),id);
  await tap('face');
  for (const gear of [false,true]) {
    if (gear) await page.evaluate(() => {
      for (const id of ['gear','tux','muzzle']) document.getElementById(id).checked=true;
      document.getElementById('fur').value='#302d31';
      document.getElementById('girth').value=8;
      document.querySelector('aside').dispatchEvent(new Event('input'));
    });
    for (const id of emotions) {
      await tap(id);
      assert.deepEqual(errors,[]);
      assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true');
      await page.screenshot({path:resolve(folder,id+(gear ? '-helmet' : '')+'.png')});
    }
  }
  assert.equal(await page.evaluate(() => window.voices.length),2*(emotions.length-1));
  await page.goto(url+'?idle');
  assert.ok(await page.locator('#moods').evaluate(grid =>
    grid.scrollWidth<=grid.clientWidth && [...grid.children].every(btn=>btn.scrollWidth<=btn.clientWidth)));
  await page.locator('#curious').click();
  await page.locator('#curious').click();
  await page.locator('#sound').click();
  await page.locator('#sad').click();
  assert.equal(await page.evaluate(() => window.voices.length),2);
  await page.locator('#stretch').click();
  assert.equal(await page.locator('#neutral').getAttribute('aria-pressed'),'true');
  await page.locator('#mischievous').click();
  assert.equal(await page.locator('#seat').inputValue(),'0');
  await page.screenshot({path:resolve(folder,'reaction-controls.png')});
  await page.locator('#sound').click();
  await page.locator('#excited').click();
  assert.equal(await page.evaluate(() => window.voices.length),3);
  await page.locator('#loaf').click();
  assert.equal(await page.locator('#neutral').getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
