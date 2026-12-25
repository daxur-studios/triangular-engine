// Bundles the worldgen TypeScript for Node, so the measurements run the shipped source with no browser.
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Give each program that may run at the same time its own `name`, so one never reads another's half-written bundle. */
export async function loadWorldgen(name = 'worldgen') {
  const dir = resolve('artifacts/geology/build');
  mkdirSync(dir, { recursive: true });
  const outfile = resolve(dir, `${name}.mjs`);
  await build({ entryPoints: ['projects/triangular-engine/worldgen/public-api.ts'], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  const url = `${pathToFileURL(outfile).href}?${Date.now()}`;
  return { ...(await import(url)), url };
}
