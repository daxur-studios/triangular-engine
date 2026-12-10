/**
 * Does the real leg (legLength 340, as rear-hip uses) merge, and does moving the
 * front sockets change the union's solidity or cost?
 */
import { edgeFinder, fillet, fuse, getBounds, getSolids, isValidSolid, translate, unwrap } from 'brepjs';
import { OcctKernel } from 'occt-wasm';
import { OcctWasmAdapter, registerKernel } from 'brepjs';
import buildCatTube, { params as tubeParams } from '../../src/app/part/capsule-space-cat-tube.brep.ts';
import buildLeg, { params as legParams } from '../../src/app/part/capsule-space-cat-leg.brep.ts';
import { catAttachments } from './joined-cat-rest.ts';

// rear-hip.brep.ts uses this, not the part default.
const LEG = { ...legParams.values, legLength: 340 };
const tube = { ...tubeParams.values, bodyLength: 900, tubeRadius: 280 };

const kernel = await OcctKernel.init();
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));

const leg = buildLeg(LEG);
const rawAnkles = [0, 1, 2, 3].map(index => catAttachments(900, 280).legs[index].ankle);

// CAD placement: x from the ankle, y = -forward, z = ankle height (mm).
const cad = rawAnkles.map(([x, y, z]) => [x * 1000, -z * 1000, y * 1000]);
const rearCad = [cad[2], cad[3]];

function fuseAllLegs(frontY) {
  let body = buildCatTube(tube);
  const fronts = [cad[0], cad[1]].map(([x, , z]) => [x, frontY, z]);
  for (const ankle of [...rearCad, ...fronts]) {
    body = unwrap(fuse(body, translate(leg, ankle), { trackEvolution: false }));
  }
  return body;
}

function run(label, build) {
  const startedAt = performance.now();
  try {
    const shape = build();
    const solids = getSolids(shape);
    const ms = performance.now() - startedAt;
    console.log(`${label.padEnd(28)} ${ms.toFixed(0).padStart(5)} ms  solids=${solids.length} valid=${solids.map(s => isValidSolid(s)).join(',')}`);
    shape.delete();
    return solids.length === 1;
  } catch (error) {
    console.log(`${label.padEnd(28)} FAILED ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

console.log(`front socket y (current ${cad[0][1].toFixed(0)}), rear ${rearCad[0][1].toFixed(0)}`);
for (const frontY of [cad[0][1], -320, -300, -280, -260, -240]) {
  run(`front y=${frontY.toFixed(0)}`, () => fuseAllLegs(frontY));
}

// With the leg finally long enough, does the fuse-then-fillet restructure work?
function fuseThenFillet(frontY) {
  let body = fuseAllLegs(frontY);
  const [solid] = getSolids(body);
  if (!isValidSolid(solid)) throw new Error('not valid');
  const all = [rearCad[0], rearCad[1], [cad[0][0], frontY, cad[0][2]], [cad[1][0], frontY, cad[1][2]]];
  let current = solid;
  for (const [index, ankle] of all.entries()) {
    const [x, y] = ankle;
    const edges = edgeFinder().not(finder => finder.ofCurveType('LINE')).findAll(current).filter(edge => {
      const bounds = getBounds(edge);
      const onSide = x > 0 ? bounds.xMin > 0 : bounds.xMax < 0;
      return onSide && bounds.yMin > y - 119 && bounds.yMax < y + 121
        && bounds.zMin > -380 && bounds.zMax < -40;
    });
    if (!edges.length) throw new Error(`no hip edges at leg ${index}`);
    current = unwrap(fillet(current, edges, index < 2 ? 55 : 44, { trackEvolution: false }));
  }
  return current;
}

for (const frontY of [cad[0][1], -280, -260]) {
  run(`fuse-all then fillet y=${frontY.toFixed(0)}`, () => fuseThenFillet(frontY));
}
