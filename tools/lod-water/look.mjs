// Stills for judging the look: node tools/lod-water/look.mjs <name> [view filter] [page options, e.g. stylized&webgl]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const [name = 'look', filter = '', hash = ''] = process.argv.slice(2);
const views = [];
for (const shape of ['sphere', 'cylinder', 'plane']) {
  const inside = shape === 'cylinder';
  const states = {
    calm: [0, 0, 3, 0, -0.08], swell: [0, 0, 3.5, 0, -0.1], storm: [0, 0, 7, 0.3, -0.1], sun: [0, 0, 6, -0.49, -0.12],
    down: [0, 0, 40, 0.2, -0.6], high: [0, 0, 600, 0, -0.35], split: [0, 0, 0, 0, 0.02], under: [0, 0, -3, 0, 0.12],
    orbit: [0, 0, inside ? 1150 : 9e6, 0, inside ? -0.5 : -1.45],
  };
  for (const [id, at] of Object.entries(states)) {
    views.push({ id: `${shape}-${id}`, shape, at, height: { calm: 0.35, storm: 5, split: 0.35 }[id] ?? 1.6 });
  }
}
const browser = await chromium.launch({
  channel: 'chrome', args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = new Set();
  page.on('pageerror', (e) => errors.add(e.message));
  // Chrome on Windows always warns that it ignores powerPreference; that is not a fault.
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference') && errors.add(m.text().slice(0, 900)));
  await page.goto(pathToFileURL('artifacts/lod-water/page.html').href + '#' + hash);
  await page.waitForFunction(() => window.lab, undefined, { timeout: 20000 }).catch(() => errors.add('The page did not start'));
  const look = hash.includes('stylized') ? 'stylized' : 'realistic';
  for (const v of views.filter((v) => v.id.match(filter))) {
    await page.evaluate(async ({ v, look }) => {
      if (window.current !== v.shape) window.lab.world(window.current = v.shape);
      const { water } = window.lab;
      water.setLook(look);
      water.waveHeightM = v.height;
      water.time = 21;
      if (v.id.endsWith('split')) v.at[2] = water.heightAt(window.lab.frameAt(0, 0, 0).elements.slice(12, 15)) + 0.02;
      window.lab.view(...v.at);
      window.lab.draw();
      await window.lab.settled();
    }, { v, look }).catch((e) => errors.add(e.message));
    await page.screenshot({ path: `artifacts/lod-water/${name}-${v.id}.jpg`, quality: 90 });
  }
  console.log([...errors].slice(0, 8).join('\n---\n') || 'no errors');
  process.exitCode = errors.size ? 1 : 0;
} finally {
  await browser.close();
}
