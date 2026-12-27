import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browser, start } from './preview.mjs';

const chrome = await chromium.launch(browser);
try {
  const page = await chrome.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = await start(page);
  console.log('Adapter', await page.evaluate(async () => (await navigator.gpu.requestAdapter()).info.vendor));
  const data = await page.evaluate(() => window.measure());
  for (const [key, samples] of Object.entries(data)) {
    samples.sort((a, b) => a - b);
    const percentile = q => samples[Math.ceil(q * samples.length) - 1].toFixed(2);
    console.log(key, samples.length, 'median / p95 / worst (ms)', percentile(0.5), percentile(0.95), percentile(1));
  }
  assert.deepEqual(errors, []);
} finally {
  await chrome.close();
}
