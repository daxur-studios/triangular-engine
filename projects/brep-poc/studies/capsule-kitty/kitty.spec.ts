import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Mesh, Raycaster, type ShaderMaterial, TorusGeometry, Vector3 } from 'three';
import { OcctKernel } from 'occt-wasm';
import { mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import capsule from './body.brep.ts';
import { parts as solids } from './parts.ts';
import { skin } from './skin.ts';
import { kitty, type Options } from './kitty.ts';
import { cadence, expression, idleFrame, gaze, jumpFrame, runFrame, walkFrame } from './walk.ts';
import { loafMotion } from './loaf.ts';
import { wakePose } from './stretch.ts';
import { layout } from './layout.ts';
import { emotions, expressionAt, reactBody } from './reaction.ts';
import { voice, rate } from './voice.ts';
import { backHairs, coats } from './coat.ts';

test('idle hip and tail controls bend the back without moving the paw targets', () => {
  const rest = idleFrame(.2,1,1);
  reactBody(rest,{emotion:'neutral',seconds:0});
  for (const weight of [-1,0,1]) {
    const frame = idleFrame(.2,1,1);
    reactBody(frame,{emotion:'neutral',seconds:0,haunches:weight,tailSweep:weight});
    assert.deepEqual(frame.offsets,rest.offsets);
    assert.equal(Math.sign(frame.pitch-rest.pitch),weight);
    assert.equal(Math.sign(frame.tailYaw-rest.tailYaw),weight);
    if (!weight) assert.deepEqual(frame,rest);
  }
});

const parts = Object.fromEntries(
  ['ear', 'paw', 'tank', 'visor', ...Array.from({ length: 7 }, (_, i) => 'body' + (i + 8))].map((k) => [
    k,
    new BufferGeometry(),
  ]),
);
registerKernel('occt-wasm', OcctWasmAdapter.fromKernel(await OcctKernel.init()));
for (let i = 8; i <= 14; i++) {
  withScope((scope) => {
    const body = scope.register(capsule({ girth: i / 10 }));
    const { vertices, triangles } = mesh(body, { tolerance: 0.12, angularTolerance: 0.14 });
    parts['body' + i]
      .setAttribute('position', new Float32BufferAttribute(vertices, 3))
      .setIndex(Array.from(triangles))
      .rotateX(-Math.PI / 2);
  });
}
const settings: Options = {
  girth: 1,
  size: 1,
  fur: '#302d31',
  tux: true,
  muzzle: false,
  running: true,
  gear: true,
};

test('each voice starts and finishes quietly, plays once and has its own contour', () => {
  const durations = new Set<number>();
  for (const id of emotions) {
    if (id === 'neutral') continue;
    const pcm = voice(id);
    assert.deepEqual(pcm,voice(id));
    assert.ok(pcm.length > .5*rate && pcm.length < 2*rate);
    assert.ok(pcm.every(x => Math.abs(x)<.65));
    assert.equal(pcm[0],0);
    assert.ok(Math.abs(pcm.at(-1)!)<.002);
    assert.ok(pcm.some(x => Math.abs(x)>.4));
    durations.add(pcm.length);
  }
  assert.equal(durations.size,emotions.length-1);
});

test('the reactions start at neutral and retain their distinct poses after the call', () => {
  const sample = (emotion: typeof emotions[number],seconds=3,side=1) => expressionAt({emotion,seconds},side);
  for (const emotion of emotions) assert.deepEqual(sample(emotion,0),sample('neutral'));
  assert.ok(sample('excited',.19).lift>sample('excited',.36).lift+8);
  assert.ok(sample('excited',.56).lift>sample('excited',.36).lift+8);
  assert.ok(sample('awe').pupil>sample('excited').pupil && sample('awe').round>0);
  assert.ok(sample('angry').scowl>.8 && sample('angry').ear>2);
  assert.equal(sample('happy').joy,1);
  assert.ok(sample('happy').grin>.3);
  assert.equal(sample('goofy',.25).blep,0);
  assert.equal(sample('goofy').blep,1);
  assert.ok(sample('goofy').y*sample('goofy',3,-1).y<0);
});

test('a startle settles, both suspicious eyes track together and only one smug eye winks', () => {
  const pose = (emotion: typeof emotions[number],seconds: number,side=1) => expressionAt({emotion,seconds},side);
  const startle = pose('scared',.145);
  assert.ok(startle.lift>10 && startle.pupil<.6 && startle.alarm>.85);
  assert.ok(pose('scared',1.2).lift<0 && pose('scared',1.2).alarm>.6);
  for (const side of [-1,1]) {
    assert.ok(pose('suspicious',.28,side).x>.5);
    assert.ok(pose('suspicious',.8,side).x<-.5);
  }
  assert.ok(pose('suspicious',1).upper>pose('suspicious',1,-1).upper);
  assert.equal(pose('smug',.8).joy,1);
  assert.equal(pose('smug',.8,-1).joy,0);
  assert.equal(pose('smug',1.2).joy,0);
  assert.equal(pose('smug',1.2).smirk,1);
});

test('curiosity follows a target, sadness wells up and mischief breaks into three chatters', () => {
  const pose = (emotion: typeof emotions[number], seconds: number, side=1) => expressionAt({emotion,seconds},side);
  for (const side of [-1,1]) {
    assert.ok(pose('curious',.3,side).x>.3 && pose('curious',.68,side).x<-.3);
    assert.ok(pose('sad',1.2,side).slope<0 && pose('mischievous',1.2,side).slope>0);
  }
  assert.ok(pose('curious',.3).tilt<-.1 && pose('curious',1.2).tilt>.2);
  assert.equal(pose('sad',.5).tear,0);
  assert.ok(pose('sad',.8).tear>0 && pose('sad',.8).tear<1);
  assert.equal(pose('sad',1.2).tear,1);
  assert.ok(pose('sad',3).pout>.8 && pose('sad',3).lift<0);
  assert.equal(pose('mischievous',.27).fang,0);
  for (const beat of [.49,.69,.9]) {
    assert.ok(pose('mischievous',beat).fang>pose('mischievous',beat-.08).fang);
  }
  assert.ok(pose('mischievous',3).fang>.8);
});

test('reactions keep ears inside the helmet and restore the original face for sleep and neutral', () => {
  const ear = withScope(scope => {
    const { vertices } = mesh(scope.register(solids.ear()),{tolerance:.12,angularTolerance:.14});
    return new BufferGeometry().setAttribute('position',new Float32BufferAttribute(vertices,3)).rotateX(-Math.PI/2);
  });
  for (const girth of [.8,1.4]) {
    const cat = kitty({...parts,ear},{...settings,running:false,girth,muzzle:girth>1});
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry===parts.visor))!;
    const tongue = cat.getObjectByName('tongue')!;
    const tear = cat.getObjectByName('tear')!;
    const ears = tongue.parent!.children.filter(o => o instanceof Mesh && o.geometry===ear);
    assert.equal(ears.length,2);
    const point = new Vector3();
    for (const seat of [0,.55,1]) {
      cat.pose(.12,1,.75,'idle',seat);
      const rest = ears.map(e => e.quaternion.clone());
      for (const emotion of emotions) for (const seconds of [.07,.19,.56,1.2]) {
        cat.pose(.12,1,.75,'idle',seat,false,{emotion,seconds});
        assert.equal(tear.visible,emotion==='sad' && seconds>.54);
        cat.updateMatrixWorld();
        for (const e of ears) {
          const transform = visor.matrixWorld.clone().invert().multiply(e.matrixWorld);
          for (let j=0;j<ear.attributes.position.count;j++) {
            point.fromBufferAttribute(ear.attributes.position,j).applyMatrix4(transform);
            assert.ok(point.length()<166,emotion+' ear crosses glass at '+seat+' girth '+girth);
          }
        }
      }
      cat.pose(.12,1,.75,'idle',seat,false,{emotion:'goofy',seconds:1});
      assert.ok(tongue.visible);
      cat.pose(.12,1,.75,'idle',seat);
      assert.equal(tongue.visible,false);
      assert.equal(tear.visible,false);
      ears.forEach((e,i) => assert.ok(e.quaternion.angleTo(rest[i])<1e-6));
    }
    cat.pose(.12,1,.75,'idle',-1,false,{emotion:'goofy',seconds:1});
    assert.equal(tongue.visible,false);
  }
});

