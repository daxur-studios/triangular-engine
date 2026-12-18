import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import assert from 'node:assert/strict';

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || 'http://triangular-demo.localhost:4200',
  viewport: { width: 1600, height: 960 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  segments: [
    { id:'start', caption:'01   /   Circumferential runway',
      narration:'This trainer takes off along the cylinder. The lap uses an assisted lift controller and Ribcage contact physics.' },
    { id:'circle', caption:'02   /   Full lap   ·   15 extra physics steps per frame',
      narration:'We follow the same aircraft around the inside. The flight is sped up for this demonstration.' },
    { id:'map', caption:'03   /   Moving seam and projection',
      narration:'The map unfolds and the seam moves. The aircraft stays in the spinning habitat throughout.' },
    { id:'approach', caption:'04   /   Return to runway',
      narration:'The trainer descends toward the runway it departed from.' },
    { id:'stop', caption:'05   /   Touchdown and braking',
      narration:'The wheels touch down. Brake assistance counters the spin on the flat runway and brings the aircraft to rest.' },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto('/cylinder-coast?hull');
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({content:'.desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}'});
    await page.getByRole('button', {name:'Fly plane', exact:true}).click();
    await page.getByRole('button', {name:'Fly lap', exact:true}).waitFor();
  },
  async run({page, video}) {
    const until = fn => page.waitForFunction(fn, undefined, {timeout:600000});
    await video.segment('start', async () => {
      await video.click(page.getByRole('button', {name:'Fly lap', exact:true}));
      await until(() => lab.actorView.actor.step > 1400);
    });
    await page.evaluate(() => {
      const a = lab.actorView.actor;
      let n = 0;
      const sub = lab.engine.renderComplete$.subscribe(() => {
        if (a.stopped || a.paused || a.broken) { sub.unsubscribe(); return; }
        for (let i=0; i<15 && !a.stopped && !a.paused; i++) a.advance(lab.flight.omega);
        n++;
        lab.scrub((1-Math.cos(n*2*Math.PI/240))/2);
        lab.seam.set((n*360/197)%360);
      });
    });
    await video.segment('circle', () => until(() => lab.actorView.actor.lapDistance / lab.actorView.actor.ground.circumference > .25));
    await video.segment('map', () => until(() => lab.actorView.actor.lapDistance / lab.actorView.actor.ground.circumference > .65));
    await video.segment('approach', () => until(() => !!lab.actorView.actor.touchdown));
    await video.segment('stop', async () => {
      await until(() => lab.actorView.actor.stopped);
      assert.ok(await page.evaluate(() => !lab.actorView.actor.broken));
      await page.evaluate(() => { lab.scrub(0); lab.seam.set(0); });
      await video.hold(1500);
    });
  },
});
