import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import assert from 'node:assert/strict';

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || 'http://triangular-demo.localhost:4200',
  viewport: { width: 1600, height: 960 },
  browser: {
    channel: 'chrome',
    args: [
      '--use-angle=d3d11',
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
    ],
  },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1180, y: 490 },
  segments: [
    {
      id: 'hull',
      caption: '01   /   Exterior   ·   Three hull designs',
      narration:
        'The coast now sits inside a solid rotating shell. These designs change the panels, support rings, and service bays.',
    },
    {
      id: 'section',
      caption: '02   /   Cutaway   ·   Rotate the section',
      narration:
        'Cut it down the middle and move the section around the coast. This only changes the view. Everything inside keeps running.',
    },
    {
      id: 'walk',
      caption: '03   /   Walking on the coast',
      narration:
        'Here is the Ribcage walker on the curved ground. The feet use the same terrain as the rover.',
    },
    {
      id: 'roll',
      caption: '04   /   Runway 01   ·   Assisted takeoff',
      narration:
        'Now for the aircraft. The engine pushes it down a straight runway. The wheels, springs, and flexible wings are all simulated.',
    },
    {
      id: 'lift',
      caption: '05   /   Climb   ·   Moving frame',
      narration:
        'Ribcage handles spin and Coriolis. The air rotates with the habitat. Small simulated jets at the wingtips help keep the wings level.',
    },
    { id: 'approach', caption: '06   /   Approach', speed: 3 },
    {
      id: 'land',
      caption: '07   /   Touchdown   ·   Normal speed',
      narration:
        'Watch the landing gear take the load. The flight assist reduces lift after touchdown, and the brakes slow the wheels.',
    },
    { id: 'wait', caption: '08   /   Braking', speed: 4 },
    {
      id: 'end',
      caption: '09   /   Stopped on the strip',
      narration:
        'That is one assisted flight from rest to a stop. You can take the controls and try the same strip yourself.',
    },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto('/cylinder-coast?hull');
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({
      content:
        '.desk{margin-bottom:86px!important;zoom:.82} .capture-controls{display:none!important}',
    });
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole('button', { name, exact: true }));
    const until = (fn) =>
      page.waitForFunction(fn, undefined, { timeout: 125000 });
    await video.segment('hull', async () => {
      await video.hold(1300);
      await click('Industrial · 16 bays');
      await video.hold(1500);
      await click('Polar · 6 bays');
      await video.hold(1300);
    });
    await video.segment('section', async () => {
      await click('Cutaway');
      await video.hold(1600);
      const r = await page
        .getByRole('slider', { name: 'Section' })
        .boundingBox();
      await video.moveTo(r.x + 7, r.y + r.height / 2);
      await page.mouse.down();
      await video.moveTo(r.x + r.width * 0.53, r.y + r.height / 2);
      await page.mouse.up();
      await video.hold(1400);
    });
    await video.segment('walk', async () => {
      await click('Walk');
      await until(() => lab.actorView.actor.distance > 3);
      await click('Stop');
      await video.hold(800);
    });
    await video.segment('roll', async () => {
      await click('Fly plane');
      await until(() => lab.actorView.actor.speed > 25);
    });
    await video.segment('lift', async () => {
      await until(() => lab.actorView.actor.peak > 6);
      await click('Flat map');
      await until(() => lab.flat() === 1);
      await video.hold(700);
      await click('Cylinder');
      await until(() => lab.flat() === 0);
    });
    await video.segment('approach', async () => {
      await until(() => lab.actorView.actor.z > 855);
      await video.hold(350);
    });
    await video.segment('land', async () => {
      await until(() => lab.actorView.actor.touchdown > 0);
      await video.hold(2500);
    });
    await video.segment('wait', async () => {
      await until(() => lab.actorView.actor.stopped);
    });
    await video.segment('end', async () => {
      assert.ok(
        await page.evaluate(
          () =>
            !lab.error() &&
            lab.actorView.actor.rebound < 0.3 &&
            !lab.actorView.actor.outside,
        ),
      );
      await video.hold(1400);
    });
  },
});
