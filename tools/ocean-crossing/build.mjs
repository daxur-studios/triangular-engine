import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=process.argv[2];
const shore=process.argv.includes('--shore');
const out='artifacts/ocean-crossing/';
const folder='tools/ocean-crossing/';
const source=root && resolve(root,'src');
const binary=root && resolve(root,'target/wasm32-unknown-unknown/release/beam_core.wasm');
const {outputFiles} = await build({
  ...(root ? {
    stdin:{contents:shore ? `import {surf} from './surf.ts';
      window.surfFactory=surf; import('./main.ts');` : `import {connect} from './physics.ts';
      import bytes from 'core-binary';
      connect(bytes).then(factory=>{window.waveFactory=factory; return import('./main.ts');});`,
      resolveDir:resolve(folder)},
    alias:{'@sim':source,'core-binary':binary},loader:{'.wasm':'binary'},
  } : {entryPoints:[folder+'main.ts']}),bundle:true,write:false,minify:true,
});
const doc = await readFile('tools/ocean-crossing/index.html','utf8');
await mkdir('artifacts/ocean-crossing',{recursive:true});
await writeFile(out+(shore?'OceanShore':root?'OceanWaves':'Ocean')+'.html',doc.replace('/*BUNDLE*/',()=>outputFiles[0].text));
if(root) await writeFile(out+'waves-tsconfig.json',JSON.stringify({
  compilerOptions:{strict:true,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,
    module:'esnext',moduleResolution:'bundler',target:'es2022',paths:{'@sim/*':[source+'/*']}},
  include:['../../tools/ocean-crossing/*.ts'],
}));
