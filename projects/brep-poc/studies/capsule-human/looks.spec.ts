import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Box3, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import { crewMember, type Data } from './human.ts';
import {
  decode,
  encode,
  expandedSeeds,
  gearSeeds,
  generate,
  limits,
  original,
  presets,
} from './looks.ts';

const data: Data = JSON.parse(
  readFileSync('artifacts/capsule-human/parts.json', 'utf8'),
);

test('seeds reproduce, edited codes round trip, corrupt codes fail closed', () => {
  assert.equal(encode(generate(15)), 'C1-01000a11040428051f02020201');
  assert.equal(encode(generate(1000103)), 'C1-06000a1k02032a0c0v02000300');
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const seed = [0, expandedSeeds, gearSeeds][i % 3] + i;
    const look = generate(seed);
    if (seed < expandedSeeds) assert.ok(look.preset < 6);
    seen.add(look.preset);
    assert.deepEqual(look, generate(seed));
    look.goofy = 100;
    assert.deepEqual(decode(encode(look)), look);
  }
  assert.equal(seen.size, presets.length);
  const valid = encode(original());
  for (const code of [
    '',
    valid + '0',
    valid.slice(1),
    valid.replace('C1-00', 'C1-zz'),
    valid.replace('C1', 'C2'),
    valid.slice(0, -2) + '02',
    valid.replace('C1', 'C2') + '0301',
    valid.replace('C1', 'C2') + '0002',
  ])
    assert.equal(decode(code), undefined);
});

test('live edits match a rebuilt look at the same time and reset without drift', () => {
  const start = { ...original(5), moustache: 3, eyewear: 1, radio: 1 };
  const end = {
    ...start,
    head: 81,
    legs: 66,
    eyes: 93,
    spacing: 37,
    goofy: 86,
  };
  const live = crewMember(data, start);
  const snapshot = (model: typeof live) => {
    model.update(1.25);
    return model.root
      .getObjectsByProperty('isMesh', true)
      .map((m) => m.matrixWorld.clone());
  };
  const rest = snapshot(live);
  live.tune(end);
  assert.deepEqual(snapshot(live), snapshot(crewMember(data, end)));
  live.tune(start);
  assert.deepEqual(snapshot(live), rest);
});

test('the smile remains visible inside the beard and the frames track each eye', () => {
  const look = { ...original(), moustache: 3, eyewear: 1, radio: 1 };
  const model = crewMember(data, look);
  const eyes = model.root.getObjectsByProperty('name', 'eye');
  const frames = model.root.getObjectsByProperty('name', 'glasses');
  for (const spacing of limits.spacing)
    for (const size of limits.eyes)
      for (const goofy of limits.goofy) {
        model.tune({ ...look, spacing, eyes: size, goofy });
        model.update();
        const smile = model.root.getObjectByName('smile')!;
        const centre = smile.localToWorld(new Vector3(0, 329, 61));
        const forward = new Vector3(0, 0, 1).transformDirection(
          smile.matrixWorld,
        );
        const ray = new Raycaster(
          centre.clone().addScaledVector(forward, 100),
          forward.negate(),
        );
        const first = ray
          .intersectObjects(model.root.children, true)
          .find((hit) => hit.object.visible);
        assert.equal(first?.object.name, 'smile');
        for (const [i, eye] of eyes.entries()) {
          const local = eye.worldToLocal(
            frames[i].getWorldPosition(new Vector3()),
          );
          assert.ok(Math.hypot(local.x, local.y) < 1e-6);
        }
      }
});

for (const gear of [false, true]) {
  for (const [index, preset] of presets.entries()) {
    test(
      preset.name +
        (gear ? ' with gear' : ' with curled moustache') +
        ' keeps boots planted and eyes clear at both ends of the controls',
      () => checkFit(index, gear),
    );
  }
}

function checkFit(index: number, gear: boolean) {
  for (const extreme of [0, 1] as const) {
    const look = original(index);
    for (const field of [
      'profile',
      'head',
      'legs',
      'spacing',
      'volume',
      'angle',
    ] as const)
      look[field] = limits[field][extreme];
    Object.assign(look, {
      eyes: 108,
      goofy: 100,
      moustache: gear ? 3 : 1,
      eyewear: gear ? extreme + 1 : 0,
      radio: +gear,
    });
    const model = crewMember(data, look);
    const named = (key: string) =>
      model.root.getObjectsByProperty('name', key) as Mesh[];
    const point = new Vector3();
    assert.equal(named('headphone').length, gear ? 8 : 0);
    assert.equal(
      named(extreme ? 'goggle' : 'glasses').length,
      gear ? (extreme ? 6 : 3) : 0,
    );
    for (const t of [0, 0.8, 1.43, 2.91, 4.95, 6.75, 7.2, 8]) {
      const run = t === 8;
      model.update(
        t,
        run
          ? { gait: 'run', phase: 0.32, hop: 0, wave: 0, look: 0 }
          : undefined,
      );
      if (!run)
        for (const sole of named('sole'))
          assert.ok(
            Math.abs(new Box3().setFromObject(sole, true).min.y) < 0.01,
          );
      for (const eye of named('eye')) {
        const inverse = eye.matrixWorld.clone().invert();
        for (const lock of [
          ...named('lock'),
          ...named('glasses'),
          ...named('arm-frame'),
          ...named('headphone'),
          ...named('goggle'),
        ]) {
          let min = Infinity;
          const local = new Matrix4().multiplyMatrices(
            inverse,
            lock.matrixWorld,
          );
          const p = lock.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++)
            min = Math.min(
              min,
              point.fromBufferAttribute(p, i).applyMatrix4(local).lengthSq(),
            );
          assert.ok(
            min > 1,
            lock.name +
              ' eye clearance ' +
              Math.sqrt(min) +
              ' at ' +
              t +
              ' extreme ' +
              extreme,
          );
        }
      }
    }
    model.update();
    const suit = named('suit')[0];
    assert.equal(suit.matrixWorld.elements[13], look.legs);
    const foot = named('sole')[0];
    const planted = foot.matrixWorld.clone();
    for (const gait of ['walk', 'run'] as const) {
      for (const phase of [0.24, 0.74]) {
        model.update(1, { gait, phase, hop: 0, wave: 0, look: 0 });
        assert.ok(
          named('leg').every(
            (leg) =>
              new Box3().setFromObject(leg, true).max.y > 145 + look.legs,
          ),
        );
        const heights = named('sole').map(
          (sole) => new Box3().setFromObject(sole, true).min.y,
        );
        assert.ok(Math.abs(Math.min(...heights)) < 0.01);
        assert.ok(Math.max(...heights) > 8);
      }
    }
    model.update();
    assert.deepEqual(foot.matrixWorld, planted);
  }
}
