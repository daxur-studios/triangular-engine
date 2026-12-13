import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Mesh, TorusGeometry, Vector3 } from 'three';
import { OcctKernel } from 'occt-wasm';
import { mesh, OcctWasmAdapter, registerKernel, withScope } from 'brepjs';
import capsule from './body.brep.ts';
import { parts as solids } from './parts.ts';
import { skin } from './skin.ts';
import { kitty, type Options } from './kitty.ts';
import { cadence, gaze, runFrame, walkFrame } from './walk.ts';
import { layout } from './layout.ts';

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

test('one closed surface runs through all four legs in both poses, bare and booted', () => {
  for (let i = 8; i <= 14; i++)
    for (const running of [false, true])
      for (const gear of [false, true]) {
        const g = skin(parts['body' + i], i / 10, running, gear);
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
        const { middle, legs } = layout(i / 10, running);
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

test('front boots clear the visor and its rim during both gaits', () => {
  const paw = withScope(scope => {
    const boot = scope.register(solids.paw());
    const {vertices} = mesh(boot, {tolerance: .12, angularTolerance: .14});
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices,3)).rotateX(-Math.PI/2);
  });
  const point = new Vector3();
  for (const girth of [.8,.9,1,1.4]) {
    const cat = kitty({...parts,paw}, {...settings, girth, running:false});
    const boots: Mesh[] = [];
    const visor = cat.children.find(c => c.children.some(o => o instanceof Mesh && o.geometry === parts.visor))!;
    cat.traverse(o => {
      if (o instanceof Mesh && o.geometry === paw && o.position.z > 0) boots.push(o);
    });
    assert.equal(boots.length,2);
    for (const gait of ['walk','run'] as const) for (let k=0;k<32;k++) {
      cat.pose(k/32,1.5,.75,gait);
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

test('both gaits keep planted soles flat and restore the exact standing shape', () => {
  for (const girth of [.8,1,1.4]) {
    const cat = kitty(parts, {...settings, girth, gear:false, running:false});
    const body = cat.children.find(c => c instanceof Mesh && c.geometry.hasAttribute('limb')) as Mesh;
    const { position, rest, normal } = body.geometry.attributes;
    const { middle } = layout(girth, false);
    const ix = body.geometry.index!.array;
    const a = new Vector3(), b = new Vector3();
    for (const gait of ['walk','run'] as const) for (let k=0; k<16; k++) {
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