test('every belly has two grounded paws in stride and four at rest', () => {
  for (let i = 8; i <= 14; i++) {
    for (const running of [false, true]) {
      const { legs, middle, height } = layout(i / 10, running);
      assert.ok(Math.abs(middle - height - 54) < 0.01);
      assert.equal(legs.filter((l) => l.paw[1] === 29).length, running ? 2 : 4);
      for (const leg of legs) {
        assert.ok(leg.paw[1] >= 29);
        assert.ok(leg.root[1] > leg.paw[1]);
        assert.equal(Math.abs(leg.paw[2] - leg.root[2]) > 14, running);
      }
    }
  }
});

test('belly changes select a cached solid and resize the belt with it', () => {
  for (const i of [8, 10, 14]) {
    const cat = kitty(parts, { ...settings, girth: i / 10 });
    const belt = cat.children.find(
      (c) => c instanceof Mesh && c.geometry instanceof TorusGeometry && c.geometry.parameters.radius === 1,
    )!;
    const body = cat.children.find((c) => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    body.geometry.computeBoundingBox();
    assert.ok(Math.abs(body.geometry.boundingBox!.max.x - Math.max(108, 10.8 * i)) < 2);
    assert.ok(Math.abs(belt.scale.x - ((108 * i) / 10 + 2)) < 0.01);
    assert.ok(Math.abs(belt.scale.y - (104 + 80 * (i / 10 - 1))) < 0.01);
  }
});

test('the face rides the end of the same capsule at every girth', () => {
  for (let i = 8; i <= 14; i++) {
    const girth = i / 10;
    const { faceOrigin, middle } = layout(girth, false);
    assert.deepEqual(faceOrigin, [0, middle + 48, 147]);
    const cat = kitty(parts, { ...settings, girth, gear: false });
    const bodies: Mesh[] = [];
    cat.traverse((c) => {
      if (c instanceof Mesh && c.geometry.hasAttribute('limb')) bodies.push(c);
    });
    assert.equal(bodies.length, 1);
    bodies[0].geometry.computeBoundingBox();
    assert.ok(bodies[0].geometry.boundingBox!.max.z > 250);
    assert.equal(bodies[0].position.y, middle);
  }
});

test('one closed surface runs through all four legs standing, running and seated, bare and booted', () => {
  for (let i = 8; i <= 14; i++)
    for (const [running,sitting] of [[false,false],[true,false],[false,true]])
      for (const gear of [false, true]) {
        const g = skin(parts['body' + i], i / 10, running, gear, sitting ? 'sit' : 'stand');
        const { position, normal, limb } = g.attributes;
        const count = position.count;
        const edges = new Set<number>();
        const parent = Int32Array.from({ length: count }, (_, i) => i);
        function component(i: number) {
          while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
          }
          return i;
        }
        const ix = g.index!.array;
        const a = new Vector3(),
          b = new Vector3();
        let minDot = 1;
        for (let j = 0; j < ix.length; j++) {
          const u = ix[j],
            v = ix[j % 3 === 2 ? j - 2 : j + 1];
          parent[component(u)] = component(v);
          if (!edges.delete(v * count + u)) edges.add(u * count + v);
          minDot = Math.min(minDot, a.fromBufferAttribute(normal, u).dot(b.fromBufferAttribute(normal, v)));
        }
        assert.equal(edges.size, 0, 'all edges have an opposite neighbour');
        assert.ok(
          parent.every((v) => component(v) === component(0)),
          'no detached parts',
        );
        assert.equal(count - ix.length / 2 + ix.length / 3, 2, 'one closed genus-zero skin');
        assert.ok(minDot > 0.75, 'no sharp reversals in shading');
        const { middle, legs } = layout(i / 10, running, sitting);
        const distances = legs.map(() => Infinity);
        for (let j = 0; j < count; j++) {
          if (limb.getX(j) < 0.95) continue;
          a.fromBufferAttribute(position, j);
          a.y += middle;
          legs.forEach(({ paw }, k) => (distances[k] = Math.min(distances[k], a.distanceTo(b.set(...paw)))));
        }
        assert.ok(
          distances.every((d) => d < 35),
          'the skin reaches every paw',
        );
        if (!gear) {
          g.computeBoundingBox();
          assert.ok(Math.abs(g.boundingBox!.min.y + middle) < 0.01);
        }
      }
});

