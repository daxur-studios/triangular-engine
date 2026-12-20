import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || 'http://triangular-demo.localhost:4200',
  viewport: { width: 1600, height: 960 },
  browser: { channel: process.env.CYLINDER_BROWSER_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1190, y: 465 },
  segments: [
    { id: 'launch', caption: '01 / Thermal soaring', narration: 'The trainer launches under power, then shuts off its engine to glide.' },
    { id: 'core', caption: '02 / Rising air', narration: 'The teal core marks rising air. The amber ring shows the sinking air around it.' },
    { id: 'view', caption: '03 / Move the map cut', narration: 'Unfold the cylinder and move the seam. The wind stays fixed to the physical wall.' },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto('/cylinder-coast');
    await page.waitForFunction(() => {
      const el = document.querySelector('app-cylinder-coast');
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({ content: '.desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}' });
    await page.getByRole('button', { name: 'Fly plane', exact: true }).click();
    await page.getByRole('button', { name: 'Soar', exact: true }).click();
  },
  async run({ page, video }) {
    await video.segment('launch', async () => {
      await page.waitForFunction(() => lab.actorView?.actor?.flow && lab.actorView.actor.takeoff);
    });
    await video.segment('core', async () => {
      await page.waitForFunction(() => lab.actorView?.actor?.flow?.rise > 1, undefined, { timeout: 120000 });
    });
    await video.segment('view', async () => {
      await video.click(page.getByRole('button', { name: 'Flat map', exact: true }));
      await page.waitForFunction(() => lab.flat() === 1);
      const seam = page.getByRole('slider', { name: 'Seam' });
      await seam.fill('80');
    });
  },
});
