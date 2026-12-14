import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Box3, Mesh, Vector3 } from 'three';
import { human, solid, type Data } from './human.ts';
import { motion } from './action.ts';
import { catSize, length, take } from './trail.ts';
import { kitty } from '../capsule-kitty/kitty.ts';
import { fitPaws, runFrame, walkFrame } from '../capsule-kitty/walk.ts';
import { layout } from '../capsule-kitty/layout.ts';

test('each cat traces the turns its astronaut took, a few steps behind', () => {
  for (const [start, lag] of [
    [0, 3.02],
    [6, 1.23],
  ]) {
    for (let i = 0; i < 28; i++) {
      const t = start + i / 10;
      const { hero } = take(t);
      const { cat } = take(t + lag);
      assert.ok(Math.hypot(cat.x - hero.x, cat.z - 225 - hero.z) < 0.001);
      assert.ok(Math.abs(cat.yaw - hero.yaw) < 0.0001);
    }
  }
  assert.deepEqual(take(length), take(0));
});

test('stance travels backwards at trail speed for both gaits and both actors', () => {
  for (const [offset, speed, sample] of [
    [0, 113, walkFrame],
    [6, 336, runFrame],
  ] as const) {
    let boots = 0,
      paws = 0;
    for (let i = 0; i < 125; i++) {
      const t = offset + i / 40;
      const a = take(t),
        b = take(t + 0.001);
      const u = motion(a.action),
        v = motion(b.action);
      for (const s of [-1, 1]) {
        const p = u.legs(s),
          q = v.legs(s);
        if (!p.rise && !q.rise) {
          assert.ok(Math.abs(q.z - p.z + speed * 0.001) < 0.001);
          boots++;
        }
      }
      const current = sample(a.phase, 1, 1);
      const next = sample(b.phase, 1, 1);
      current.offsets.forEach((p, j) => {
        const q = next.offsets[j];
        if (!p.y && !q.y) {
          assert.ok(Math.abs((q.z - p.z) * catSize + speed * 0.001) < 0.001);
          paws++;
        }
      });
    }
    assert.ok(boots > 60 && paws > 90);
  }
});

test('the wave clears the eyes, the cat jumps in reply and both actors settle', () => {
  const data = JSON.parse(
    readFileSync('artifacts/capsule-human/parts.json', 'utf8'),
  );
  const actor = human(data, 'pigtails', 'neck');
  const find = (name: string) => actor.root.getObjectsByProperty('name', name);
  const soles = find('sole');
  const glove = find('glove')[0];
  const eye = find('eye')[0];
  for (let i = 0; i <= 40; i++) {
    const time = 12 + i * 0.06;
    actor.update(time, take(time).action);
    const hand = glove.getWorldPosition(new Vector3());
    const centre = eye.getWorldPosition(new Vector3());
    assert.ok(hand.distanceTo(centre) > 48);
    if (i === 20) assert.ok(hand.y > 290);
  }
  assert.equal(take(13.6).emotion, 'excited');
  actor.update(15.1, take(15.1).action);
  assert.equal(take(15.1).gait, 'jump');
  for (const foot of soles)
    assert.ok(new Box3().setFromObject(foot, true).min.y > 55);
  actor.update(17.8, take(17.8).action);
  assert.equal(take(17.8).seat, 1);
  assert.equal(take(17.8).emotion, 'happy');
  for (const foot of soles)
    assert.ok(Math.abs(new Box3().setFromObject(foot, true).min.y) < 0.01);
  actor.update();
  assert.ok(glove.getWorldPosition(new Vector3()).y < 160);
});

test('a moving cat still shades its eyes and face in the same local coordinates', () => {
  const data: Record<string, Data['boot']> = JSON.parse(
    readFileSync('artifacts/capsule-kitty/parts.json', 'utf8'),
  );
  const parts = Object.fromEntries(
    ['body10', 'ear'].map((k) => [k, solid(data[k])]),
  );
  const cat = kitty(parts, {
    girth: 1,
    fur: '#f1b180',
    size: catSize,
    tux: false,
    muzzle: false,
    running: false,
    gear: false,
  });
  const targets = [2, 7, 12, 18].map(y => ({y, z: -y}));
  assert.deepEqual(cat.pose(0, 1, .75, 'idle', 0, false, undefined, targets)!
    .offsets.map(v => v.y), [2, 7, 12, 18]);
  for (const t of [1, 8, 13, 17]) {
    const shot = take(t);
    cat.position.set(shot.cat.x, 0, shot.cat.z);
    cat.rotation.y = shot.cat.yaw;
    cat.pose(shot.phase, 1, 0.75, shot.gait, shot.seat, false, {
      emotion: shot.emotion,
      seconds: shot.age,
    });
    const p = new Vector3(0, 204, 147);
    cat.traverse((o) => {
      if (o instanceof Mesh) {
        const world = cat.localToWorld(p.clone());
        assert.ok(
          world.applyMatrix4(o.material.uniforms.toCat.value).distanceTo(p) <
            0.001,
        );
      }
    });
  }
});

test('uniform metre scale preserves shadow radii and an external leg drive releases cleanly', () => {
  const actor = human(JSON.parse(readFileSync('artifacts/capsule-human/parts.json','utf8')), 'shaggy', 'neck');
  const sole = actor.root.getObjectByName('sole') as Mesh;
  const radius = () => (sole.material as import('three').ShaderMaterial).uniforms.shade.value[0].w;
  actor.update();
  const r = radius();
  actor.root.scale.setScalar(.004);
  const limb = {rise: 35, z: 20, swing: .5, elbow: -.45};
  actor.update(0, {...take(0).action, limbs:[limb, limb]});
  assert.ok(Math.abs(radius() - r * .004) < 1e-6);
  assert.ok(new Box3().setFromObject(sole, true).min.y > .13);
  actor.update();
  assert.ok(Math.abs(new Box3().setFromObject(sole, true).min.y) < .001);
});

