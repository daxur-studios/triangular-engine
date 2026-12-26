import { build } from 'esbuild';
import { resolve } from 'node:path';

export const browser = {
  executablePath: process.env.CHROME_BIN,
  args: ['--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu'],
};

// Isolated WebGPU origin. Only serve the demonstration and its worker.
export async function start(page, scene = 'scene', worker = 'generate') {
  const { outputFiles } = await build({
    entryPoints: { scene: 'tools/planet-volume/' + scene + '.mjs', worker: 'tools/planet-volume/' + worker + '.mjs' },
    alias: { 'triangular-engine': resolve('dist/triangular-engine') },
    write: false, outdir: 'artifacts/planet-volume', minify: true, bundle: true, format: 'esm',
    target: 'esnext', tsconfigRaw: { compilerOptions: {} },
  });
  const errors = [];
  page.on('pageerror', e => { console.error(e); errors.push(e.message); });
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    console.log(m.text().slice(0, 500));
  });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'https://planet.test') return route.abort();
    if (pathname === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><style>body{margin:0;background:#132634}canvas{display:block}</style><script type="module" src="/scene.js"></script>',
    });
    const file = outputFiles.find(f => f.path.replaceAll('\\', '/').endsWith(pathname === '/generate.js' ? '/worker.js' : pathname));
    return file ? route.fulfill({ contentType: 'text/javascript', body: file.text }) : route.abort();
  });
  await page.goto('https://planet.test/', { waitUntil: 'commit' });
  await page.waitForFunction(() => !!window.show, null, { timeout: 30000 });
  return errors;
}
