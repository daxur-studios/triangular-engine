import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { exportGlb, getBounds, getSolids, isValidSolid, mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import { OcctKernel } from 'occt-wasm';
import { Box3, BufferAttribute } from 'three';
import buildBody, { params } from './body.brep.ts';

const out = resolve('artifacts/brep-space-cat-curved');
const kernel = await OcctKernel.init();
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));
await mkdir(out, { recursive: true });

const samples = key => {
  const { min, max } = params.defs[key];
  return [min, params.values[key], max];
};
const measured = new Map();
const sampleKey = (length, girth, faceRise) => [length, girth, faceRise].join('/');

for (const length of samples('length')) {
  for (const girth of samples('girth')) {
    for (const faceRise of samples('faceRise')) {
      const key = sampleKey(length, girth, faceRise);
      const result = withScope(scope => {
        const shape = scope.register(buildBody({ length, girth, faceRise }));
        const solids = getSolids(shape).map(solid => scope.register(solid));
        assert.equal(solids.length, 1, key);
        assert.ok(isValidSolid(solids[0]), key);
        const bounds = getBounds(shape);
        assert.ok(Math.abs(bounds.xMax - bounds.xMin - length) < 2, key);
        const tessellate = (tolerance, angularTolerance) => {
          const data = mesh(shape, { tolerance, angularTolerance });
          assert.ok(data.triangles.length > 0, key);
          const box = new Box3().setFromBufferAttribute(new BufferAttribute(data.vertices, 3));
          for (const axis of ['x', 'y', 'z']) {
            assert.ok(Math.abs(box.min[axis] - bounds[`${axis}Min`]) < 3, `${key} tessellation ${axis} min`);
            assert.ok(Math.abs(box.max[axis] - bounds[`${axis}Max`]) < 3, `${key} tessellation ${axis} max`);
          }
          return data;
        };
        tessellate(2, 0.65);
        const data = tessellate(0.6, 0.3);
        const clay = { baseColor: [0.72, 0.42, 0.25, 1], metallic: 0, roughness: 0.82 };
        const materials = new Map(data.faceGroups.map(group => [group.faceId, clay]));
        const glb = exportGlb({ ...data, vertices: data.vertices.map(value => value / 1000) }, { materials });
        return { bounds, glb, triangles: data.triangles.length / 3 };
      });
      measured.set(key, result);
    }
  }
}

const { length, girth, faceRise } = params.values;
const regular = measured.get(sampleKey(length, girth, faceRise));
const longer = measured.get(sampleKey(params.defs.length.max, girth, faceRise));
const wider = measured.get(sampleKey(length, params.defs.girth.max, faceRise));
const tallerFace = measured.get(sampleKey(length, girth, params.defs.faceRise.max));
assert.ok(wider.bounds.yMax > regular.bounds.yMax * 1.2, 'girth widens the body');
assert.ok(tallerFace.bounds.zMax > regular.bounds.zMax + 15, 'face rise raises the forehead');
assert.ok(Math.abs(tallerFace.bounds.zMin - regular.bounds.zMin) < 3, 'face rise leaves the belly height alone');

for (const [name, result] of [['body', regular], ['body-long', longer], ['body-wide', wider]]) {
  await writeFile(resolve(out, `${name}.glb`), Buffer.from(result.glb));
  console.log(name, result.triangles, 'triangles', result.bounds);
}
console.log(`${measured.size} parameter combinations: valid solid and complete tessellation bounds.`);
