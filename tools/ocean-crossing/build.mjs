import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const {outputFiles} = await build({
  entryPoints:['tools/ocean-crossing/main.ts'],bundle:true,write:false,minify:true,
});
const doc = await readFile('tools/ocean-crossing/index.html','utf8');
await mkdir('artifacts/ocean-crossing',{recursive:true});
await writeFile('artifacts/ocean-crossing/Ocean.html',doc.replace('/*BUNDLE*/',()=>outputFiles[0].text));
