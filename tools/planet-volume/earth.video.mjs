import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import { browser, start } from './preview.mjs';
import { durations } from './flight.mjs';

const segments = [
  { id:'orbit', narration:'This planet is the size of Earth. As we descend, the ground divides into smaller tiles.' },
  { id:'arch', narration:'Look under the arch. Its ceiling and the ground share one surface.' },
  { id:'detail', narration:'From above, watch the gold tiles follow the flight path. Distant tiles stay coarse.' },
  { id:'cut', narration:'Two faces of the planet meet here. One cut opens both sides.' },
  { id:'cross', narration:'Watch the ceiling as we cross that boundary inside the new tunnel.' },
  { id:'pole', narration:'At the north pole, the same system opens a cave to the sky.' },
];

export default defineVideo({
  captureMode:'stepped', captureFps:30, viewport:{width:1280,height:720},
  pointer:{x:3,y:715}, browser, audioProvider:kokoroNarration(), segments,
  async ready(page) { await start(page,'earth-scene','earth-worker'); },
  async stepFrame(page,dt) { await page.evaluate(t=>window.show(t),dt); },
  async run({page,video}) {
    for (const [i,{id}] of segments.entries()) {
      await video.segment(id,async()=>{
        await page.evaluate(n=>window.setShot(n),i);
        await video.hold(durations[i]);
      });
    }
  },
});