test('a planted boot follows the supplied knee angle without pinching or shifting the sole', () => {
  const hero = human(JSON.parse(readFileSync('artifacts/capsule-human/parts.json','utf8')), 'shaggy', 'neck');
  const leg = hero.root.getObjectByName('leg') as Mesh;
  const sole = hero.root.getObjectByName('sole') as Mesh;
  const pos = leg.geometry.getAttribute('position');
  const rest = pos.array.slice();
  const ring = (i: number) => {
    const p = new Vector3().fromBufferAttribute(pos, i*19);
    const q = new Vector3().fromBufferAttribute(pos, i*19 + 9);
    assert.ok(Math.abs(p.distanceTo(q) - 21.2) < .001);
    return p.lerp(q, .5);
  };
  for (const flexion of [0, 1.4, .6, 0]) {
    const limb = {rise: 0, z: -32, swing: 0, elbow: 0, flexion};
    hero.update(0, {gait:'stand', phase:0, look:0, wave:10, hop:0,
      limbs:[limb,limb], floor:(x,z)=> .16*z});
    const angle = (i: number) => {
      const v = ring(i+6).sub(ring(i));
      return Math.atan2(v.z, -v.y);
    };
    assert.ok(Math.abs(angle(0) - angle(26) - flexion) < .001);
    for (let i = 0; i <= 32; i++) ring(i);
    const p = sole.localToWorld(new Vector3(0,-6,0));
    assert.ok(Math.abs(p.y - .16*p.z) < .01);
  }
  hero.update();
  assert.deepEqual(pos.array, rest);
});

test('forelegs fold backwards and hind legs forwards without moving the pads or spine', () => {
  const data = JSON.parse(readFileSync('artifacts/capsule-kitty/parts.json','utf8'));
  const cat = kitty({body10: solid(data.body10), ear: solid(data.ear)}, {
    girth: 1, size: 1, fur: '#f1b180', tux: false, muzzle: false, running: false, gear: false,
  });
  const body = cat.children[0] as Mesh;
  const pos = body.geometry.getAttribute('position'), rest = body.geometry.getAttribute('rest');
  const pose = (angles: number[]) => cat.pose(.25,1,.75,'walk',0,false,undefined,
    angles.map(flexion => ({y:0, z:0, flexion})));
  pose([0,0,0,0]);
  const flat = pos.clone();
  pose([-1,1,-1,1]);
  const peaks = [0,0,0,0];
  for (let i = 0; i < pos.count; i++) {
    const y = rest.getY(i) + body.position.y;
    const dz = pos.getZ(i) - flat.getZ(i);
    if (y <= 28 || y >= 103) assert.equal(dz,0);
    const front = rest.getZ(i) > 0;
    const foot = (rest.getX(i) > 0 ? 0 : 2) + (front ? 0 : 1);
    peaks[foot] = Math.max(peaks[foot], front ? -dz : dz);
  }
  assert.ok(Math.min(...peaks) > 10);
  pose([0,0,0,0]);
  assert.deepEqual(pos.array,flat.array);
});

test('soles and soft pads fit a two-axis grade, swing clear and release on flat ground', () => {
  const hero = human(JSON.parse(readFileSync('artifacts/capsule-human/parts.json','utf8')), 'shaggy', 'neck');
  const data = JSON.parse(readFileSync('artifacts/capsule-kitty/parts.json','utf8'));
  const cat = kitty({body10: solid(data.body10), ear: solid(data.ear)}, {
    girth: 1, size: 1, fur: '#f1b180', tux: false, muzzle: false, running: false, gear: false,
  });
  const body = cat.children[0] as Mesh;
  const rest = body.geometry.getAttribute('rest');
  const soles = hero.root.getObjectsByProperty('name', 'sole') as Mesh[];
  for (const sign of [1, -1, 0]) {
    const ground = (x: number, z: number) => sign * (.14 * x + .25 * z - 5);
    const floor = sign ? ground : undefined;
    const action = {gait:'walk' as const,phase:.79,look:0,wave:10,hop:0,floor};
    hero.update(0,action);
    for (const sole of soles) {
      for (const [x,z] of [[0,0],[34,0],[0,-34],[0,34]]) {
        const p = sole.localToWorld(new Vector3(x,-6,z));
        const leg = motion(action).legs(Math.sign(p.x));
        assert.ok(Math.abs(p.y - ground(p.x,p.z) - leg.rise) < .01);
      }
    }
    cat.pose(0,1,.75,'idle',0,false,undefined,undefined,floor);
    const pads = new Set<number>();
    const p = new Vector3();
    for (let i=0;i<rest.count;i++) {
      if (rest.getY(i) + body.position.y > .01) continue;
      p.fromBufferAttribute(body.geometry.getAttribute('position'),i).add(body.position);
      pads.add(Math.sign(p.x) + 2*Math.sign(p.z));
      assert.ok(Math.abs(p.y - ground(p.x,p.z)) < .03, 'each pad follows its own contact plane');
    }
    assert.equal(pads.size,4);
    const frame = walkFrame(.79,1,1);
    const lifts = frame.offsets.map(o=>o.y);
    const legs = layout(1,false).legs;
    fitPaws(frame,legs,ground,false);
    frame.offsets.forEach((o,i)=>{
      const [x,,z] = legs[i].paw;
      assert.ok(Math.abs(o.y - ground(x+o.x,z+o.z) - lifts[i]) < .01);
    });
  }
});
