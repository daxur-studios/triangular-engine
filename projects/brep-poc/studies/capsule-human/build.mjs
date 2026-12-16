import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { OcctKernel } from 'occt-wasm';
import { getBounds, getFaces, isValidSolid, mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import { parts } from './parts.ts';

const out = resolve('artifacts/capsule-human');
const here = fileURLToPath(new URL('.', import.meta.url));
await mkdir(out, { recursive: true });
const cache = resolve(out, 'parts.json');
if (!process.argv.includes('--preview-only')) {
  registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(await OcctKernel.init()));
  const solids = {};
  for (const [key, make] of Object.entries(parts))
    withScope((scope) => {
      const shape = scope.register(make());
      assert.ok(isValidSolid(shape), key);
      const faces = getFaces(shape);
      faces.forEach((face) => scope.register(face));
      assert.equal(faces.length, 1, key);
      const bounds = getBounds(shape);
      const { vertices, normals, triangles } = mesh(shape, { tolerance: 0.14, angularTolerance: 0.16 });
      assert.ok(triangles.length && normals.length === vertices.length, key);
      for (const [i, axis] of ['x', 'y', 'z'].entries()) {
        const values = vertices.filter((_, j) => j % 3 === i);
        assert.ok(
          Math.abs(values.reduce((a, b) => Math.min(a, b), Infinity) - bounds[axis + 'Min']) < 0.5,
          key + ' lower ' + axis,
        );
        assert.ok(
          Math.abs(values.reduce((a, b) => Math.max(a, b), -Infinity) - bounds[axis + 'Max']) < 0.5,
          key + ' upper ' + axis,
        );
      }
      console.log(key, triangles.length / 3, 'triangles', bounds);
      const encode = (a) => Buffer.from(a.buffer).toString('base64');
      solids[key] = [
        encode(new Float32Array(vertices)),
        encode(new Float32Array(normals)),
        encode(new Uint32Array(triangles)),
      ];
    });
  await writeFile(cache, JSON.stringify(solids));
}
if (!process.argv.includes('--parts-only')) {
  const data = await readFile(cache, 'utf8');
  await page('preview', 'humans', data);
  await page('workshop', 'workshop', data);
}

async function page(source, target, data) {
  const bundle = await build({
    entryPoints: [resolve(here, source + '.ts')],
    bundle: true,
    write: false,
    minify: true,
  });
  const html = await readFile(resolve(here, source + '.html'), 'utf8');
  const contents = html
    .replace('<!-- parts -->', () => data)
    .replace('<!-- bundle -->', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'));
  await writeFile(resolve(out, target + '.html'), contents);
  if (source === 'workshop')
    await writeFile(resolve(out, 'bruno.html'), contents.replace('<html ', '<html data-crew="bruno" '));
}
