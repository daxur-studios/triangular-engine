import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import { browser,start } from './preview.mjs';

const segments=[
  {id:'drive',ms:5000,narration:'The orange dot is our rover. Teal shows its collision tiles.'},
  {id:'handoff',ms:4500,narration:'Watch the handoff under the arch. Each section overlaps the last.'},
  {id:'reverse',ms:4500,narration:'Now we brake. The outlined section ahead gets discarded.'},
  {id:'return',ms:6000,narration:'With nearly half a second of delay, the rover still followed exactly the same path.'},
];
export default defineVideo({
  captureMode:'stepped',captureFps:30,viewport:{width:1280,height:720},
  pointer:{x:3,y:715},browser,audioProvider:kokoroNarration(),segments,
  async ready(page) {
    if (!process.env.ROVER_PKG) throw Error('Set ROVER_PKG to the physics pkg directory');
    await start(page,'rover-scene','rover-worker',process.env.ROVER_PKG);
    await page.evaluate(()=>window.begin());
  },
  async stepFrame(page,dt) { await page.evaluate(t=>window.show(t),dt); },
  async run({video}) {
    for (const {id,ms} of segments) await video.segment(id,()=>video.hold(ms));
  },
});