test('standing hind legs taper gradually into the socks at every girth', () => {
  for (let i = 8; i <= 14; i++) {
    const { middle, legs } = layout(i / 10, false);
    const geometry = skin(parts['body' + i], i / 10, false, false);
    const p = geometry.attributes.position;
    for (const { front, side, paw } of legs) {
      if (front) continue;
      // Measure the back edge just above the sock and up to the rump.
      const offsets = [40, 50, 60].map((height) => {
        let rear = -Infinity;
        for (let j = 0; j < p.count; j++) {
          if (side * p.getX(j) > 0 && Math.abs(p.getY(j) + middle - height) < 2) {
            rear = Math.max(rear, paw[2] - p.getZ(j));
          }
        }
        return rear;
      });
      assert.ok(offsets[0] > 23 && offsets[0] < 26, 'ankle centred above the paw');
      for (let k = 1; k < offsets.length; k++) {
        const flare = offsets[k] - offsets[k - 1];
        assert.ok(flare >= 0 && flare < 4, 'no abrupt bulge above the ankle');
      }
    }
    geometry.dispose();
  }
});

test('changing coat or size preserves the local shapes and pose', () => {
  const snapshot = (options: Options) => {
    const cat = kitty(parts, options);
    assert.equal(cat.scale.x, options.size);
    const transforms: number[][] = [];
    cat.traverse((c) => {
      if (c instanceof Mesh) {
        c.updateMatrix();
        transforms.push([...c.matrix.elements, c.geometry.attributes.position?.count ?? 0]);
      }
    });
    return transforms;
  };
  assert.deepEqual(snapshot(settings), snapshot({ ...settings, size: 0.65, tux: false, fur: '#efc490' }));
});

test('walk cycles have level support, constant ground speed and a seamless return', () => {
  for (let i = 8; i <= 14; i++) {
    const girth = i / 10;
    const start = walkFrame(0, girth, 1);
    const end = walkFrame(1, girth, 1);
    start.offsets.forEach((p, j) => assert.ok(p.distanceTo(end.offsets[j]) < 1e-9));
    let speed = 0;
    for (let k = 0; k < 200; k++) {
      const { offsets } = walkFrame(k / 200, girth, 1);
      const next = walkFrame((k + 1) / 200, girth, 1);
      assert.ok(offsets.filter(p => p.y < 1e-8).length >= 2);
      offsets.forEach((p,j) => {
        assert.ok(p.y >= 0);
        const q = next.offsets[j];
        if (p.y < 1e-8 && q.y < 1e-8) {
          speed ||= p.z - q.z;
          assert.ok(Math.abs(p.z - q.z - speed) < 1e-8 && speed > 0);
        }
      });
    }
  }
  assert.ok(cadence(1.4) < cadence(.8));
  assert.ok(walkFrame(0, 1.4, 1).offsets[0].z < walkFrame(0, .8, 1).offsets[0].z);
});

test('pupils bounce independently on the eyes and can be locked', () => {
  for (const side of [-1,1]) {
    const neutral = gaze(0,side,0);
    let excursion = 0;
    for (let k=0; k<=100; k++) {
      const direction = gaze(k/100,side,1.5);
      assert.ok(Math.abs(direction.length()-1) < 1e-8 && direction.z > .6);
      assert.deepEqual(gaze(k/100,side,0),neutral);
      excursion = Math.max(excursion, direction.angleTo(neutral));
    }
    assert.ok(excursion > .25 && excursion < .65);
    assert.ok(gaze(0,side,1).distanceTo(gaze(1,side,1)) < 1e-9);
  }
  assert.ok(Math.abs(gaze(0,1,1).y - gaze(0,-1,1).y) > .02);
});

test('a bounding stride lands in order, drives back at constant speed and has a flight phase', () => {
  for (let i=8; i<=14; i++) {
    const girth = i/10;
    assert.ok(cadence(girth,'run') > cadence(girth));
    const start = runFrame(0,girth,1);
    const end = runFrame(1,girth,1);
    assert.ok(start.shift.distanceTo(end.shift) < 1e-9);
    start.offsets.forEach((p,j) => assert.ok(p.distanceTo(end.offsets[j]) < 1e-9));
    const landings: number[] = [];
    let speed = 0, flight = 0;
    for (let k=0; k<200; k++) {
      const frame = runFrame(k/200,girth,1);
      const prev = runFrame((k-1)/200,girth,1);
      if (frame.offsets.every(p => p.y > 0)) flight++;
      frame.offsets.forEach((p,j) => {
        assert.ok(p.y >= 0);
        if (p.y > 1e-8) return;
        const q = prev.offsets[j];
        if (q.y > 1e-8) landings.push(j);
        else {
          speed ||= q.z - p.z;
          assert.ok(speed > 0 && Math.abs(q.z-p.z-speed) < 1e-8);
        }
      });
    }
    assert.deepEqual(landings,[0,2,1,3]);
    assert.ok(flight >= 45 && flight < 70);
    const apex = runFrame(.86,girth,1);
    assert.ok(apex.shift.y > 28 && apex.offsets.every(p => p.y > 10));
  }
  assert.ok(cadence(1.4,'run') < cadence(.8,'run'));
});

