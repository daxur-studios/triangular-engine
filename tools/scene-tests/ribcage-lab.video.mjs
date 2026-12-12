import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

// App-owned recipe for the ribcage lab (ER 093). Run from the main checkout:
//   node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/ribcage-lab.video.mjs --out artifacts/videos/ribcage-lab --json
export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1440, height: 900 },
  pointer: { x: 900, y: 450 },
  browser: { channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=d3d11'] },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'intro', caption: 'ribcage in the engine · a two-stage rocket', narration: 'This is ribcage, a node and beam physics library, flying a two-stage rocket inside the triangular engine. The physics core runs as web assembly.' },
    { id: 'liftoff', caption: 'Liftoff · the side camera follows the craft', narration: 'At liftoff the demo kit side camera follows the rocket, so it stays framed as it climbs.' },
    { id: 'staging', caption: 'Staging at 400 metres', narration: 'At four hundred metres the stages separate. The spent stage falls away while the upper stage keeps burning.' },
    { id: 'spent', caption: 'Following the spent stage', narration: 'We can switch the camera to the spent stage and watch it fall back to the ground.' },
    { id: 'climb', caption: 'Back on the upper stage', narration: 'Back on the upper stage, its engine keeps burning and the craft climbs on through two thousand metres and beyond, with the velocity and thrust vectors drawn on it.' },
    { id: 'burnout', caption: 'Upper stage burnout', narration: 'Now the upper stage runs out of fuel. The flame goes out, the telemetry reads coast, and the craft carries on upward on its momentum.' },
  ],
  async ready(page) {
    await page.goto('/ribcage-lab');
    await page.waitForFunction(() => window.ribcageLab?.ready() === true && document.querySelector('scene canvas').height > 400, undefined, { timeout: 60_000 });
  },
  async run({ page, video }) {
    await video.segment('intro', async () => {
      // Pause first: the page keeps its paused flag across Restart, so the new flight waits on the pad.
      await page.evaluate(() => window.ribcageLab.pause(true));
      await video.click(page.getByRole('button', { name: 'Restart' }));
      await page.waitForFunction(() => window.ribcageLab.ready() === true, undefined, { timeout: 60_000 });
      await video.hold(7000);
    });
    await video.segment('liftoff', async () => {
      await video.click(page.getByRole('button', { name: 'Play' }));
      await video.hold(5000);
    });
    await video.segment('staging', async () => {
      await page.waitForFunction(() => window.ribcageLab.read().events.staged >= 0, undefined, { timeout: 120_000 });
      await video.hold(5000);
    });
    await video.segment('spent', async () => {
      await video.click(page.getByRole('button', { name: 'Follow spent stage' }));
      await video.hold(6000);
    });
    await video.segment('climb', async () => {
      await video.click(page.getByRole('button', { name: 'Follow upper' }));
      // The upper stage burns for about 25 s of real time; this segment covers it at 1x.
      await page.waitForFunction(() => window.ribcageLab.read().events.flameout[1] >= 0, undefined, { timeout: 180_000 });
    });
    await video.segment('burnout', async () => {
      await video.hold(6000);
      const state = await page.evaluate(() => window.ribcageLab.read());
      if (state.events.staged < 0 || state.events.flameout[1] < 0) throw new Error('Expected staging and upper-stage burnout');
      console.error(`Ribcage lab complete: ${JSON.stringify(state.events)}`);
    });
  },
});
