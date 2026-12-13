import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  Box3,
  Mesh,
  Raycaster,
  Vector3,
  Vector4,
  ShaderMaterial,
  Matrix4,
} from 'three';
import { human, solid, type Data } from './human.ts';
import { idle, period } from './idle.ts';

const data: Data = JSON.parse(
  readFileSync('artifacts/capsule-human/parts.json', 'utf8'),
);

test('idle loops through rest, with a glance before the tilt and a double blink', () => {
  assert.deepEqual(idle(0), idle(period));
  for (const value of Object.values(idle(period - 0.0001)))
    assert.ok(Math.abs(value) < 0.001);
  assert.ok(idle(0.82).glance < -0.06);
  assert.ok(idle(0.82).yaw === 0);
  assert.ok(idle(1.4).roll > 0.1);
  assert.ok(idle(5).roll < -0.08);
  assert.deepEqual(
    [0, 0.8, 6.56, 6.78, 6.93].map((t) => idle(t).blink),
    [0, 1, 1, 0, 1],
  );
});

for (const style of ['shaggy', 'pigtails'] as const) {
  test(
    style + ' moves in sync across profiles with fixed soles and clear eyes',
    () => {
      const pair = (['neck', 'capsule'] as const).map((profile) => {
        const model = human(data, style, profile);
        model.root.rotation.y = 0.38;
        model.update();
        const find = (name: string) =>
          model.root.getObjectsByProperty('name', name) as Mesh[];
        const eyes = find('eye');
        const locks = find('lock');
        const head = find('head')[0];
        const soles = find('sole');
        const rest = soles.map((foot) => foot.matrixWorld.clone());
        const suit = find('suit')[0];
        return { model, eyes, locks, head, soles, rest, suit };
      });
      const point = new Vector3();
      let lag = 0;
      for (const time of [0.8, 1.18, 1.43, 2.91, 4.95, 6.75, 7.2, period]) {
        for (const { model, eyes, locks, head, soles, rest, suit } of pair) {
          model.update(time);
          assert.deepEqual(
            soles.map((foot) => foot.matrixWorld),
            rest,
          );
          assert.equal(suit.scale.z, 1 + idle(time).breath * 0.022);
          const inverse = head.matrixWorld.clone().invert();
          for (const eye of eyes) {
            const u = (eye.material as ShaderMaterial).uniforms;
            assert.equal(u.blink.value, idle(time).blink);
            assert.deepEqual(u.toHead.value, inverse);
            const centre = new Vector3(
              Math.sign(eye.position.x) * 38,
              eye.position.y,
              59,
            ).applyMatrix4(head.matrixWorld);
            assert.ok(
              u.shade.value.some(
                (p: Vector4) =>
                  Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z) <
                  0.001,
              ),
            );
          }
          for (const lock of locks) {
            const local = new Matrix4().multiplyMatrices(
              inverse,
              lock.matrixWorld,
            );
            const p = lock.geometry.getAttribute('position');
            lag = Math.max(lag, Math.abs(local.elements[1]));
            for (let i = 0; i < p.count; i++) {
              point.fromBufferAttribute(p, i).applyMatrix4(local);
              for (const eye of eyes) {
                const dx = (point.x - eye.position.x) / eye.scale.x;
                const dy = (point.y - eye.position.y) / eye.scale.y;
                const dz = (point.z - eye.position.z) / eye.scale.z;
                assert.ok(
                  dx * dx + dy * dy + dz * dz > 1,
                  'hair intersects eye at ' + time,
                );
              }
            }
          }
        }
        assert.deepEqual(pair[0].head.matrixWorld, pair[1].head.matrixWorld);
      }
      assert.ok(lag > 0.025, 'hair should move relative to the head');
    },
  );
}

function depth(model: Mesh, x: number, y: number) {
  const cast = new Raycaster(new Vector3(x, y, 200), new Vector3(0, 0, -1));
  const hit = cast.intersectObject(model, false)[0];
  assert.ok(hit, 'missing surface at ' + [x, y]);
  return hit.point.z;
}

test('the jaw pulls in at the collar and returns to the same face', () => {
  const a = new Mesh(solid(data.capsule));
  const b = new Mesh(solid(data.neck));
  assert.ok(depth(a, 0, 291) > 58);
  assert.ok(depth(b, 0, 291) < 35);
  for (const y of [348, 370, 390, 405])
    for (const x of [0, 20, 35]) {
      assert.ok(Math.abs(depth(a, x, y) - depth(b, x, y)) < 0.5);
    }
  for (const face of [a, b])
    for (const [x, y, z] of [
      [0, 329, 61],
      [15, 335, 58.8],
      [10, 331, 60.1],
    ]) {
      assert.ok(
        Math.abs(depth(face, x, y) - z) < 2.2,
        'smile must touch the face',
      );
    }
});