test('jump crouches, pushes off the back feet, catches on the front and settles to rest', () => {
  for (let i=8; i<=14; i++) {
    const sample = (phase: number) => jumpFrame(phase, i/10, 1);
    assert.deepEqual(sample(0), sample(1));
    assert.equal(sample(0).shift.length(), 0);
    assert.ok(sample(.19).shift.y < -15);
    const events: number[] = [];
    for (let k=1; k<=500; k++) {
      const frame = sample(k/500);
      const prev = sample((k-1)/500);
      frame.offsets.forEach((p,j) => {
        assert.ok(p.y >= 0);
        const planted = p.y < 1e-8;
        if (planted !== (prev.offsets[j].y < 1e-8)) events.push((planted ? -1 : 1) * (j+1));
        if (planted) assert.ok(p.length() < 1e-8 && Math.abs(frame.ankle[j]) < 1e-8);
      });
    }
    assert.deepEqual(events, [1,3,2,4,-1,-3,-2,-4]);
    const peak = sample(.41);
    assert.ok(peak.shift.y > 100 && peak.offsets.every(p => p.y > peak.shift.y));
    assert.ok(Math.abs(sample(.33).shift.y - sample(.49).shift.y) < 1e-8);
    assert.ok(sample(.62).shift.y < -14 && sample(.665).bellyY < 0 && sample(.795).bellyY > 0);
    assert.ok(jumpFrame(.665, i/10, 0).bellyY === 0);
    assert.deepEqual(sample(.99), sample(0));
  }
  assert.ok(jumpFrame(.41, 1.4, 1).shift.y < jumpFrame(.41, .8, 1).shift.y);
  assert.ok(jumpFrame(.665, 1.4, 1).bellyY < jumpFrame(.665, .8, 1).bellyY);
  assert.ok(cadence(1.4,'jump') < cadence(.8,'jump'));
});

test('pupils react to jump impulses then come to rest', () => {
  for (const side of [-1,1]) {
    const rest = gaze(0,side,0);
    for (const t of [0,.16,.95,1]) assert.deepEqual(gaze(t,side,.75,'jump'),rest);
    for (const t of [.25,.6]) {
      assert.deepEqual(gaze(t,side,0,'jump'),rest);
      const angle = gaze(t,side,.75,'jump').angleTo(rest);
      assert.ok(angle > .08 && angle < .2);
    }
  }
});

test('idle breath, blinks and asymmetric ear flicks loop without moving the paws', () => {
  for (const girth of [.8,1,1.4]) {
    const sample = (t: number) => idleFrame(t,girth,1);
    assert.deepEqual(sample(0),sample(1));
    assert.ok(sample(.125).shift.y > sample(.375).shift.y);
    for (let k=0;k<100;k++) assert.ok(sample(k/100).offsets.every(p => !p.length()));
  }
  for (const s of [-1,1]) {
    assert.deepEqual(expression(0,s),expression(1,s));
    assert.equal(expression(.16,s).blink,1);
    assert.equal(expression(.72,s).blink,1);
    assert.equal(expression(.31,s).blink,0);
    assert.deepEqual(gaze(.31,s,0,'idle'),gaze(0,s,0));
    assert.ok(gaze(.31,s,.75,'idle').x < gaze(.61,s,.75,'idle').x);
  }
  assert.ok(expression(.216,-1).ear > expression(.216,1).ear);
  assert.ok(expression(.484,1).ear > expression(.484,-1).ear);
});

test('coat variations repeat, and all the white hairs fit the lower back', () => {
  assert.deepEqual(backHairs(9),backHairs(9));
  assert.notDeepEqual(backHairs(9),backHairs(10));
  for (let seed=1; seed<=99; seed++) {
    const hairs = backHairs(seed);
    assert.equal(hairs.length,16);
    for (const hair of hairs) {
      assert.ok(hair.y < -66 && hair.y-hair.z > -166);
      assert.ok(Math.abs(hair.x)+Math.abs(hair.w)+3 < 66);
    }
  }
});

test('Felix and Mezi keep their markings, eye order and whiskers when posing under glass', () => {
  for (const look of [coats.felix,coats.mezi]) {
    const cat = kitty(parts,{...settings,running:false,coat:look,fur:look.fur,tux:undefined});
    const skin = cat.children.find(o => o instanceof Mesh && o.geometry.hasAttribute('limb')) as Mesh;
    const material = skin.material as ShaderMaterial;
    assert.equal(material.uniforms.pattern.value,1);
    assert.equal(material.defines[look.label.toUpperCase()],1);
    const eyes: Mesh[] = [];
    cat.traverse(o => {
      if (o instanceof Mesh && o.material.uniforms.gaze) eyes.push(o);
    });
    eyes.sort((a,b) => a.parent!.position.x-b.parent!.position.x);
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry===parts.visor))!;
    const whiskers = cat.getObjectByName('tongue')!.parent!.children.filter(
      (o): o is Mesh => o instanceof Mesh && o.geometry.type==='TubeGeometry');
    assert.equal(whiskers.length,10);
    const p = new Vector3();
    for (const seat of [0,.5,1]) {
      cat.pose(.2,1,.75,'idle',seat,false,{emotion:'curious',seconds:.8});
      cat.updateMatrixWorld();
      assert.deepEqual(eyes.map(e => (e.material as ShaderMaterial).uniforms.base.value.getHexString()),
        look === coats.felix ? ['eaba4d','eaba4d'] : ['bc804c','97d6f5']);
      for (const eye of eyes) {
        const pivot = eye.parent!.children.find(o => o!==eye)!;
        const gaze = (eye.material as ShaderMaterial).uniforms.gaze.value;
        assert.ok(p.set(0,0,1).applyQuaternion(pivot.quaternion).distanceTo(gaze)<1e-6);
      }
      for (const wire of whiskers) {
        const toVisor = visor.matrixWorld.clone().invert().multiply(wire.matrixWorld);
        const pos = wire.geometry.attributes.position;
        for (let i=0;i<pos.count;i++) {
          p.fromBufferAttribute(pos,i).applyMatrix4(toVisor);
          assert.ok(p.length()<166,look.label+' whisker at '+p.length()+' for seat '+seat);
        }
      }
    }
  }
});

