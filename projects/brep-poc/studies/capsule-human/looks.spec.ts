import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Box3, Matrix4, Mesh, Raycaster, ShaderMaterial, Vector3 } from 'three';
import { crewMember, type Data } from './human.ts';
import { moods } from './expressions.ts';
import { articulation, voice, rate } from './voice.ts';
import {
  decode,
  encode,
  expandedSeeds,
  gearSeeds,
  generate,
  limits,
  original,
  presets,
  portraitSeeds,
  bruno,
} from './looks.ts';

const data: Data = JSON.parse(
  readFileSync('artifacts/capsule-human/parts.json', 'utf8'),
);

test('seeds reproduce, edited codes round trip, corrupt codes fail closed', () => {
  assert.equal(encode(generate(15)), 'C1-01000a11040428051f02020201');
  assert.equal(encode(generate(1000103)), 'C1-06000a1k02032a0c0v02000300');
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const seed = [0, expandedSeeds, gearSeeds, portraitSeeds][i % 4] + i;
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

test('Bruno keeps the goatee with cap or wire frames and can restore the earlier trim', () => {
  const start = original(bruno);
  assert.equal(start.moustache, 5);
  const old = decode('C3-09010f160503000p1l07020004030000')!;
  assert.equal(old.moustache, 4);
  const head = (model: ReturnType<typeof crewMember>) =>
    (model.root.getObjectByName('head') as Mesh).material as ShaderMaterial;
  assert.equal(head(crewMember(data, old)).defines['GOATEE'], undefined);
  assert.equal(start.cap, 1);
  assert.equal(decode(encode({ ...start, eyewear: 2 })), undefined);
  for (const cap of [0, 1])
    for (const eyewear of [0, 3]) {
      const look = { ...start, cap, eyewear };
      assert.deepEqual(decode(encode(look)), look);
      const model = crewMember(data, look);
      assert.equal(head(model).defines['GOATEE'], 1);
      const eye = model.root.getObjectByName('eye') as Mesh;
      const upper = (eye.material as ShaderMaterial).uniforms['upper'];
      model.update();
      const resting = upper.value;
      assert.ok(resting < 29);
      model.update(0, undefined, 'Excited');
      assert.equal(upper.value, 31);
      model.update();
      assert.equal(upper.value, resting);
      const named = (name: string) =>
        model.root.getObjectsByProperty('name', name) as Mesh[];
      assert.equal(named('brim').length, cap);
      assert.equal(named('glasses').length, eyewear ? 3 : 0);
      for (const end of [0, 1] as const) {
        model.tune({
          ...look,
          spacing: limits.spacing[end],
          eyes: limits.eyes[end],
          goofy: limits.goofy[end],
        });
        model.update(
          0.8,
          { gait: 'run', phase: 0.3, look: 0.4, wave: 0, hop: 0 },
          'Mischievous',
        );
        for (const eye of named('eye'))
          for (const part of [
            ...named('brim'),
            ...named('glasses'),
            ...named('arm-frame'),
          ]) {
            const transform = eye.matrixWorld
              .clone()
              .invert()
              .multiply(part.matrixWorld);
            const pos = part.geometry.getAttribute('position');
            const point = new Vector3();
            for (let i = 0; i < pos.count; i++)
              assert.ok(
                point
                  .fromBufferAttribute(pos, i)
                  .applyMatrix4(transform)
                  .lengthSq() > 1,
                part.name,
              );
          }
      }
    }
});

test('Bruno keeps the long locks above the temples with or without a cap', () => {
  for (const cap of [0, 1])
    for (const volume of limits.volume) {
      const { root } = crewMember(data, { ...original(bruno), cap, volume });
      const head = root.getObjectByName('head') as Mesh;
      const skin = head.material as ShaderMaterial;
      assert.equal(skin.defines['CROP'], 1);
      // Moustache locks live under the expression group.
      const locks = head.parent!.children.filter((c) => c.name === 'lock') as Mesh[];
      assert.ok(locks.length);
      for (const lock of locks) {
        const paint = lock.material as ShaderMaterial;
        assert.equal(paint.defines['TIPPED'], 1);
        assert.ok(
          paint.uniforms['roots'].value.equals(skin.uniforms['roots'].value),
        );
        lock.geometry.computeBoundingBox();
        assert.ok(lock.geometry.boundingBox!.min.y > 395);
      }
    }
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

test('eight short distinct voices replay deterministically without clipping', () => {
  const calls = new Set<string>();
  for (const mood of moods) {
    if (mood === 'Natural') continue;
    const normal = voice(mood);
    assert.equal(articulation(mood, 0), 1);
    assert.equal(articulation(mood, normal.length / rate), 1);
    assert.ok(articulation(mood, 0.1) !== 1);
    assert.deepEqual(normal, voice(mood));
    assert.notDeepEqual(normal, voice(mood, 1.15));
    calls.add(Buffer.from(normal.buffer).toString('base64'));
    for (const samples of [normal, voice(mood, 0.89), voice(mood, 1.36)]) {
      assert.ok(samples.length < rate);
      assert.ok(samples.every((s) => Math.abs(s) < 0.5));
      assert.ok(samples.some((s) => Math.abs(s) > 0.3));
      assert.ok(
        Math.abs(samples[0]) < 0.001 &&
          Math.abs(samples[samples.length - 1]) < 0.001,
      );
    }
  }
  assert.equal(calls.size, 8);
});

test('moods leave the gait alone and release to the automatic wave and blink', () => {
  const model = crewMember(data, { ...original(3), moustache: 3, eyewear: 1 });
  const run = { gait: 'run', phase: 0.31, look: 0.6, hop: 0, wave: 1 } as const;
  const soles = model.root.getObjectsByProperty('name', 'sole');
  const snapshot = () =>
    model.root
      .getObjectsByProperty('isMesh', true)
      .map((m) => [m.matrixWorld.clone(), m.visible]);
  const lids = model.root
    .getObjectsByProperty('name', 'eye')
    .map((m) => ((m as Mesh).material as ShaderMaterial).uniforms);
  const smile = model.root.getObjectByName('smile')!.parent!;
  model.update(0.8, run);
  const wave = snapshot();
  const feet = soles.map((m) => m.matrixWorld.clone());
  assert.equal(smile.visible, false);
  for (const mood of moods.slice(1)) {
    model.update(1.3, run, mood);
    assert.equal(smile.visible, false);
    assert.ok(lids.every((u) => u.delighted.value === (mood === 'Delighted')));
    const pose = snapshot();
    model.update(0.8, run, mood);
    assert.deepEqual(
      soles.map((m) => m.matrixWorld),
      feet,
    );
    model.update(1.3, run, mood);
    assert.deepEqual(snapshot(), pose);
    model.update(0.8, run);
    assert.deepEqual(snapshot(), wave);
    assert.ok(lids.every((u) => u.blink.value === 1 && !u.delighted.value));
    assert.ok(
      lids.every(
        (u) =>
          u.upper.value === 31 && u.lower.value === -31 && u.slope.value === 0,
      ),
    );
  }
  model.update();
  assert.equal(smile.visible, true);
});

test('each expression stays visible through the facial hair at both extremes', () => {
  for (const moustache of [0, 1, 2, 3, 4, 5]) {
    const model = crewMember(data, { ...original(), moustache, eyewear: 1 });
    const surfaces: Mesh[] = [];
    const centre = new Vector3();
    for (const end of [0, 1] as const) {
      model.tune({
        ...original(),
        eyes: limits.eyes[end],
        spacing: limits.spacing[end],
        goofy: limits.goofy[end],
      });
      for (const mood of moods.slice(1))
        for (const jaw of [0.62, 1.1]) {
          model.update(0.1, undefined, mood, jaw);
          surfaces.length = 0;
          model.root.traverseVisible((m) => {
            if (m instanceof Mesh) surfaces.push(m);
          });
          const mouth = model.root.getObjectByName(mood)!;
          const forward = new Vector3(0, 0, 1).transformDirection(
            mouth.matrixWorld,
          );
          mouth.getWorldPosition(centre).addScaledVector(forward, 100);
          const ray = new Raycaster(centre, forward.negate());
          assert.equal(
            ray.intersectObjects(surfaces, false)[0]?.object.name,
            mood,
            mood + ' moustache ' + moustache,
          );
          assert.ok(
            !surfaces.some(
              (m) =>
                m.name === 'smile' ||
                moods.some((other) => other !== mood && m.name === other),
            ),
          );
        }
    }
  }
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
