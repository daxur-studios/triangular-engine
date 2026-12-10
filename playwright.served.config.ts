import { defineConfig } from '@playwright/test';

/**
 * Scene specs against the demo app the owner already serves (daxur, http://triangular-demo.localhost:4200).
 * Unlike `playwright.config.ts` it never starts `ng serve`. Override the address with `TRI_DEMO_URL`.
 */
export default defineConfig({
  testDir: './tests/served',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/served' }]],
  outputDir: 'test-results/served',
  use: {
    baseURL: process.env['TRI_DEMO_URL'] ?? 'http://triangular-demo.localhost:4200',
    browserName: 'chromium',
    headless: true,
    viewport: { width: 960, height: 540 },
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
