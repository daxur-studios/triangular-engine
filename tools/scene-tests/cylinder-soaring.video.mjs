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
    { id: 'launch', caption: '01 / Thermal soaring', narration: 'The trainer has launched. Watch the engine cut out as it starts to glide.' },
    { id: 'core', caption: '02 / Rising air', narration: 'Inside the teal ring, rising air lifts the plane with the engine off.' },
    { id: 'view', caption: '03 / Move the map cut', narration: 'The map unfolds and the seam moves. The updraft stays over the runway.' },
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
    await page.waitForFunction(() => lab.actorView?.actor?.exercise === 'Soar'
      && lab.actorView.actor.z > 550, undefined, { timeout: 120000 });
  },
  async run({ page, video }) {
    await video.segment('launch', async () => {
      await page.waitForFunction(() => lab.actorView.actor.flow && !lab.actorView.actor.delivered
        && lab.actorView.actor.z > 960);
    });
    await video.segment('core', async () => {
      await page.waitForFunction(() => lab.actorView.actor.flow.rise > 1);
      const entry = await page.evaluate(() => lab.actorView.actor.altitude);
      await page.waitForFunction(h => lab.actorView.actor.altitude > h + 6 && !lab.actorView.actor.delivered, entry);
    });
    await video.segment('view', async () => {
      await video.click(page.getByRole('button', { name: 'Flat map', exact: true }));
      await page.waitForFunction(() => lab.flat() === 1);
      const seam = page.getByRole('slider', { name: 'Seam' });
      for (const cut of [20, 40, 60, 80]) {
        await seam.fill(String(cut));
        await page.waitForFunction(value => lab.seam() === value, cut);
      }
      await page.waitForFunction(() => lab.actorView.actor.z > 1370 && !lab.actorView.actor.broken);
    });
  },
});
