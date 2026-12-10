import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { exportGlb, getBounds, isValidSolid, mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import { OcctKernel } from 'occt-wasm';
import { Color } from 'three';
import { buildCharacterParts, params } from './character.brep.ts';

const out = resolve('artifacts/brep-greek-character');
const kernel = await OcctKernel.init();
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));
await mkdir(out, { recursive: true });

const palette = new Map(Object.entries({ skin: '#eab38a', blue: '#2452a1', gold: '#edb64d',
  hair: '#644431', rope: '#8e6037', leather: '#614736', white: '#fff9e9', dark: '#312014',
}).map(([name, hex]) => [name, { name, baseColor: [...new Color(hex).toArray(), 1], roughness: 0.85, metallic: 0 }]));

function checkAndBuild(values, exportMesh) {
  return withScope(scope => {
    const bounds = new Map();
    const vertices = [];
    const normals = [];
    const triangles = [];
    const faceGroups = [];
    const materials = new Map();
    buildCharacterParts(values, (name, surface, shape) => {
      scope.register(shape);
      assert.ok(isValidSolid(shape), `${name} must be a valid solid`);
      bounds.set(name, getBounds(shape));
      if (!exportMesh) return;
      const data = mesh(shape, { tolerance: 0.5, angularTolerance: 0.36 });
      assert.ok(data.triangles.length > 0, `${name} must tessellate`);
      const faceId = faceGroups.length;
      const vertexBase = vertices.length / 3;
      faceGroups.push({ faceId, origin: 0, start: triangles.length, count: data.triangles.length });
      materials.set(faceId, palette.get(surface));
      for (const value of data.vertices) vertices.push(value / 1000);
      for (const value of data.normals) normals.push(value);
      for (const index of data.triangles) triangles.push(index + vertexBase);
    });

    const assertOverlap = (a, b) => {
      const first = bounds.get(a);
      const second = bounds.get(b);
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(first[`${axis}Min`] < second[`${axis}Max`] && second[`${axis}Min`] < first[`${axis}Max`],
          `${a} and ${b} bounding boxes must overlap along ${axis}`);
      }
    };
    assertOverlap('head', 'collar trim');
    assertOverlap('rope belt', 'skirt');
    for (const [label, side] of [['left', -1], ['right', 1]]) {
      assert.ok(Math.abs(bounds.get(`${label} sole`).zMin) < 0.001, `${label} shoe stays on the ground`);
      assertOverlap('bodice', `${label} sleeve`);
      assertOverlap(`${label} sleeve`, `${label} arm`);
      assertOverlap(`${label} arm`, `${label} hand`);
      assertOverlap('skirt', `${label} shin`);
      assertOverlap(`${label} shin`, `${label} foot`);
      assertOverlap('head', `eye ${side}`);
      assertOverlap(`eye ${side}`, `pupil ${side}`);
    }
    const glb = exportMesh && exportGlb({ vertices: Float32Array.from(vertices), normals: Float32Array.from(normals),
      triangles: Uint32Array.from(triangles), faceGroups, uvs: new Float32Array() }, { materials });
    return { bounds, glb, triangles: triangles.length / 3 };
  });
}

const samples = key => [params.defs[key].min, params.values[key], params.defs[key].max];
for (const headHeight of samples('headHeight')) {
  for (const tunicWidth of samples('tunicWidth')) {
    for (const legLength of samples('legLength')) checkAndBuild({ headHeight, tunicWidth, legLength }, false);
  }
}

const builds = [
  ['character', params.values],
  ['character-long-legs', { ...params.values, legLength: params.defs.legLength.max }],
  ['character-wide', { ...params.values, tunicWidth: params.defs.tunicWidth.max }],
  ['character-short-head', { ...params.values, headHeight: params.defs.headHeight.min }],
];
const results = new Map();
for (const [name, values] of builds) {
  results.set(name, checkAndBuild(values, true));
}
const base = results.get('character').bounds;
const longLegs = results.get('character-long-legs').bounds;
const wide = results.get('character-wide').bounds;
const shortHead = results.get('character-short-head').bounds;
assert.ok(longLegs.get('skirt').zMin - base.get('skirt').zMin > 37, 'longer legs raise the hem');
assert.ok(longLegs.get('right hand').zMin - base.get('right hand').zMin > 37, 'hands follow the tunic');
assert.ok(wide.get('right sleeve').xMax > base.get('right sleeve').xMax + 10, 'sleeves follow the wider tunic');
assert.ok(wide.get('right sole').xMax > base.get('right sole').xMax + 6, 'feet follow the widened stance');
assert.ok(shortHead.get('eye 1').zMax < base.get('eye 1').zMax - 17, 'eyes follow the shorter head');

for (const [name, { glb, triangles }] of results) {
  await writeFile(resolve(out, `${name}.glb`), Buffer.from(glb));
  console.log(`${name}: ${triangles} triangles`);
}
console.log('27 settings: valid parts, grounded feet and overlapping attachment bounds');
