// Bundles the bare test page into artifacts/lod-water/page.html. No server needed.
// The river needs a flow simulation: node tools/lod-water/build.mjs <simulation-root> [flow.wasm]
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [root, flow = 'artifacts/lod-water/sim/flow_water.wasm'] = process.argv.slice(2);
const folder = resolve('tools/lod-water');
const { outputFiles } = await build({
  ...(root
    ? {
        stdin: {
          contents: `import { connect } from './sim.ts';
            import core from 'core-binary';
            import flowing from 'flow-binary';
            connect(core, flowing).then((factory) => { window.riverSim = factory; return import('./main.ts'); });`,
          resolveDir: folder,
        },
        alias: {
          '@sim': resolve(root, 'src'),
          'core-binary': resolve(root, 'target/wasm32-unknown-unknown/release/beam_core.wasm'),
          'flow-binary': resolve(flow),
        },
        loader: { '.wasm': 'binary' },
      }
    : { entryPoints: [`${folder}/main.ts`] }),
  bundle: true, write: false, minify: true, format: 'esm', target: 'es2022',
});
await mkdir('artifacts/lod-water', { recursive: true });
await writeFile(`artifacts/lod-water/${root ? 'river' : 'page'}.html`, `<!doctype html><meta charset="utf-8"><title>LOD water test page</title>
<style>html,body{margin:0;height:100%;background:#000}canvas{display:block}</style>
<script type="module">${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
await writeFile('artifacts/lod-water/tsconfig.json', JSON.stringify({
  extends: '../../tsconfig.json',
  compilerOptions: { noEmit: true, skipLibCheck: true, types: [] },
  files: ['../../projects/triangular-engine/lod-water/public-api.ts', '../../projects/demo-app/src/app/pages/lod-water/lod-water-page.component.ts', '../../tools/lod-water/main.ts'],
}));
