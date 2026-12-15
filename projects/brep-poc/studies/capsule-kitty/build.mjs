import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { OcctKernel } from 'occt-wasm';
import { getBounds, getFaces, isValidSolid, mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import { Box3, BufferAttribute } from 'three';
import capsule, { params } from './body.brep.ts';
import { parts } from './parts.ts';

const out = resolve('artifacts/capsule-kitty');
await mkdir(out, { recursive: true });
const here = fileURLToPath(new URL('.', import.meta.url));
const dataPath = resolve(out, 'parts.json');
if (!process.argv.includes('--preview-only')) {
  registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(await OcctKernel.init()));
  const models = {};
  const { min, max, step } = params.defs.girth;
  const builders = { ...parts };
  for (let i = Math.round(min * 10); i <= max * 10; i += step * 10) {
    builders['body' + i] = () => capsule({ girth: i / 10 });
  }
  for (const [key, create] of Object.entries(builders)) {
    withScope(scope => {
      const shape = scope.register(create());
      assert.ok(isValidSolid(shape), key);
      const bounds = getBounds(shape);
      if (key.startsWith('body')) {
        const faces = getFaces(shape);
        faces.forEach(face => scope.register(face));
        assert.equal(faces.length, 1, key + ' must be one surface from rump to nose');
        assert.ok(bounds.yMax > 190 && bounds.yMin < -249, key + ' spans the entire cat');
        assert.ok(Math.abs(bounds.xMax - Math.max(108, Number(key.slice(4)) * 10.8)) < 1, key);
      }
      const { vertices, normals, triangles } = mesh(shape, { tolerance: .12, angularTolerance: .14 });
      assert.ok(triangles.length && normals.length === vertices.length, key);
      const box = new Box3().setFromBufferAttribute(new BufferAttribute(vertices, 3));
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Math.abs(box.min[axis] - bounds[axis + 'Min']) < 1, key + ' min ' + axis);
        assert.ok(Math.abs(box.max[axis] - bounds[axis + 'Max']) < 1, key + ' max ' + axis);
      }
      const encode = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
      models[key] = [encode(new Float32Array(vertices)), encode(new Float32Array(normals)), encode(new Uint32Array(triangles))];
      console.log(key, triangles.length / 3, 'triangles');
    });
  }
  await writeFile(dataPath, JSON.stringify(models));
}
const bundle = await build({
  entryPoints: [resolve(here, 'preview.ts')], bundle: true, minify: true, write: false,
});
const html = await readFile(resolve(here, 'preview.html'), 'utf8');
const script = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script');
const data = await readFile(dataPath, 'utf8');
const viewer = html.replace('<!-- parts -->', () => data).replace('<!-- bundle -->', () => script);
await writeFile(resolve(out, 'kitty.html'), viewer);
await writeFile(resolve(out, 'coats.html'), viewer.replace('<html lang="en">', '<html lang="en" data-coat="longhair">'));