for (const profile of ['capsule', 'neck'] as const) {
  test(
    profile +
      ' has a shallow nose in the head surface that fades into both cheeks',
    () => {
      const base = new Mesh(solid(data[profile]));
      const head = human(data, 'shaggy', profile).root.getObjectByName(
        'head',
      ) as Mesh;
      const rise = (x: number, y: number) =>
        depth(head, x, y) - depth(base, x, y);
      const tip = rise(0, 349);
      assert.ok(tip > 1.8 && tip < 2.8);
      for (const sign of [-1, 1]) {
        let previous = tip;
        for (const r of [2, 4, 6, 8]) {
          const height = rise(sign * r, 349);
          assert.ok(height >= 0 && height < previous && previous - height < 1);
          previous = height;
        }
        assert.ok(previous < 0.05);
        assert.ok(Math.abs(rise(0, 349 + sign * 11)) < 0.01);
      }
      assert.ok(
        rise(0, 353) > rise(0, 345),
        'bridge should taper more slowly than the underside',
      );
    },
  );
}

for (const style of ['shaggy', 'pigtails'] as const) {
  test(
    style + ' hair clears both eyes and leaves both ear rims visible',
    () => {
      const model = human(data, style, 'capsule');
      model.update();
      const locks = model.root.getObjectsByProperty('name', 'lock') as Mesh[];
      assert.ok(locks.length);
      const point = new Vector3();
      for (const eye of model.root.getObjectsByProperty('name', 'eye')) {
        for (const lock of locks) {
          const p = lock.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            point.fromBufferAttribute(p, i).applyMatrix4(lock.matrixWorld);
            assert.ok(point.sub(eye.position).divide(eye.scale).lengthSq() > 1);
          }
        }
      }
      for (const ear of model.root.getObjectsByProperty('name', 'ear')) {
        const side = Math.sign(ear.position.x);
        const ray = new Raycaster(
          new Vector3(side * 150, ear.position.y, 4),
          new Vector3(-side, 0, 0),
        );
        const [first] = ray.intersectObjects([ear, ...locks], false);
        assert.equal(first.object.name, 'ear');
      }
    },
  );

  test(
    style +
      ' keeps both soles on the floor and the same face and suit in both views',
    () => {
      const landmarks = (['capsule', 'neck'] as const).map((profile) => {
        const model = human(data, style, profile);
        model.update();
        const find = (name: string) =>
          model.root.getObjectsByProperty('name', name);
        assert.equal(find('eye').length, 2);
        assert.equal(find('ear').length, 2);
        for (const ear of find('ear')) {
          const box = new Box3().setFromObject(ear, true);
          const reach = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
          assert.ok(
            reach > 64 && reach < 70,
            'small rim peeking out beyond the temple',
          );
          assert.ok(box.min.y > 338 && box.max.y < 370);
          const side = Math.sign(ear.position.x);
          const exposure = (z: number) => {
            const ray = new Raycaster(
              new Vector3(side * 150, ear.position.y, z),
              new Vector3(-side, 0, 0),
            );
            const [temple] = ray.intersectObject(find('head')[0], false);
            const [rim] = ray.intersectObject(ear, false);
            assert.ok(temple && rim);
            return temple.distance - rim.distance;
          };
          assert.ok(exposure(16) < 0, 'front edge tucked inside the temple');
          assert.ok(exposure(4) > 4, 'back rim visible above the skin');
        }
        assert.equal(find('sole').length, 2);
        for (const foot of find('sole')) {
          assert.ok(
            Math.abs(new Box3().setFromObject(foot, true).min.y) < 0.01,
          );
        }
        const bounds = new Box3().setFromObject(model.root, true);
        assert.ok(
          bounds.min.y >= -0.01 && bounds.max.y < 520 && bounds.max.y > 460,
        );
        return ['ear', 'eye', 'smile', 'suit', 'sole', 'lock'].flatMap((name) =>
          find(name).map((m) => new Box3().setFromObject(m, true)),
        );
      });
      assert.deepEqual(landmarks[0], landmarks[1]);
    },
  );
}
