import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { generatePlanetVolumeTile, planetVolumeEditTiles } from '../../dist/triangular-engine/fesm2022/triangular-engine-lod-surface-core.mjs';
import { grid, landscape, bore, local } from './landscape.mjs';

const tolerance = 0.00005;
const bucket = (p, a = 0, b = 0, c = 0) =>
  [Math.floor(p.x / tolerance) + a, Math.floor(p.y / tolerance) + b, Math.floor(p.z / tolerance) + c].join('/');

// Pair reversed directed edges across tiles in body metres. Search adjacent
// buckets too so rounding across a bucket boundary cannot create a false gap.
function audit(tiles) {
  const open = new Map(), meshes = [];
  let pairs = 0, unmatched = 0, worst = 0, alignment = 1;
  function pair(x, y, nx, ny) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const bank = open.get(bucket(x, i, j, k));
      if (!bank) continue;
      const match = bank.findIndex(({ u, v }) => u.distanceTo(x) < tolerance && v.distanceTo(y) < tolerance);
      if (match < 0) continue;
      const [{ u, v, nu, nv }] = bank.splice(match, 1);
      worst = Math.max(worst, u.distanceTo(x), v.distanceTo(y));
      alignment = Math.min(alignment, nu.dot(nx), nv.dot(ny));
      unmatched--;
      pairs++;
      return;
    }
    const slot = bucket(y);
    if (!open.has(slot)) open.set(slot, []);
    open.get(slot).push({ u: y, v: x, nu: ny, nv: nx });
    unmatched++;
  }

  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const { positions, indices, normals, anchorM } of tiles.values()) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setIndex(new BufferAttribute(indices, 1));
    const m = new Mesh(geo, material);
    m.position.set(...anchorM);
    m.updateMatrixWorld();
    meshes.push(m);
    const edges = new Map(), stride = positions.length / 3;
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1];
      if (!edges.delete(b * stride + a)) edges.set(a * stride + b, [a, b]);
    }
    const point = i => new Vector3().fromArray(positions, i * 3).add(m.position);
    const normal = i => new Vector3().fromArray(normals, i * 3);
    for (const [a, b] of edges.values()) pair(point(a), point(b), normal(a), normal(b));
  }
  console.log({ unmatched, pairs, worst, alignment });
  assert.equal(unmatched, 0);
  assert.ok(alignment > 0.99999);
  function hits(id, from, to) {
    const a = new Vector3(...local(id, ...from)), d = new Vector3(...local(id, ...to)).sub(a);
    return new Raycaster(a, d.clone().normalize(), 0, d.length()).intersectObjects(meshes).length;
  }
  assert.equal(hits(0, [1, -41, 12], [1, 41, 12]), 0, 'Blocked arch');
  assert.equal(hits(5, [1, -70, 23], [1, 10, 23]), 0, 'Blocked cave');
  return hits(3, [1, -61, 27], [1, 61, 27]);
}

const tiles = new Map();
const side = 2 ** grid.level;
const key = t => [t.root, t.i, t.j].join('/');
for (let root = 0; root < 6; root++) {
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    const tile = { root, i, j };
    tiles.set(key(tile), generatePlanetVolumeTile(grid, tile, landscape));
  }
}
assert.ok(audit(tiles) > 0, 'Mesa was already open');
const affected = [...planetVolumeEditTiles(grid, bore)];
assert.equal(affected.length, 4);
for (const tile of affected) tiles.set(key(tile), generatePlanetVolumeTile(grid, tile, landscape, [bore]));
assert.equal(audit(tiles), 0, 'Blocked tunnel');
