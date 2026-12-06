import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { catAttachments, joinedTail, originalLegs } from './joined-cat-rest.ts';

test('attachment points follow CAD length and radius without changing paw height', () => {
  const neutral = catAttachments(900, 280);
  assert.deepEqual(neutral.legs.map(leg => leg.ankle), originalLegs.map(leg => leg.ankle));
  assert.deepEqual(neutral.tail, joinedTail);

  const changed = catAttachments(1100, 320);
  for (let i = 0; i < 4; i += 1) {
    assert.ok(Math.abs(changed.legs[i].ankle[0] - originalLegs[i].ankle[0] * 320 / 280) < 1e-12);
    assert.equal(changed.legs[i].ankle[1], originalLegs[i].ankle[1]);
    assert.ok(Math.abs(changed.legs[i].ankle[2] - originalLegs[i].ankle[2] + (i >= 2 ? 0.2 : 0)) < 1e-12);
    assert.ok(Math.abs(changed.tail[i][2] - joinedTail[i][2] + 0.2) < 1e-12);
  }
});