test('Salem tracks each pupil with a hazel iris and tucks his chest ruff above the floor', () => {
  const cat = kitty(parts,{...settings,tux:false,gear:false,girth:.8,running:false,
    fur:coats.salem.fur,coat:{...coats.salem,mane:1}});
  const mane = cat.getObjectByName('Mane') as Mesh;
  const pos = mane.geometry.attributes.position;
  const rest = pos.array.slice();
  const eyes: Mesh[] = [];
  cat.traverse(o => {
    if (o instanceof Mesh && o.material.uniforms.gaze) eyes.push(o);
  });
  assert.equal(eyes.length,2);
  for (const seat of [-1,-.4,0,1]) {
    cat.pose(.25,1,.75,'idle',seat,seat<0,{emotion:'mischievous',seconds:1.2});
    cat.updateMatrixWorld();
    const p = new Vector3();
    for (let i=0;i<pos.count;i++) assert.ok(p.fromBufferAttribute(pos,i).applyMatrix4(mane.matrixWorld).y>=0);
    if (seat>=0) assert.deepEqual(pos.array,rest);
    for (const eye of eyes) {
      const direction = (eye.material as ShaderMaterial).uniforms.gaze.value;
      const pivot = eye.parent!.children.find(o => o!==eye)!;
      assert.ok(p.set(0,0,1).applyQuaternion(pivot.quaternion).distanceTo(direction)<1e-6);
    }
  }
  const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
  cat.adjustCoat({seed:42});
  assert.deepEqual((body.material as ShaderMaterial).uniforms.hairs.value,backHairs(42,true));
  for (const h of backHairs(42,true)) assert.ok(h.z>22 && h.y-h.z>-168);
});

test('the little lion has its own coat and a mane that stays under the visor', () => {
  const point = new Vector3();
  for (const girth of [.8,1,1.4]) {
    const cat = kitty(parts, {...settings, running:false, girth, tux:false, fur:coats.lion.fur,
      coat:{...coats.lion,mane:1}});
    const mane = cat.getObjectByName('Mane') as Mesh;
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry === parts.visor))!;
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const {hairCount, hairs} = (body.material as ShaderMaterial).uniforms;
    assert.equal(hairCount.value,6);
    assert.deepEqual(hairs.value,backHairs(1));
    for (const posture of [-1,-.5,0,.5,1]) {
      cat.pose(.29, 1, .75, 'idle', posture);
      cat.updateMatrixWorld();
      const transform = visor.matrixWorld.clone().invert().multiply(mane.matrixWorld);
      const position = mane.geometry.getAttribute('position');
      let max = 0;
      for (let i=0; i<position.count; i++) {
        point.fromBufferAttribute(position,i).applyMatrix4(transform);
        if (point.z >= -109) max = Math.max(max,point.length());
      }
      assert.ok(max<166, 'fur at '+max+' for girth '+girth+', posture '+posture);
    }
    const original = hairs.value;
    cat.adjustCoat({hairs:12, mane:0});
    assert.equal(mane.visible,false);
    assert.equal(hairCount.value,12);
    assert.equal(hairs.value,original);
    cat.adjustCoat({seed:2, mane:.7});
    assert.equal(mane.visible,true);
    assert.deepEqual(hairs.value,backHairs(2));
    assert.equal(body.parent,cat);
  }
});

test('longhair locks follow the skin and tail and adjust independently', () => {
  const cat = kitty(parts,{...settings, running:false, gear:false, tux:false, coat:coats.longhair});
  const body = cat.getObjectByName('Body fur') as Mesh;
  const skin = body.parent as Mesh;
  const plume = cat.getObjectByName('Plume') as Mesh;
  const ears = cat.getObjectsByProperty('name','Ear tufts') as Mesh[];
  assert.equal(ears.length,2);
  assert.ok(ears.every(e => (e.parent as Mesh).geometry === parts.ear));
  const coat = body.geometry.getAttribute('coatPosition').array.slice();
  const locks = body.geometry.getAttribute('position'), tail = plume.geometry.getAttribute('position');
  const rest = locks.array.slice(), raised = tail.array.slice();
  cat.pose(.24,1,.75,'run');
  assert.notDeepEqual(locks.array,rest);
  assert.deepEqual(body.geometry.getAttribute('coatPosition').array,coat);
  cat.adjustCoat({plume:1});
  const full = tail.array.slice();
  assert.notDeepEqual(full,raised);
  for (const seat of [-1,-.55,.5,.75,1]) {
    cat.pose(.29,1,.75,'idle',seat,false,{emotion:'sad',seconds:1.2});
    cat.updateMatrixWorld();
    const p = new Vector3();
    for (let i=0;i<tail.count;i++) {
      p.fromBufferAttribute(tail,i).applyMatrix4(plume.matrixWorld);
      assert.ok(p.y>=0,'plume below floor at '+seat);
    }
  }
  cat.pose(null);
  assert.deepEqual(tail.array,full);
  cat.adjustCoat({length:0,tufts:0});
  assert.ok(!body.visible && plume.visible);
  assert.equal(cat.getObjectByName('Ear tufts'),undefined);
  cat.adjustCoat({length:.4,plume:0,tufts:.5});
  assert.ok(body.visible && !plume.visible);
  assert.equal(cat.getObjectsByProperty('name','Ear tufts').length,2);
  assert.equal(body.parent,skin);
  assert.equal(body.material,skin.material);
});

test('longhair ear tufts fold inside the glass for animated expressions', () => {
  const point = new Vector3();
  for (const girth of [.8,1.4]) {
    const cat = kitty(parts,{...settings, running:false, girth, coat:{tufts:1,length:1}});
    assert.equal(cat.getObjectByName('Body fur'),undefined);
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry === parts.visor))!;
    const tufts = cat.getObjectsByProperty('name','Ear tufts') as Mesh[];
    assert.equal(tufts.length,2);
    for (const seat of [-1,0,.5,1]) for (const emotion of ['neutral','sad','angry','curious'] as const) {
      cat.pose(.29,1,.75,'idle',seat,false,{emotion,seconds:1.2});
      cat.updateMatrixWorld();
      for (const tuft of tufts) {
        const local = visor.matrixWorld.clone().invert().multiply(tuft.matrixWorld);
        const position = tuft.geometry.getAttribute('position');
        for (let i=0;i<position.count;i++) {
          point.fromBufferAttribute(position,i).applyMatrix4(local);
          assert.ok(point.length()<166,emotion+' tuft crosses visor at '+seat);
        }
      }
    }
  }
});

