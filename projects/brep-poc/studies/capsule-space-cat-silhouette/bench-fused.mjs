/**
 * Warm-rebuild benchmark for the fused cat recipe the app actually runs:
 * buildRearHip(allLegs) -> fuse(tail) -> fillet(tail root) -> mesh.
 *
 * Run from the workspace root:
 *   node projects/brep-poc/studies/capsule-space-cat-silhouette/bench-fused.mjs
 *
 * It prints a cold build plus three warm builds per case, so the number you
 * compare against the 150 ms / 500 ms gates is the warm one.
 *
 * Boolean tuning lives in one place: BOOLEAN_OPTIONS / FILLET_OPTIONS in
 * projects/brep-poc/src/app/part/capsule-space-cat-tube.brep.ts. To A/B a
 * fuzzyValue, add `fuzzyValue: 0.05` to BOOLEAN_OPTIONS, run this again, and
 * compare. Every case rebuilds from scratch, so nothing else changes.
 *
 * Intermediate kernel handles are intentionally not disposed here; this is a
 * short-lived measurement process, and freeing them by hand is the easiest way
 * to make a benchmark lie about cost.
 */
import {
  edgeFinder, fillet, fuse, getBounds, getSolids, isValidSolid, mesh, OcctWasmAdapter,
  registerKernel, unwrap,
} from 'brepjs';
import { OcctKernel } from 'occt-wasm';
import buildRearHip, { params as rearHip } from './rear-hip.brep.ts';
import { buildTail } from './joined-cat.brep.ts';
import { catAttachments } from './joined-cat-rest.ts';
import { params as tubeParams, rearTip } from '../../src/app/part/capsule-space-cat-tube.brep.ts';

const bodyCases = [
  { label: 'default 900/280', bodyLength: 900, tubeRadius: 280 },
  { label: 'short/narrow 780/240', bodyLength: 780, tubeRadius: 240 },
  { label: 'long/wide 1100/320', bodyLength: 1100, tubeRadius: 320 },
  { label: 'long/narrow 1100/240', bodyLength: 1100, tubeRadius: 240 },
  { label: 'short/wide 780/320', bodyLength: 780, tubeRadius: 320 },
];

const meshSettings = [
  { tolerance: 3.0, angularTolerance: 0.8 },
  { tolerance: 2.0, angularTolerance: 0.3 },
  { tolerance: 1.5, angularTolerance: 0.5 },
];

const ms = value => `${value.toFixed(0)} ms`;

/** Mirrors the preview worker's tail join, so the number is the whole edit. */
function buildBodyAndTail(values) {
  const body = buildRearHip({ ...rearHip.values, allLegs: true, ...values });
  const tail = buildTail(
    catAttachments(values.bodyLength, values.tubeRadius).tail,
    t => 62.93 * (0.9 + 0.1 * (1 - t) ** 0.72),
  );
  const joined = unwrap(fuse(body, tail));
  const solids = getSolids(joined);
  const [solid] = solids;
  if (solids.length !== 1 || !solid || !isValidSolid(solid)) {
    throw new Error('the tail fuse did not form one valid solid');
  }
  // The tail root moves with body length, exactly as the preview worker allows for.
  const rearOffsetMm = rearTip({ ...tubeParams.values, bodyLength: values.bodyLength, tubeRadius: values.tubeRadius }) - rearTip();
  const candidates = edgeFinder().not(finder => finder.ofCurveType('LINE')).findAll(solid);
  const rootEdges = candidates.filter(edge => {
    const bounds = getBounds(edge);
    return bounds.xMin > -90 && bounds.xMax < 90 && bounds.yMin > 350 + rearOffsetMm
      && bounds.zMin > 55 && bounds.zMax < 270;
  });
  if (!rootEdges.length) throw new Error('the tail fuse left no fillet edge at the rump');
  return unwrap(fillet(solid, rootEdges, 34));
}

function measureCase(label, build) {
  let cold;
  try {
    const startedAt = performance.now();
    build().delete();
    cold = performance.now() - startedAt;
  } catch (error) {
    console.log(`${label.padEnd(24)} FAILED ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  const warm = [];
  let triangles = 0;
  const meshLine = [];
  for (let index = 0; index < 3; index += 1) {
    try {
      const startedAt = performance.now();
      const shape = build();
      warm.push(performance.now() - startedAt);
      if (index === 0) {
        for (const settings of meshSettings) {
          const meshStartedAt = performance.now();
          const data = mesh(shape, { ...settings, cache: false });
          triangles = data.triangles.length / 3;
          meshLine.push(
            `${settings.tolerance} mm / ${settings.angularTolerance} rad  ${ms(performance.now() - meshStartedAt)}  ${triangles} tri`,
          );
        }
      }
      shape.delete();
    } catch (error) {
      console.log(`${label.padEnd(24)} warm FAILED ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
  }

  console.log(
    `${label.padEnd(24)} cold ${ms(cold).padEnd(9)} warm ${warm.map(value => value.toFixed(0)).join('/')} ms  (best ${ms(Math.min(...warm))})`,
  );
  for (const line of meshLine) console.log(`  mesh ${line}`);
}

const kernel = await OcctKernel.init();
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));

for (const bodyCase of bodyCases) {
  const { label, ...values } = bodyCase;
  measureCase(
    `${label} body`,
    () => buildRearHip({ ...rearHip.values, allLegs: true, ...values }),
  );
}

for (const bodyCase of bodyCases) {
  const { label, ...values } = bodyCase;
  measureCase(`${label} + tail`, () => buildBodyAndTail(values));
}
