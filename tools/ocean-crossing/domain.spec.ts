import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { crossing, domain, elevation } from './domain.ts';

for (const shape of ['planet', 'cylinder', 'plane'] as const) {
  const body = domain(shape, 6371000);
  test(shape + ' descent preserves height and both sides of the waterline', () => {
    for (const h of [body.top, 20, 0.021, -0.021, -3]) {
      const {wet, hit} = crossing(body, h, 0.01, [0, -Math.sign(h), 0]);
      assert.equal(wet, h < 0);
      assert.ok(Math.abs(hit - Math.abs(h)) < 1e-7);
    }
    assert.ok(crossing(body, 0.1, 0.5, [0, -1, 0]).wet);
    assert.ok(!crossing(body, -0.1, 0.5, [0, 1, 0]).wet);
    assert.equal(elevation(0.72, body.top), 0);
    assert.ok(Math.abs(elevation(0, body.top) - body.top) < 1e-7);
  });
}
test('grazing rays and distant cylinder wall', () => {
  const ring = domain('cylinder', 400);
  assert.equal(crossing(ring, 0, 0.4, [0,1,0]).hit, 800);
  assert.equal(crossing(ring, 4, 0.4, [0,0,-1]).hit, Infinity);
  assert.equal(crossing(domain('planet', 400), 4, 0.4, [1,0,0]).hit, Infinity);
  assert.equal(crossing(domain('plane', 1), 4, 0.4, [1,0,0]).hit, Infinity);
  assert.throws(() => domain('planet', 0), RangeError);
});
