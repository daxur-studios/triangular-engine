import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

// Run once per scene, with SURFACE_CAMERA=planet for the Equal Earth pass.
const planet = process.env.SURFACE_CAMERA === 'planet';

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || 'http://triangular-demo.localhost:4200',
  viewport: { width: 1600, height: 960 },
  browser: { executablePath: process.env.CYLINDER_BROWSER_PATH, channel: process.env.CYLINDER_BROWSER_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1190, y: 465 },
  segments: planet ? [
    { id: 'out', caption: 'Cell planet  /  Equal Earth', narration: 'Watch the centre of the frame. The camera pulls back from the same patch of ground as the globe unfolds.' },
    { id: 'back', caption: 'Cell planet  /  Return', narration: 'The local horizon comes back as the map curls into a globe.' },
  ] : [
    { id: 'out', caption: 'Cylinder  /  River mouth', narration: 'Watch the shoreline above the cabin. The camera keeps the same angle while the cylinder unfolds.' },
    { id: 'back', caption: 'Cylinder  /  Moving seam', narration: 'Now the seam moves as we roll back up. We keep looking ahead over the water.' },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    if (planet) {
      await page.goto('/cell-planet-tsl?surfaceShot=1');
      await page.waitForFunction(() => {
        const el = document.querySelector('app-cell-planet-tsl-page');
        return el && (window.lab = window.ng?.getComponent(el))?.stats().triangles > 0 &&
          lab.drawCalls() > 0 && lab.surfaceShot && lab.orbit()?.orbitControls();
      }, undefined, { timeout: 90000 });
      await page.addStyleTag({ content: '.panel{zoom:.78;max-height:300px;overflow:hidden}' });
    } else {
      await page.goto('/cylinder-coast');
      await page.waitForFunction(() => {
        const el = document.querySelector('app-cylinder-coast');
        return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
      });
      await page.addStyleTag({ content: '.desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}' });
      await page.getByLabel('Habitat size').selectOption('0.25');
      await page.getByRole('button', { name: 'Boat', exact: true }).click();
      await page.getByRole('button', { name: 'Mouth', exact: true }).click();
      await page.waitForFunction(() => lab.actorView?.actor?.step > 100);
    }
  },
  async run({ page, video }) {
    // Drive the scene's actual morph controls, checking the rendered matrix on the next frame.
    const sweep = async reverse => page.evaluate(async ({ planet, reverse }) => {
      const lab = window.lab;
      const seam = planet ? 0 : lab.seam();
      const start = performance.now();
      let samples = 0;
      for (;;) {
        const t = Math.min(1, (performance.now() - start) / 4900);
        const blend = (1 - Math.cos(t * Math.PI)) / 2;
        const f = reverse ? 1 - blend : blend;
        if (planet) lab.morphProgress.set(f);
        else {
          lab.scrub(f);
          if (reverse) lab.seam.set((seam + 150 * blend) % 360);
        }
        await new Promise(requestAnimationFrame);
        const m = lab.engine.camera.matrixWorld.elements;
        let normal;
        if (planet) {
          const ground = lab.morphCamera.groundFrame(lab.shotAnchor, f);
          const target = lab.orbit().orbitControls().target;
          if (!(target.distanceTo(ground.position) < 0.01)) throw Error('Anchor lost');
          normal = ground.normal.toArray();
        } else {
          const phase = (lab.actorView.actor.station - lab.shift) / 3200;
          const a = (1 - f) * Math.atan2(Math.sin(phase), Math.cos(phase));
          normal = [0, Math.cos(a), -Math.sin(a)];
        }
        const dot = i => normal.reduce((sum, n, j) => sum + n * m[i + j], 0);
        if (!(Math.abs(dot(0)) < 1e-6 && dot(4) > 0)) throw Error('Horizon lost at ' + f + ': ' + dot(0));
        if (!planet) {
          // Project a ray parallel to the local water. Roll alone still passes a dive into map view.
          const projection = lab.engine.camera.projectionMatrix.elements;
          const row = (1 + projection[9] - projection[5] * dot(8) / dot(4)) / 2;
          if (!(Math.abs(row - 0.389) < 1 / lab.engine.renderer.domElement.clientHeight))
            throw Error('Boat horizon moved at ' + f + ': ' + row);
        }
        samples++;
        if (t === 1) break;
      }
      if (samples < 20) throw Error('Too few intermediate views');
    }, { planet, reverse });
    if (!planet) await page.keyboard.down('w');
    await video.segment('out', () => sweep(false));
    await video.segment('back', () => sweep(true));
    if (!planet) await page.keyboard.up('w');
  },
});
