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
      id: 'earth-godrays',
      caption: 'Earth 1× (6,371 km) · Ground (2 m) · 3D crepuscular godrays (~4 ms)',
      narration:
        'Standing two meters above an Earth-sized ocean, world-space Beer-Lambert crepuscular godrays fan out from behind the broken backlit cumulus clouds at around four milliseconds on WebGPU.',
    },
    {
      id: 'godray-ab',
      caption: '3D Godrays A/B · off vs. boosted radial shafts',
      narration:
        'Turning the godrays slider down to zero and then boosting it up makes the radial light shafts and dark cloud shadow lanes immediately clear.',
    },
    {
      id: 'earth-cloud-deck',
      caption: 'Cloud Deck (7.8 km) · skimming sunlit cumulus towers',
      narration:
        'Climbing up to the cloud deck at seven point eight kilometers, we skim past sunlit cumulus formations above the ocean.',
    },
    {
      id: 'earth-orbit',
      caption: 'Orbit (11,149 km) · synoptic weather, continents & Rayleigh limb',
      narration:
        'From orbit at eleven thousand kilometers, the renderer blends cleanly into synoptic planetary weather fronts with continents and a glowing Rayleigh limb.',
    },
  ],
  async ready(page) {
    await page.goto('/planetary-clouds-poc');
    await page.waitForFunction(() => {
      const canvas = document.querySelector('scene canvas');
      const panel = document.querySelector('.metrics');
      return Boolean(canvas && canvas.width > 400 && panel && panel.textContent?.includes('WebGPU'));
    }, undefined, { timeout: 30_000 });
    await page.waitForTimeout(1500);
  },
  async run({ page, video }) {
    await video.segment('earth-godrays', async () => {
      await video.hold(2200);
    });

    await video.segment('godray-ab', async () => {
      // Smoothly set 3D Godrays to 0 then 2.0 via the slider so the viewer sees a clean A/B comparison
      const slider = page.locator('label', { hasText: '3D Godrays' }).locator('input[type="range"]');
      await slider.fill('0');
      await slider.dispatchEvent('input');
      await video.hold(1800);
      await slider.fill('2.0');
      await slider.dispatchEvent('input');
      await video.hold(2400);
    });

    await video.segment('earth-cloud-deck', async () => {
      await video.click(page.getByRole('button', { name: 'Cloud Deck', exact: true }));
      await video.hold(2000);
    });

    await video.segment('earth-orbit', async () => {
      await video.click(page.getByRole('button', { name: 'Orbit', exact: true }));
      await video.hold(2200);
    });
  },
});