test('the under-tail X stays on the coat through walking and sitting without extra meshes', () => {
  for (const girth of [.8, 1, 1.4]) {
    const cat = kitty(parts, {...settings, running:false, gear:girth === 1, girth});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    assert.equal(body.children.length, 0);
    const {tailMark} = (body.material as ShaderMaterial).uniforms;
    const {x, y, w: radius} = tailMark.value;
    assert.equal(x, 0);
    assert.equal(y, -21);
    const rest = body.geometry.getAttribute('rest');
    // The coat stretches on sitting. Track the closest sample to the centre,
    // since a vertex on the fringe can move beyond the stroke radius.
    let anchor = -1, nearest = Infinity;
    for (let i = 0; i < rest.count; i++) {
      if (rest.getZ(i) >= -180) continue;
      const distance = Math.hypot(rest.getX(i)-x, rest.getY(i)-y);
      if (distance < nearest) { nearest = distance; anchor = i; }
    }
    assert.ok(nearest < radius);
    for (const seat of [0, .45, 1, 0]) {
      cat.pose(.29, 1, .75, seat ? 'idle' : 'walk', seat);
      const coat = body.geometry.getAttribute('coatPosition');
      assert.ok(coat.getZ(anchor) < -160 && Math.hypot(coat.getX(anchor)-x, coat.getY(anchor)-y) < radius);
    }
  }
});

test('seated rump rests on the floor and the four paws stay planted while looking around', () => {
  for (const girth of [.8,1,1.4]) {
    const {middle,legs,faceOrigin} = layout(girth,false,true);
    assert.ok(faceOrigin[1] > layout(girth,false).faceOrigin[1]+18);
    const cat = kitty(parts,{...settings,running:false,gear:false,girth});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const {position,limb,rest} = body.geometry.attributes;
    const seated = skin(parts['body'+Math.round(10*girth)],girth,false,false,'sit');
    assert.deepEqual(seated.index!.array,body.geometry.index!.array);
    const fixed = seated.attributes.position;
    const ears: Mesh[] = [];
    cat.traverse(o => { if (o instanceof Mesh && o.geometry === parts.ear) ears.push(o); });
    const neutral = ears.map(o => o.quaternion.clone());
    for (const t of [0,.16,.216,.31,.484,.61,.72,.88]) {
      cat.pose(t,1.5,.75,'idle',1);
      let seat = Infinity;
      const soles = new Set<number>();
      for (let j=0;j<position.count;j++) {
        const h = position.getY(j) + middle;
        assert.ok(h >= -.001);
        if (limb.getX(j) < .1 && position.getZ(j)<-50) seat = Math.min(seat,h);
        if (h > .01 || limb.getX(j) < 1.9) continue;
        assert.equal(position.getX(j),fixed.getX(j));
        assert.equal(position.getZ(j),fixed.getZ(j));
        legs.forEach(({paw},i) => {
          if (Math.hypot(position.getX(j)-paw[0],position.getZ(j)-paw[2]) < 30) soles.add(i);
        });
      }
      assert.equal(soles.size,4);
      assert.ok(seat < 1);
    }
    cat.pose(null);
    ears.forEach((o,i) => assert.ok(o.quaternion.angleTo(neutral[i]) < 1e-6));
    assert.deepEqual(position.array,rest.array);
  }
});

test('front boots clear the visor and its rim during all gaits', () => {
  const paw = withScope(scope => {
    const boot = scope.register(solids.paw());
    const {vertices} = mesh(boot, {tolerance: .12, angularTolerance: .14});
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices,3)).rotateX(-Math.PI/2);
  });
  const point = new Vector3();
  for (const girth of [.8,.9,1,1.4]) for (const posture of [-1,0,1]) {
    const cat = kitty({...parts,paw}, {...settings, girth, running:false});
    const boots: Mesh[] = [];
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry === parts.visor))!;
    cat.traverse(o => {
      if (o instanceof Mesh && o.geometry === paw && o.position.z > 0) boots.push(o);
    });
    assert.equal(boots.length,2);
    for (const gait of ['walk','run','jump','idle','stretch'] as const) for (let k=0;k<32;k++) {
      const wake = gait==='stretch';
      if (wake && posture !== -1) continue;
      if (posture && gait !== 'idle' && !wake) continue;
      cat.pose(k/32,1.5,.75,wake ? 'idle' : gait,posture * Math.min(1,k/24),wake);
      cat.updateMatrixWorld();
      for (const boot of boots) {
        const local = visor.matrixWorld.clone().invert().multiply(boot.matrixWorld);
        for (let j=0; j<paw.attributes.position.count; j++) {
          point.fromBufferAttribute(paw.attributes.position,j).applyMatrix4(local);
          if (point.z >= -109) assert.ok(point.length() > 166);
          assert.ok(Math.hypot(Math.hypot(point.x,point.y)-124,point.z+108)>12);
        }
      }
    }
  }
});

test('the skin under the belt follows the space kit through a jump', () => {
  for (const girth of [.8,1,1.4]) {
    const cat = kitty(parts, {...settings, girth, running:false});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const belt = cat.children.find(c => c instanceof Mesh && c.geometry instanceof TorusGeometry)!;
    const {position,rest} = body.geometry.attributes;
    const point = new Vector3();
    for (const phase of [.2,.25,.41,.57,.62]) {
      cat.pose(phase,1.5,.75,'jump');
      const inverse = belt.quaternion.clone().invert();
      let samples = 0;
      for (let i=0; i<rest.count; i++) {
        if (Math.abs(rest.getZ(i)+58) > 12 || rest.getY(i) > 0) continue;
        point.fromBufferAttribute(position,i).add(body.position).sub(belt.position).applyQuaternion(inverse);
        point.z -= 58;
        assert.ok(point.distanceTo(new Vector3().fromBufferAttribute(rest,i)) < .001);
        samples++;
      }
      assert.ok(samples > 0);
    }
  }
});

