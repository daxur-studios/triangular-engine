// Bundles the worldgen TypeScript for Node, so the measurements run the shipped source with no browser.
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadWorldgen() {
  const dir = resolve('artifacts/geology/build');
  mkdirSync(dir, { recursive: true });
  const outfile = resolve(dir, 'worldgen.mjs');
  await build({ entryPoints: ['projects/triangular-engine/worldgen/public-api.ts'], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  const url = `${pathToFileURL(outfile).href}?${Date.now()}`;
  return { ...(await import(url)), url };
}
