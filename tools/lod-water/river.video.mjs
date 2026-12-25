// Narrated tour of flowing water. Build first: node tools/lod-water/build.mjs <simulation-root>
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

/** Metres over the land from its middle, height, yaw and pitch, at the start and the end of a shot. */
const shots = {
  over: [[70, 66, 62, 0.75, -0.6], [-14, 24, 13, 0.55, -0.42]],
  mouth: [[58, 34, 9, 1.0, -0.3], [44, 24, 3.6, 0.95, -0.16]],
  drop: [[4, 14, 7.5, 0.75, -0.16], [2, 10, 6.4, 0.75, -0.14]],
  ride: [[-20, 13, 12.5, 0.5, -0.42], [-9, 13, 9, 0.7, -0.35]],
  storm: [[70, 26, 9, 1.05, -0.24], [62, 22, 7.5, 1.05, -0.22]],
  ring: [[66, 64, 58, 0.75, -0.5], [40, 230, 170, 0.1, -0.3]],
  out: [[40, 230, 170, 0.1, -0.3], [0, 1500, 330, 0, -0.03]],
  stylized: [[-16, 20, 12.5, 0.6, -0.38], [68, 58, 44, 0.8, -0.55]],
};

const play = (page, name, seconds, setup = '') =>
  page.evaluate(({ shot, seconds, setup }) => {
    const { lab } = window;
    if (setup) new Function('lab', setup)(lab);
    window.film = { shot, seconds, at: 0 };
    window.film.look = () => {
      const share = Math.min(1, window.film.at / seconds);
      const ease = share * share * (3 - 2 * share);
      lab.view(...shot[0].map((from, i) => from + (shot[1][i] - from) * ease));
    };
    window.film.look();
    lab.draw();
  }, { shot: shots[name], seconds, setup });

export default defineVideo({
  captureMode: 'stepped',
  viewport: { width: 1280, height: 720 },
  pointer: { x: 1270, y: 710 },
  browser: { channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  audioProvider: kokoroNarration(),
  async stepFrame(page, dtMs) {
    await page.evaluate(async (dt) => {
      const { lab, film } = window;
      if (lab.river) lab.river.advance(dt);
      else lab.water.time += dt;
      const target = window.sea ?? lab.water.waveHeightM;
      lab.water.waveHeightM += (target - lab.water.waveHeightM) * (1 - Math.exp(-dt * 1.2));
      film.at += dt;
      film.look();
      lab.draw();
      await lab.settled();
    }, dtMs / 1000);
  },
  segments: [
    { id: 'over', caption: 'One body of water, spring to sea',
      narration: 'This river runs from a spring, over a fall, through a lake, and out to sea. A physics simulation moves the water, and the new renderer draws it.' },
    { id: 'mouth', caption: 'Where the river meets the sea',
      narration: 'Here the two meet. The sea\'s waves fade as they come in, and the river\'s colour drifts out. There is no line between them.' },
    { id: 'drop', caption: 'Splashes',
      narration: 'Now some physics crates. They hit the lake, throw up water, and float on the same surface you see.' },
    { id: 'ride', caption: 'Carried by the current',
      narration: 'Drop them in the rapids, and the current carries them over the fall.' },
    { id: 'storm', caption: 'A storm at the river mouth',
      narration: 'In a storm the big waves push into the river mouth, and lose their height in the shallows.' },
    { id: 'habitat', caption: 'A habitat with real ends',
      narration: 'The same river works inside a spinning habitat. And the cylinder now has a real length. You can fly out through the open end, and look back in.' },
    { id: 'stylized', caption: 'The stylized look',
      narration: 'And here is the stylized look, on exactly the same moving water.' },
  ],
  async ready(page) {
    await page.goto(pathToFileURL('artifacts/lod-water/river.html').href);
    await page.waitForFunction(() => window.lab, undefined, { timeout: 60000 });
    await play(page, 'over', 9, `lab.world('plane'); lab.addRiver(); lab.water.waveHeightM = window.sea = 0.8;`);
  },
  async run({ page, video }) {
    await video.segment('over', () => video.hold(9500));
    await play(page, 'mouth', 9);
    await video.segment('mouth', () => video.hold(9000));
    await play(page, 'drop', 7.5, `for (let i = 0; i < 6; i++) lab.river.sim.drop(46 + 2.6 * i, 13 + 3.2 * i, 58 + 2.4 * (i % 3));`);
    await video.segment('drop', () => video.hold(7500));
    await play(page, 'ride', 7, `for (let i = 0; i < 5; i++) lab.river.sim.drop(13 + 2.4 * i, 13.5 + 1.2 * i, 54.5 + 1.1 * i);`);
    await video.segment('ride', () => video.hold(7500));
    await play(page, 'storm', 8, `window.sea = 3.2; lab.water.waveHeightM = 2.4;`);
    await video.segment('storm', () => video.hold(7500));
    await play(page, 'ring', 5, `lab.world('cylinder', 400, 1100); lab.addHull(); lab.addRiver(); lab.water.waveHeightM = window.sea = 0.8;`);
    await video.segment('habitat', async () => {
      await video.hold(5000);
      await play(page, 'out', 6.5);
      await video.hold(7200);
    });
    await play(page, 'stylized', 7, `lab.world('plane'); lab.addRiver(); lab.water.setLook('stylized'); lab.water.waveHeightM = window.sea = 0.8;`);
    await video.segment('stylized', () => video.hold(7000));
  },
});