test('all gaits keep planted soles flat and restore the exact standing shape', () => {
  for (const girth of [.8,1,1.4]) {
    const cat = kitty(parts, {...settings, girth, gear:false, running:false});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const { position, rest, normal } = body.geometry.attributes;
    const { middle } = layout(girth, false);
    const ix = body.geometry.index!.array;
    const a = new Vector3(), b = new Vector3();
    for (const gait of ['walk','run','jump','idle'] as const) for (let k=0; k<16; k++) {
      const frame = cat.pose(k/16,1.5,1.5,gait)!;
      const feet = [Infinity,Infinity,Infinity,Infinity];
      for (let i=0; i<position.count; i++) {
        const j = (rest.getX(i) > 0 ? 0 : 2) + (rest.getZ(i) > 0 ? 0 : 1);
        feet[j] = Math.min(feet[j],position.getY(i)+middle);
      }
      feet.forEach((y,j) => {
        if (!frame.ankle[j]) assert.ok(Math.abs(y-frame.offsets[j].y)<.01);
        else assert.ok(y > 0, 'tilted paw stays above the ground');
      });
      for (let i=0; i<ix.length; i++) {
        const u = ix[i], v = ix[i%3===2 ? i-2 : i+1];
        if (a.fromBufferAttribute(normal,u).dot(b.fromBufferAttribute(normal,v)) < .75) {
          assert.fail('sharp reversal in the ' + gait + ' skin at girth ' + girth);
        }
      }
    }
    cat.pose(null);
    assert.deepEqual(position.array,rest.array);
  }
});


test('sitting down and standing up keep support, smooth folds and a repeatable path', () => {
  for (const girth of [.8,1,1.4]) for (const gear of [true,false]) {
    const cat = kitty(parts,{...settings,running:false,girth,gear});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const {position,rest,normal,limb} = body.geometry.attributes;
    const ix = body.geometry.index!.array;
    const a = new Vector3(), b = new Vector3();
    const {middle} = layout(girth,false);
    cat.pose(.31,1.5,.75,'idle');
    const standing = position.clone();
    let midpoint: typeof position | undefined;
    for (const t of [.1,.22,.32,.4,.5,.58,.67,.74,.82,.91,1,.5,0]) {
      const frame = cat.pose(.31,1.5,.75,'idle',t)!;
      assert.ok(frame.offsets.filter(o => o.y === 0).length >= 2);
      if (t === .5) {
        if (!midpoint) midpoint = position.clone();
        else assert.deepEqual(position.array,midpoint.array);
      }
      for (let i=0; i<position.count; i++) {
        const y = position.getY(i)+middle;
        assert.ok(y >= -.001);
        if (limb.getX(i)<1.9 || rest.getY(i)+middle > .01) continue;
        const paw = (rest.getX(i)>0 ? 0 : 2) + (rest.getZ(i)>0 ? 0 : 1);
        a.fromBufferAttribute(position,i).sub(b.fromBufferAttribute(rest,i));
        assert.ok(a.distanceTo(frame.offsets[paw]) < .01,'soles follow their paw tracks');
      }
      for (let i=0; i<ix.length; i++) {
        const u = ix[i], v = ix[i%3===2 ? i-2 : i+1];
        if (a.fromBufferAttribute(normal,u).dot(b.fromBufferAttribute(normal,v)) < .75) {
          assert.fail('fold at ' + t + ' for girth ' + girth + ' gear ' + gear);
        }
      }
    }
    assert.deepEqual(position.array,standing.array);
  }
});

test('sleepy lids droop, peek, close and remain closed for a whole breath', () => {
  const sample = (t: number, phase = 0) => {
    const frame = idleFrame(phase,1,1);
    const { blink } = loafMotion(t,phase,1,false,1,frame);
    return { blink,frame };
  };
  assert.equal(sample(0).blink,0);
  assert.ok(sample(.48).blink > sample(.63).blink);
  for (let k=0;k<=32;k++) {
    const { blink,frame } = sample(1,k/32);
    assert.equal(blink,1);
    assert.ok(frame.yaw===0 && frame.tailYaw===0);
  }
  assert.ok(Math.abs(sample(1).frame.shift.y-sample(1,1).frame.shift.y)<1e-8);
});

test('loaf lowers the back, keeps paws grounded and wakes up along the same path', () => {
  for (const girth of [.8,1,1.4]) for (const gear of [false,true]) {
    const cat = kitty(parts,{...settings,girth,gear,running:false});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const {position,normal,rest} = body.geometry.attributes;
    const ix = body.geometry.index!.array;
    const a = new Vector3(), b = new Vector3();
    const {middle} = layout(girth,false);
    cat.pose(.75,1.5,.75,'idle');
    const standing = position.clone();
    let midpoint: typeof position | undefined;
    for (const t of [.15,.35,.5,.68,.81,1,.5,0]) {
      const frame = cat.pose(.75,1.5,.75,'idle',-t)!;
      assert.ok(frame.offsets.every(o => o.y === 0));
      if (t===.5) {
        if (!midpoint) midpoint = position.clone();
        else assert.deepEqual(position.array,midpoint.array);
      }
      const soles = [Infinity,Infinity,Infinity,Infinity];
      let top = -Infinity;
      for (let i=0;i<position.count;i++) {
        const j = (rest.getX(i)>0 ? 0 : 2)+(rest.getZ(i)>0 ? 0 : 1);
        soles[j] = Math.min(soles[j],position.getY(i)+middle);
        top = Math.max(top,position.getY(i));
      }
      for (const y of soles) assert.ok(gear ? y>0 : Math.abs(y)<.01);
      if (t===1) {
        if (gear) {
          const belt = cat.children.find(c => c instanceof Mesh && c.geometry instanceof TorusGeometry
            && c.geometry.parameters.radius===1)!;
          assert.ok(belt.position.y - 1.055*belt.scale.y > 0, 'strap stays above ground');
        }
        cat.pose(.25,1.5,.75,'idle',-1);
        body.geometry.computeBoundingBox();
        const inhale = body.geometry.boundingBox!.max.y;
        assert.ok(inhale > top+2 && inhale < 155-(gear ? 32 : 62));
        cat.pose(.75,1.5,.75,'idle',-1);
      }
      for (let i=0;i<ix.length;i++) {
        const u = ix[i], v = ix[i%3===2 ? i-2 : i+1];
        if (a.fromBufferAttribute(normal,u).dot(b.fromBufferAttribute(normal,v)) < .75) {
          assert.fail('loaf crease at ' + t + ' for girth ' + girth + ' gear ' + gear);
        }
      }
    }
    assert.deepEqual(position.array,standing.array);
  }
});

