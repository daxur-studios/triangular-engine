import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

// Walkthrough of the Plan 106 `entries` demo.
// Run: npx --no-install stop-motion-ui run tools/scene-tests/presence-planet.video.mjs --out artifacts/videos/presence --json
const person = (page, name) => page.getByLabel('People').getByRole('button', { name });

export default defineVideo({
  baseURL: process.env.DEMO_URL ?? 'http://triangular-demo.localhost:4200',
  viewport: { width: 1440, height: 810 },
  pointer: { x: 900, y: 600 },
  browser: { channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] },
  audioProvider: kokoroNarration(),
  segments: [
    { id: 'intro', caption: 'Shared cursors, now on a round planet',
      narration: 'The cursors and signals from our partner pages are now shared parts any game can use. Here they are on a round planet.' },
    { id: 'far-side', caption: 'Pink is on the far side',
      narration: 'Pink is on the far side, so its cursor is just a dot. Click to follow, and the camera flies around the planet, not through it.' },
    { id: 'ship', caption: 'A cursor that stays on a moving ship',
      narration: 'Green points from a ship that never stops moving. The cursor stays fixed to it.' },
    { id: 'call', caption: 'Hold Q to signal',
      narration: 'Follow Blue, point at the ground, hold Q, and ask for help. Blue comes over.' },
    { id: 'free', caption: 'Drag to look around on your own',
      narration: 'Drag the view at any time to stop following. Next, a second game can use the same parts.' },
  ],
  async ready(page) {
    await page.goto('/presence-planet');
    await page.locator('presenceCursors button').first().waitFor({ state: 'attached', timeout: 60_000 });
    await page.waitForTimeout(2500);
  },
  async run({ page, video }) {
    await video.segment('intro', () => video.hold(3000));
    await video.segment('far-side', async () => {
      await video.hold(2500);
      await video.click(person(page, 'Pink'));
      await video.hold(4500);
    });
    await video.segment('ship', async () => {
      await video.click(person(page, 'Green'));
      await video.hold(5000);
    });
    await video.segment('call', async () => {
      await video.click(person(page, 'Blue'));
      await video.hold(3000);
      await page.mouse.move(820, 480, { steps: 20 });
      await page.keyboard.down('q');
      await page.mouse.move(905, 455, { steps: 20 });
      await video.hold(900);
      await page.keyboard.up('q');
      await video.hold(3000);
    });
    await video.segment('free', async () => {
      await page.mouse.move(800, 420, { steps: 10 });
      await page.mouse.down();
      await page.mouse.move(560, 460, { steps: 45 });
      await page.mouse.up();
      await video.hold(1500);
      await video.click(person(page, 'Whole planet'));
      await video.hold(3000);
    });
  },
});
