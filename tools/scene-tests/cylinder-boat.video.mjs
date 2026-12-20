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
    { id: 'lake', caption: '01 / Still water', narration: 'This boat has no motor. On the lake it floats with twenty two centimetres of hull below the surface.' },
    { id: 'river', caption: '02 / River current', narration: 'Now we launch on the river. The current builds first. Water pushing on the hull carries the boat past the posts.' },
    { id: 'map', caption: '03 / Same boat, new view', narration: 'Unfold the wall and move the cut. The boat keeps drifting in the spinning frame.' },
    { id: 'coast', caption: '04 / Cut the flow', narration: 'With the supply off, the river slows. The boat coasts on its own momentum.' },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto('/cylinder-coast');
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({ content: '.desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}' });
    await page.getByRole('button', { name: 'Boat', exact: true }).click();
    await page.waitForFunction(() => lab.actorView?.actor?.step > 120);
  },
  async run({ page, video }) {
    const click = name => video.click(page.getByRole('button', {name, exact:true}));
    const wait = async steps => {
      const target = await page.evaluate(n => lab.actorView.actor.step + n, steps);
      await page.waitForFunction(n => lab.actorView.actor.step >= n, target);
    };
    await video.segment('lake', async () => {
      await wait(290);
      await page.waitForFunction(() => Math.abs(lab.actorView.actor.immersion - .22) < .01);
    });
    await video.segment('river', async () => {
      await click('River');
      await page.waitForFunction(() => lab.actorView.actor.distance > 6);
    });
    await video.segment('map', async () => {
      await click('Flat map');
      await page.waitForFunction(() => lab.flat() === 1);
      await click('Cut here');
      await wait(65);
      await click('Center here');
      await wait(70);
    });
    await video.segment('coast', async () => {
      await click('Cylinder');
      await click('Cut flow');
      await page.waitForFunction(() => lab.flat() === 0 && lab.actorView.actor.current < .25);
      await page.waitForFunction(() => lab.actorView.actor.speed > lab.actorView.actor.current);
    });
  },
});
