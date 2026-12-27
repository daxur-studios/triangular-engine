import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import { browser, start } from './preview.mjs';
import { durations } from './flight.mjs';

const segments = [
  { id:'instant', shot:6, narration:'Watch the arch. The old detail switch happens all at once.' },
  { id:'blend', shot:7, narration:'Same camera, ten times slower. Now the new outline fades in.' },
  { id:'orbit', shot:0, narration:'Back at normal speed, we descend from orbit. One reusable buffer holds the visible ground.' },
  { id:'arch', shot:1, narration:'Look at the rim as the finer triangles arrive.' },
  { id:'detail', shot:2, narration:'Here the camera stays overhead. Gold shows the finest tiles following a moving target.' },
  { id:'cut', shot:3, narration:'Digging skips the fade. Both sides of the tunnel open together.' },
  { id:'cross', shot:4, narration:'The ceiling crosses a planet face boundary, with different levels of detail on either side.' },
];

export default defineVideo({
  captureMode:'stepped', captureFps:30, viewport:{width:1280,height:720},
  pointer:{x:3,y:715}, browser, audioProvider:kokoroNarration(), segments,
  async ready(page) { await start(page,'earth-scene','earth-worker'); },
  async stepFrame(page,dt) { await page.evaluate(t=>window.show(t),dt); },
  async run({page,video}) {
    for (const {id,shot} of segments) {
      await video.segment(id,async()=>{
        await page.evaluate(n=>window.setShot(n),shot);
        await video.hold(durations[shot]);
      });
    }
  },
});
