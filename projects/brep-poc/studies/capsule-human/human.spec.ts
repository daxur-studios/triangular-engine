import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import { human, solid, type Data } from './human.ts';

const data: Data = JSON.parse(
  readFileSync('artifacts/capsule-human/parts.json', 'utf8'),
);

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
          assert.ok(
            depth(find('head')[0] as Mesh, ear.position.x, ear.position.y) >
              ear.position.z,
          );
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
        return ['ear', 'eye', 'smile', 'suit', 'sole'].flatMap((name) =>
          find(name).map((m) => new Box3().setFromObject(m, true)),
        );
      });
      assert.deepEqual(landmarks[0], landmarks[1]);
    },
  );
}
