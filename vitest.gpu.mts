import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';
import defaults from './vitest.browser.mts';

export default mergeConfig(defaults, defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium' }],
      provider: playwright({
        launch: { args: [
          '--enable-unsafe-webgpu',
          '--enable-features=Vulkan,WebGPU',
          '--use-angle=d3d11',
          '--ignore-gpu-blocklist',
          '--enable-gpu',
        ] },
      }),
    },
  },
}));
