import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';

export default defineVideo({
  baseURL: 'http://triangular-demo.localhost:4200',
  viewport: { width: 1280, height: 720 },
  pointer: { x: 640, y: 360 },
  captureFps: 24,
  browser: {
    channel: 'chrome',
    args: ['--enable-unsafe-webgpu', '--use-angle=d3d11'],
  },
  audioProvider: kokoroNarration(),
  segments: [
    {
      id: 'earth-ground',
      caption: 'Earth 1× (6,371 km) · Ground (2 m) · 4×4 temporal reprojection',
      narration:
        'Here is our planetary volumetric cloud renderer on a full Earth-sized planet, standing two meters above the ocean with four-by-four temporal reprojection running around five to six milliseconds on WebGPU.',
    },
    {
      id: 'earth-cloud-deck',
      caption: 'Cloud Deck (7.8 km) · skimming sunlit cumulus tops',
      narration:
        'Jumping up to the cloud deck at seven point eight kilometers, we skim across sunlit cumulus formations with clear views down to the ocean below.',
    },
    {
      id: 'earth-high-altitude',
      caption: 'High Altitude (29 km) · curved cloud sea & horizon',
      narration:
        'At twenty-nine kilometers high, the cloud sea stretches out toward the curved planetary horizon without any float-thirty-two precision jitter.',
    },
    {
      id: 'earth-orbit',
      caption: 'Orbit (11,149 km) · synoptic fronts, continents & Rayleigh limb',
      narration:
        'From orbit at eleven thousand kilometers, the shader blends into synoptic planetary weather fronts with continents, a glowing Rayleigh limb, and a soft day-night terminator.',
    },
    {
      id: 'planet-scales',
      caption: 'Scaling seamlessly · Small (0.01×) → Medium (0.1×) → Earth (1×)',
      narration:
        'The same double-precision camera math scales smoothly from a tiny sixty-three kilometer planetoid, to a medium planet, all the way up to full Earth scale.',
    },
    {
      id: 'temporal-toggle',
      caption: 'Temporal reprojection · 2×2 vs 4×4 native 1× budget',
      narration:
        'Toggling between two-by-two and four-by-four temporal reprojection shows how spreading the raymarch across sixteen Bayer frames brings native resolution into a five millisecond game budget.',
    },
  ],
  async ready(page) {
    await page.goto('/planetary-clouds-poc');
    await page.waitForFunction(() => {
      const canvas = document.querySelector('scene canvas');
      const panel = document.querySelector('.metrics');
      return Boolean(canvas && canvas.width > 400 && panel && panel.textContent?.includes('WebGPU'));
    }, undefined, { timeout: 30_000 });
    // Let the 16-frame Bayer buffer and GPU timer settle cleanly before capture starts
    await page.waitForTimeout(1500);
  },
  async run({ page, video }) {
    await video.segment('earth-ground', async () => {
      await video.hold(1800);
    });

    await video.segment('earth-cloud-deck', async () => {
      await video.click(page.getByRole('button', { name: 'Cloud Deck', exact: true }));
      await video.hold(2200);
    });

    await video.segment('earth-high-altitude', async () => {
      await video.click(page.getByRole('button', { name: 'High Altitude', exact: true }));
      await video.hold(2200);
    });

    await video.segment('earth-orbit', async () => {
      await video.click(page.getByRole('button', { name: 'Orbit', exact: true }));
      await video.hold(2400);
    });

    await video.segment('planet-scales', async () => {
      await video.click(page.getByRole('button', { name: 'Small 0.01×', exact: true }));
      await video.hold(1600);
      await video.click(page.getByRole('button', { name: 'Med 0.1×', exact: true }));
      await video.hold(1600);
      await video.click(page.getByRole('button', { name: 'Earth 1×', exact: true }));
      await video.hold(1200);
    });

    await video.segment('temporal-toggle', async () => {
      await video.click(page.getByRole('button', { name: 'Ground (2 m)', exact: true }));
      await video.hold(1200);
      await video.click(page.getByRole('button', { name: '2×2 (4×)', exact: true }));
      await video.hold(1800);
      await video.click(page.getByRole('button', { name: '4×4 (16×)', exact: true }));
      await video.hold(2000);
    });
  },
});
