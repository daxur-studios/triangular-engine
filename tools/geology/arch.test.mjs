// node --test tools/geology/arch.test.mjs   Guards the published arch site against changes in the generator.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { frame } from './arch-site.mjs';
import { archDistance } from './arch-shape.mjs';
import { loadWorldgen } from './load.mjs';

const site = JSON.parse(readFileSync(new URL('./moon-rim-arch.json', import.meta.url), 'utf8'));
const geology = (await loadWorldgen('arch-test')).buildPlanetGeology(site.geology);
const [x, y, z] = site.anchor.direction, [cx, cy, cz] = site.crater.centre;
const f = frame(geology, { center: { x: cx, y: cy, z: cz } }, 0, 0, { x, y, z }), arch = archDistance(site.arch);
const ground = (along, outward) => f.height(along, outward) - site.anchor.elevationM;

test('the crater and rim are where the site says', () => {
  const crater = geology.features.find((c) => c.id === site.crater.featureId);
  assert.ok(Math.abs(crater.radiusM - site.crater.radiusM) < 0.1);
  assert.ok(Math.hypot(crater.center.x - cx, crater.center.y - cy, crater.center.z - cz) < 1e-9);
  assert.ok(Math.abs(ground(0, 0)) < 0.01);
});

test('the outward axis leaves the crater and the axes are right-handed', () => {
  const from = (p) => Math.acos(p.x * cx + p.y * cy + p.z * cz) * site.geology.radiusM, d = (a, b) => ['x', 'y', 'z'].map((k) => a[k] - b[k]);
  assert.ok(from(f.at(0, 100)) - from(f.anchor) > 99);
  const a = d(f.at(1, 0), f.anchor), u = site.anchor.direction, o = d(f.at(0, 1), f.anchor);
  assert.ok((a[1] * u[2] - a[2] * u[1]) * o[0] + (a[2] * u[0] - a[0] * u[2]) * o[1] + (a[0] * u[1] - a[1] * u[0]) * o[2] > 0);
});

test('the opening is clear from ground to roof, and rock spans it', () => {
  for (let out = -60; out <= 60; out += 4) for (let h = 0; h <= 100; h += 4) assert.ok(arch(0, h, out) > 0, `rock at height ${h}, ${out} m out`);
  for (const h of [122, 130, 138]) assert.ok(arch(0, h, 0) < 0, `no roof at ${h} m`);
  assert.ok(ground(0, 0) < site.arch.clearM);
});

test('both legs are solid down into the ground', () => {
  for (const along of [-95, 105]) for (let h = ground(along, 0) - 30; h < 20; h += 5) assert.ok(arch(along, h, 0) < 0, `gap in the leg at ${along}, ${h}`);
});