test('wake-up reaches forward with closed eyes and a weight-sensitive recovery', () => {
  function sample(u: number, girth: number, wobble: number) {
    const frame = idleFrame(.25,girth,wobble);
    const motion = loafMotion(1-u,.25,girth,false,wobble,frame,true);
    return { ...motion, frame };
  }
  assert.ok(sample(.16,1,1).blink < .5);
  const bow = sample(.53,1,1);
  assert.equal(bow.blink,1);
  assert.equal(bow.stretch,1);
  assert.ok(bow.frame.offsets[0].z>140 && bow.frame.offsets[2].z>140);
  assert.equal(sample(1,1,1).blink,0);
  assert.ok(sample(.91,1.4,1).frame.bellyY < sample(.91,.8,1).frame.bellyY);
  assert.ok(sample(.91,1.4,0).frame.bellyY===0);
});

test('the yawn follows the reach and the tongue retracts before the eyes open', () => {
  assert.equal(wakePose(.6).yawn,0);
  assert.equal(wakePose(.83).tongue,1);
  assert.equal(wakePose(.83).squint,1);
  assert.equal(wakePose(.96).yawn,0);
  for (let i=0;i<=100;i++) {
    const {yawn,tongue,squint} = wakePose(i/100);
    assert.ok(0<=tongue && tongue<=yawn && yawn<=1);
    if (tongue>0) assert.equal(squint,1);
  }
});

test('reversing the wake-up restores the same face and clears the yawn outside the stretch', () => {
  for (const muzzle of [false,true]) {
    const cat = kitty(parts,{...settings,running:false,muzzle,gear:muzzle,girth:muzzle ? 1.4 : .8});
    const tongue = cat.getObjectByName('tongue')!;
    const face = tongue.parent!;
    const snapshot = () => face.children.filter(c=>c.visible).map(c=>{
      c.updateMatrix();
      return [...c.matrix.elements];
    });
    cat.pose(0,1,.75,'idle');
    const closed = snapshot();
    assert.equal(tongue.visible,false);
    cat.pose(0,1,.75,'idle',-.17,true);
    const open = snapshot();
    assert.ok(tongue.visible);
    // A side view revealed the tongue could float in front of a slim chin.
    // Cast along its local depth and require the root to cross the coat.
    const skin = cat.children.find(c=>c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    cat.updateMatrixWorld();
    const ray = new Raycaster(tongue.localToWorld(new Vector3(0,0,3)),
      new Vector3(0,0,-1).transformDirection(tongue.matrixWorld));
    const hit = ray.intersectObject(skin,false)[0];
    assert.ok(hit && Math.abs(tongue.worldToLocal(hit.point).z)<1);
    cat.pose(0,1,.75,'idle',-.07,true);
    assert.ok(!tongue.visible);
    cat.pose(0,1,.75,'idle',-.17,true);
    assert.deepEqual(snapshot(),open);
    cat.pose(0,1,.75,'idle',-.17,false);
    assert.ok(!tongue.visible);
    cat.pose(0,1,.75,'idle');
    assert.deepEqual(snapshot(),closed);
  }
});

test('the stretch joins loaf to idle with grounded feet and continuous shoulders', () => {
  for (const girth of [.8,1,1.4]) for (const gear of [false,true]) {
    const cat = kitty(parts,{...settings,girth,gear,running:false});
    const body = cat.children.find(c=>c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const {position,normal,rest} = body.geometry.attributes;
    const ix = body.geometry.index!.array;
    const a = new Vector3(), b = new Vector3();
    const sample = (t: number,wake = true) => cat.pose(.75,1.5,.75,'idle',t-1,wake)!;
    sample(0,false);
    const sleeping = position.clone();
    sample(0);
    assert.deepEqual(position.array,sleeping.array);
    sample(.32);
    const midway = position.clone();
    for (const t of [.1,.24,.32,.42,.53,.67,.78,.85,.91,.96]) {
      const frame = sample(t);
      assert.ok(frame.offsets.every(o=>o.y===0));
      const soles = [Infinity,Infinity,Infinity,Infinity];
      for (let i=0;i<position.count;i++) {
        const j = (rest.getX(i)>0 ? 0 : 2)+(rest.getZ(i)>0 ? 0 : 1);
        soles[j] = Math.min(soles[j],position.getY(i)+body.position.y);
      }
      for (const y of soles) assert.ok(gear ? y>0 : Math.abs(y)<.01);
      for (let i=0;i<ix.length;i++) {
        const u = ix[i], v = ix[i%3===2 ? i-2 : i+1];
        if (a.fromBufferAttribute(normal,u).dot(b.fromBufferAttribute(normal,v)) < .75) {
          assert.fail('stretch crease at '+t+' for girth '+girth+' gear '+gear);
        }
      }
    }
    sample(.32);
    assert.deepEqual(position.array,midway.array);
    sample(.99999);
    const awake = position.clone();
    sample(1,false);
    for (let i=0;i<position.count;i++) {
      assert.ok(a.fromBufferAttribute(position,i).distanceTo(b.fromBufferAttribute(awake,i))<.01);
    }
  }
});
