// Narrated tour of /lod-water. Set LOD_WATER_URL to record another checkout's demo app.
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  captureMode: 'stepped',
  async stepFrame(page, dtMs) {
    await page.evaluate((dt) => globalThis.__triangularSteppedCapture.step(dt), dtMs);
  },
  baseURL: process.env.LOD_WATER_URL ?? 'http://triangular-demo.localhost:4200',
  viewport: { width: 1280, height: 720 },
  pointer: { x: 640, y: 420 },
  browser: { channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'planet', caption: 'Open water on an Earth-sized planet',
      narration: 'This is the new open ocean, on a planet the size of Earth. The raft floats on the same waves you see.' },
    { id: 'storm', caption: 'Swell to storm',
      narration: 'The sea can build into a storm. Crests sharpen, whitecaps appear, and the raft has a harder time.' },
    { id: 'under', caption: 'Through the surface',
      narration: 'Back to a gentle swell, and down through the surface. Water takes the colour out of things with distance.' },
    { id: 'orbit', caption: 'Up to orbit',
      narration: 'Now all the way up. The same water carries on to orbit, with no switch to another model.' },
    { id: 'habitat', caption: 'Inside a spinning habitat',
      narration: 'Here it is inside a spinning habitat. The sea climbs the walls and meets itself overhead.' },
    { id: 'stylized', caption: 'The stylized look',
      narration: 'And this is the stylized look. Flatter colour, bolder foam, and exactly the same waves.' },
  ],
  async ready(page) {
    await page.goto('/lod-water?capture=1');
    await page.waitForFunction(() => globalThis.__triangularSteppedCapture && document.querySelector('scene canvas')?.height > 400,
      undefined, { timeout: 60000 });
    await page.addStyleTag({ content: '.capture-controls, engine-stats { display: none !important }' });
    // Let the shaders compile before the first captured frame.
    await page.waitForTimeout(4000);
    await page.evaluate(() => globalThis.__triangularSteppedCapture.begin());
  },
  async run({ page, video }) {
    const click = (name) => video.click(page.getByRole('button', { name, exact: true }));
    await video.segment('planet', async () => { await video.hold(6800); });
    await video.segment('storm', async () => { await click('Storm'); await video.hold(3600); await click('Drone'); await video.hold(3600); });
    await video.segment('under', async () => { await click('Swell'); await video.hold(1200); await click('Under'); await video.hold(5000); });
    await video.segment('orbit', async () => { await click('Orbit'); await video.hold(6500); });
    await video.segment('habitat', async () => { await click('Habitat'); await video.hold(2600); await click('Drone'); await video.hold(3600); });
    await video.segment('stylized', async () => { await click('Deck'); await click('Stylized'); await video.hold(2600); await click('Storm'); await video.hold(3800); });
  },
});
