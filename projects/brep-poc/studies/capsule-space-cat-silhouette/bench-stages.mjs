/**
 * Where the fused cat's seconds actually go. Splits the recipe into stages so
 * the 135 mm head bevel, the leg chain and the lofts can be compared directly.
 *
 * Run from the workspace root:
 *   node projects/brep-poc/studies/capsule-space-cat-silhouette/bench-stages.mjs
 */
import { OcctWasmAdapter, registerKernel } from 'brepjs';
import { OcctKernel } from 'occt-wasm';
import buildCatTube, { buildCatTubeFusion, params as tubeParams } from '../../src/app/part/capsule-space-cat-tube.brep.ts';
import buildLeg, { params as legParams } from '../../src/app/part/capsule-space-cat-leg.brep.ts';
import buildRearHip, { params as rearHip } from './rear-hip.brep.ts';
import { buildTail } from './joined-cat.brep.ts';
import { catAttachments } from './joined-cat-rest.ts';

const values = { bodyLength: 900, tubeRadius: 280 };
const tube = { ...tubeParams.values, ...values };
const samples = 3;

function stage(label, build) {
  const times = [];
  for (let index = 0; index < samples; index += 1) {
    try {
      const startedAt = performance.now();
      const shape = build();
      times.push(performance.now() - startedAt);
      shape.delete();
    } catch (error) {
      console.log(`${label.padEnd(30)} FAILED ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
  }
  console.log(`${label.padEnd(30)} ${times.map(value => `${value.toFixed(0)} ms`).join('  ')}  (best ${Math.min(...times).toFixed(0)} ms)`);
}

const kernel = await OcctKernel.init();
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(kernel));

// rear-hip.brep.ts builds its legs at legLength 340, not the part default of 265.
const LEG = { ...legParams.values, legLength: 340 };

stage('leg loft', () => buildLeg(LEG));
stage('tail loft', () => buildTail(catAttachments(values.bodyLength, values.tubeRadius).tail, t => 62.93 * (0.9 + 0.1 * (1 - t) ** 0.72)));
stage('head + tube fuse only', () => buildCatTubeFusion(tube));
stage('head + tube + 135 bevel', () => buildCatTube(tube));
stage('tube + 1 leg (rear hip)', () => buildRearHip({ ...rearHip.values, ...values, allLegs: false }));
stage('tube + 4 legs', () => buildRearHip({ ...rearHip.values, ...values, allLegs: true }));
