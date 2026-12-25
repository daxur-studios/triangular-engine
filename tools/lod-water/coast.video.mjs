// Narrated tour of beaches, dry spaces and wakes. Build first: node tools/lod-water/build.mjs <simulation-root>
import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { pathToFileURL } from 'node:url';
import { kokoroNarration } from '../kokoro-narration.mjs';

/** Metres over the land from its middle, height, yaw and pitch, at the start and the end of a shot. */
const shots = {
  over: [[62, 78, 46, 0.85, -0.55], [44, 40, 14, 0.7, -0.35]],
  wash: [[40, 26, 3.4, 0.45, -0.2], [37, 20, 2.8, 0.35, -0.18]],
  storm: [[48, 24, 7, 1.25, -0.2], [46, 20, 6, 1.2, -0.18]],
  tunnel: [[-72, 12, -3.4, 0, 0], [-72, 0, -3.4, 0.5, 0.12]],
  gate: [[28, 20, 8.6, 0.75, -0.42], [30, 20, 8.2, 0.8, -0.4]],
  crates: [[-3, 5, 7.6, 0.8, -0.5], [-5, 3, 7, 0.8, -0.5]],
  stylized: [[60, 74, 40, 0.85, -0.52], [44, 34, 9, 0.6, -0.28]],
  // These follow the boat: metres behind it, to its side and above the sea, then pitch.
  board: [[1.5, 0, 2.9, -0.72], [2.2, 0, 3.2, -0.5]],
  chase: [[13, 3, 5, -0.28], [24, 2, 26, -0.9]],
};

const play = (page, name, seconds, setup = '') =>
  page.evaluate(({ name, shot, seconds, setup }) => {
    const { lab } = window;
    if (setup) new Function('lab', setup)(lab);
    const follow = name === 'board' || name === 'chase';
    const film = (window.film = { seconds, at: 0 });
    film.look = () => {
      const share = Math.min(1, film.at / seconds);
      const ease = share * share * (3 - 2 * share);
      const [a, b, c, d, e] = shot[0].map((from, i) => from + (shot[1][i] - from) * ease);
      if (!follow) return lab.view(a, b, c, d, e);
      const m = lab.coast.boat.matrix.elements;
      const [x, z] = lab.coast.where();
      const size = Math.hypot(m[8], m[10]);
      const [fx, fz] = [m[8] / size, m[10] / size];
      lab.view(x - fx * a + fz * b, z - fz * a - fx * b, c, Math.atan2(-fx, -fz), d);
    };
    film.look();
    lab.draw();
  }, { name, shot: shots[name], seconds, setup });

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
      else lab.advance(dt);
      const target = window.sea ?? lab.water.waveHeightM;
      lab.water.waveHeightM += (target - lab.water.waveHeightM) * (1 - Math.exp(-dt * 1.2));
      film.at += dt;
      film.look();
      lab.draw();
      await lab.settled();
    }, dtMs / 1000);
  },
  segments: [
    { id: 'over', caption: 'Waves turn to face the beach',
      narration: 'The sea now breaks on beaches. Waves slow down in the shallows, turn to face the sand, and wrap around the island.' },
    { id: 'wash', caption: 'Foam that stays, sand that stays wet',
      narration: 'Each wave leaves foam behind that slowly thins out. The water runs up the beach, slides back, and leaves the sand wet.' },
    { id: 'storm', caption: 'The same beach in a storm',
      narration: 'In a storm the breakers grow, start further out, and climb higher up the beach.' },
    { id: 'board', caption: 'A dry boat',
      narration: 'This boat floats lower than the waves around it, and the sea stays out of the hull.' },
    { id: 'chase', caption: 'Wakes',
      narration: 'It also pushes the water aside now. Waves and foam spread out behind it.' },
    { id: 'tunnel', caption: 'A dry tunnel under the sea',
      narration: 'Under water, this tunnel is dry too. You look out through the glass at the sea around you.' },
    { id: 'gate', caption: 'Holding back a river',
      narration: 'Objects can hold back the river as well. A gate drops, the water backs up behind it, and then we let it go.' },
    { id: 'crates', caption: 'Crates leave ripples',
      narration: 'Floating crates make their own ripples as they drift.' },
    { id: 'stylized', caption: 'The stylized look',
      narration: 'And here is the same beach in the stylized look.' },
  ],
  async ready(page) {
    await page.goto(pathToFileURL('artifacts/lod-water/river.html').href);
    await page.waitForFunction(() => window.lab, undefined, { timeout: 60000 });
    await play(page, 'over', 9, `lab.world('plane'); lab.addCoast(); lab.water.waveHeightM = window.sea = 1.4;`);
  },
  async run({ page, video }) {
    await video.segment('over', () => video.hold(9000));
    await play(page, 'wash', 11);
    await video.segment('wash', () => video.hold(11000));
    await play(page, 'storm', 8, `window.sea = 3.5; lab.water.waveHeightM = 3;`);
    await video.segment('storm', () => video.hold(8000));
    await play(page, 'board', 6.5, `lab.water.waveHeightM = window.sea = 0.8;`);
    await video.segment('board', () => video.hold(6500));
    await play(page, 'chase', 8);
    await video.segment('chase', () => video.hold(8000));
    await play(page, 'tunnel', 7.5);
    await video.segment('tunnel', () => video.hold(7500));
    await play(page, 'gate', 13, `lab.world('plane'); lab.addRiver(); lab.water.waveHeightM = window.sea = 0.8;`);
    await video.segment('gate', async () => {
      await video.hold(1200);
      await page.evaluate(() => { window.lab.river.gateDown = true; });
      await video.hold(8300);
      await page.evaluate(() => { window.lab.river.gateDown = false; });
      await video.hold(4500);
    });
    await play(page, 'crates', 5.5, `for (let i = 0; i < 4; i++) lab.river.sim.drop(48 + 3 * i, 8 + 0.8 * i, 58 + 2 * i);`);
    await video.segment('crates', () => video.hold(5500));
    await play(page, 'stylized', 7, `lab.world('plane'); lab.addCoast(); lab.water.setLook('stylized'); lab.water.waveHeightM = window.sea = 1.6;`);
    await video.segment('stylized', () => video.hold(7000));
  },
});
