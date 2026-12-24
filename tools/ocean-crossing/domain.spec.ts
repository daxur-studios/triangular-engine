import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { crossing, domain, elevation } from './domain.ts';
import { grid, sample } from './patch.ts';
import { bed, chart, waveSite } from './beach.ts';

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

test('beach stakes cross the same sloped bed on all three shapes',()=>{
  for(const shape of ['planet','plane','cylinder'] as const) {
    const h=(along:number,b:number)=>bed(shape,...chart(shape,along,b));
    assert.equal(h(0,-8),0);
    for(let a=-15;a<=15;a++) {
      assert.ok(h(a,-16)<-1 && h(a,0)>1);
      const offshore=chart(shape,a,-16);
      assert.deepEqual(waveSite(shape,...offshore),offshore);
      assert.ok(Math.abs(bed(shape,...waveSite(shape,...chart(shape,a,0))))<1e-8);
      for(let b=-16;b<0;b++) assert.ok(h(a,b+1)>h(a,b));
    }
  }
});

test('phase weights use both triangles, then fade to the reference surface',()=>{
  const weights=[1,2,3,4,5,6];
  const {field}=grid('plane',1, (x,z)=>[x,0,z,0,0,x*z]);
  // The common diagonal joins (.2,0) to (0,.2). Only the upper
  // triangle uses the nonzero product at (.2,.2).
  assert.ok(Math.abs(sample(field,weights,.05,.1)-.35)<1e-6);
  assert.ok(Math.abs(sample(field,weights,.15,.15)-.72)<1e-6);
  assert.equal(sample(field,weights,70,0),0);
  assert.throws(()=>sample(field,weights,-120,0));
});
test('the floor curves only across the habitat and the planet falls away',()=>{
  const empty=()=>Array(6).fill(0);
  for(const shape of ['planet','cylinder'] as const) {
    const {field}=grid(shape,1200,empty);
    const sign=shape==='planet'?-1:1;
    const y=sign*(1200-Math.sqrt(1200**2-10**2));
    assert.ok(Math.abs(sample(field,empty(),10,0)-y)<1e-7);
    assert.ok(Math.abs(sample(field,empty(),0,-10)-(sign===1?0:y))<1e-7);
  }
});
