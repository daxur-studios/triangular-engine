import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || 'http://triangular-demo.localhost:4200',
  viewport: { width: 1600, height: 960 },
  browser: { executablePath: process.env.CYLINDER_BROWSER_PATH, channel: process.env.CYLINDER_BROWSER_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1190, y: 465 },
  segments: [
    { id: 'flow', caption: '01 / River • neutral', narration: 'The current follows this channel. In neutral, the river starts carrying the boat downstream.' },
    { id: 'drive', caption: '02 / River mouth • W', narration: 'Let’s start closer to the lake. I’m holding W to drive through the mouth. Watch the flow reading as the river opens out.' },
    { id: 'map', caption: '03 / Moving the cut', narration: 'The camera follows the local surface. We can flatten the cylinder and move the cut without disturbing the boat.' },
    { id: 'lake', caption: '04 / Open lake', narration: 'Here the water is still. When I let go, drag slows the boat down.' },
    { id: 'bank', caption: '05 / Port turn • W + A', narration: 'Back at the mouth, I’ll turn left towards the bank. The motors ease off in shallow water. The hull touches the bottom and comes to a stop.' },
    { id: 'reverse', caption: '06 / Backing off • S', narration: 'Now reverse. Watch the clearance rise as the bow comes free.' },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto('/cylinder-coast');
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({ content: '.desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}' });
    await page.getByLabel('Habitat size').selectOption('0.25');
    await page.getByRole('button', { name: 'Boat', exact: true }).click();
    await page.getByRole('button', { name: 'River', exact: true }).click();
    await page.waitForFunction(() => lab.actorView?.actor?.step > 120);
  },
  async run({ page, video }) {
    const click = name => video.click(page.getByRole('button', {name, exact:true}));
    const wait = async steps => {
      const target = await page.evaluate(n => lab.actorView.actor.step + n, steps);
      await page.waitForFunction(n => lab.actorView.actor.step >= n, target);
    };
    await video.segment('flow', async () => {
      await page.waitForFunction(() => lab.actorView.actor.distance > 3);
    });
    await video.segment('drive', async () => {
      await click('Mouth');
      await page.keyboard.down('w');
      await page.waitForFunction(() => lab.actorView.actor.axial > 7600);
    });
    await video.segment('map', async () => {
      await click('Flat map');
      await page.waitForFunction(() => lab.flat() === 1);
      await click('Cut here');
      await wait(50);
      await click('Center here');
      await wait(40);
    });
    await video.segment('lake', async () => {
      await click('Cylinder');
      await page.waitForFunction(() => lab.actorView.actor.axial > 7960 && !lab.actorView.actor.current);
      await page.keyboard.up('w');
      await page.waitForFunction(() => lab.flat() === 0 && lab.actorView.actor.speed < 3);
    });
    await video.segment('bank', async () => {
      await click('Mouth');
      await page.keyboard.down('w');
      await page.keyboard.down('a');
      await page.waitForFunction(() => lab.actorView.actor.heading > 2.16);
      await page.keyboard.up('a');
      await page.waitForFunction(() => lab.actorView.actor.clearance < .04 && lab.actorView.actor.speed < .1);
      await page.keyboard.up('w');
      await wait(50);
    });
    await video.segment('reverse', async () => {
      await page.keyboard.down('s');
      await page.waitForFunction(() => lab.actorView.actor.clearance > 1.5 && lab.actorView.actor.speed > 3);
      await page.keyboard.up('s');
      await wait(65);
    });
  },
});
