import { kokoroNarration } from '../../../../tools/kokoro-narration.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const url = pathToFileURL(resolve('artifacts/capsule-kitty/kitty.html')).href;

// Clean shots of the actual viewer. Switch presets between shots without
// showing the control panel or simulating pointer input.
export async function shot(page, settings, ...views) {
  await page.evaluate(({settings,views}) => {
    for (const [key, value] of Object.entries(settings)) {
      document.getElementById(key)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
    }
    document.querySelector('aside').dispatchEvent(new Event('input'));
    // Apply the pose and camera together before recording the next frame.
    for (const view of views) document.getElementById(view).click();
  }, {settings,views});
  await page.waitForFunction(() => document.getElementById('play').textContent === 'Pause');
}

export const settings = {
  viewport: { width: 1000, height: 760 },
  captureFps: 30,
  pointer: { x: 998, y: 758 },
  browser: { channel: 'chrome', args: ['--use-angle=d3d11'] },
  audioProvider: kokoroNarration(),
};
