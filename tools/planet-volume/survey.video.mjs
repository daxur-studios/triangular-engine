import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import { browser, start } from './preview.mjs';
import { durations } from './landscape.mjs';

const segments = [
  { id: 'planet', narration: 'This small planet has three hundred and eighty four connected tiles. Every tile is editable.' },
  { id: 'arch', narration: 'The arch and the shore are part of the same ground. The water marks sea level.' },
  { id: 'columns', narration: 'Here the rock narrows underneath the heavy caps.' },
  { id: 'volcano', narration: 'Below the crater, a tube opens into the side of the volcano.' },
  { id: 'canyon', narration: 'Look up at the canyon walls. They lean over the floor.' },
  { id: 'cave', narration: 'We can fly into the rock and look up through a skylight.' },
  { id: 'cut', narration: 'Watch this mesa. One cut changes four adjoining tiles. All four switch together.' },
  { id: 'exit', narration: 'Now we can fly straight through the new tunnel.' },
];

export default defineVideo({
  captureMode: 'stepped', captureFps: 30, viewport: { width: 1280, height: 720 },
  pointer: { x: 3, y: 715 }, browser, audioProvider: kokoroNarration(), segments,
  async ready(page) { await start(page); },
  async stepFrame(page, dt) { await page.evaluate(t => window.show(t), dt); },
  async run({ page, video }) {
    for (const [n, { id }] of segments.entries()) {
      await video.segment(id, async () => {
        await page.evaluate(i => window.setShot(i), n);
        await video.hold(durations[n]);
      });
    }
  },
});
