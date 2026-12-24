// Bundles the bare test page into artifacts/lod-water/page.html. No server needed.
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';

const { outputFiles } = await build({
  entryPoints: ['tools/lod-water/main.ts'], bundle: true, write: false, minify: true, format: 'esm', target: 'es2022',
});
await mkdir('artifacts/lod-water', { recursive: true });
await writeFile('artifacts/lod-water/page.html', `<!doctype html><meta charset="utf-8"><title>LOD water test page</title>
<style>html,body{margin:0;height:100%;background:#000}canvas{display:block}</style>
<script type="module">${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
await writeFile('artifacts/lod-water/tsconfig.json', JSON.stringify({
  extends: '../../tsconfig.json',
  compilerOptions: { noEmit: true, skipLibCheck: true, types: [] },
  files: ['../../projects/triangular-engine/lod-water/public-api.ts', '../../projects/demo-app/src/app/pages/lod-water/lod-water-page.component.ts', '../../tools/lod-water/main.ts'],
}));
