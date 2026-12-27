import assert from 'node:assert/strict';
import { Ray, Vector3, Box3, BufferAttribute, Sphere } from 'three';
import { packedGenerator } from './earth-packed.mjs';
import { R, selector, generate, eye, tunnel, regions, nearBore } from './earth.mjs';

function boundary({high,low,indices}) {
  const stride = high.length/3, edges = new Set();
  for (let i=0; i<indices.length; i++) {
    const a = indices[i], b = indices[i%3===2 ? i-2 : i+1];
    assert.notEqual(a,b);
    if (!edges.delete(b*stride+a)) {
      assert.ok(!edges.has(a*stride+b), 'Repeated directed triangle edge');
      edges.add(a*stride+b);
    }
  }
  const point = i => [0,1,2].map(k => high[i*3+k] + '/' + low[i*3+k]).join(',');
  return [...edges].map(e => [point(Math.floor(e/stride)), point(e%stride)]);
}

function audit(batch) {
  let pairs = 0, mixed = 0, face = 0, tunnelMixed = 0;
  const open = new Map();
  for (const {tile,edges} of batch) for (const [a,b] of edges) {
    const reverse = b+';'+a;
    if (open.has(reverse)) {
      const other = open.get(reverse);
      assert.ok(Math.abs(other.level-tile.level)<=1);
      if (other.level!==tile.level) {
        mixed++;
        const point = new Vector3(...a.split(',').map(p=>p.split('/').map(Number).reduce((a,b)=>a+b)));
        point.sub(new Vector3(...eye(1,0,0,27)));
        const along = point.dot(new Vector3(...regions[1].east));
        const radial = Math.sqrt(point.lengthSq()-along*along);
        if (Math.abs(along)<47 && Math.abs(radial-15)<1) tunnelMixed++;
      }
      if (other.root!==tile.root) face++;
      open.delete(reverse);
      pairs++;
    } else {
      assert.ok(!open.has(a+';'+b));
      open.set(a+';'+b,tile);
    }
  }
  if (open.size) throw Error(open.size+' unmatched edges '+JSON.stringify([...open].slice(0,2)));
  return { pairs, mixed, face, tunnelMixed };
}

function hits(batch, site, from, to) {
  const start = new Vector3(...eye(site,...from)), delta = new Vector3(...eye(site,...to)).sub(start);
  const distance = delta.length(), ray = new Ray(start,delta.normalize());
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3();
  let count = 0;
  for (const {mesh:{high,low,indices}} of batch) {
    const get = (v,n) => {
      const i = 3*indices[n];
      return v.set(high[i]+low[i],high[i+1]+low[i+1],high[i+2]+low[i+2]);
    };
    for (let k=0;k<indices.length;k+=3) {
      if (ray.intersectTriangle(get(a,k),get(b,k+1),get(c,k+2),false,p) && p.distanceTo(start)<distance) count++;
    }
  }
  return count;
}

const select = selector(), reused=selector(true), pack=packedGenerator();
let checkedPacked=0;
function checkPacked(tile,edits,{high,low,indices}) {
  const result=pack(tile,edits);
  const expected=new Float32Array(high.length*3);
  for (let i=0,j=0;i<high.length;i+=3,j+=9) {
    for (let k=0;k<3;k++) {
      expected[j+k]=high[i+k];
      expected[j+k+3]=low[i+k];
    }
    expected[j+6]=tile.level;
  }
  assert.deepEqual(result.vertices,expected,tile.key);
  assert.deepEqual(result.indices,indices,tile.key);
  const bound=new Box3().setFromBufferAttribute(new BufferAttribute(high,3)).getBoundingSphere(new Sphere());
  assert.deepEqual(result.centre,bound.center.toArray());
  assert.equal(result.radius,bound.radius+1);
  checkedPacked++;
}
let previous = new Map(), original;
for (const [site,x,y,h,cut=false] of [
  [0,0,0,R*2.5],[0,0,-150,4000],[0,0,-55,20],[2,1,-28,24],[3,8,14,30],
  [1,-28,0,27],[1,-28,0,27,true],[1,28,0,27,true],[1,0,0,12000000,true],[1,-28,0,27,true]
]) {
  const leaves = select(eye(site,x,y,h));
  assert.deepEqual(reused(eye(site,x,y,h)),leaves);
  assert.ok(leaves.length<=850);
  const batch = leaves.map(tile => {
    const edited=cut && nearBore(tile);
    const key = tile.key+'-'+edited;
    if (cut && !edited && tile.level>14) {
      const original=previous.get(key)?.mesh ?? generate(tile);
      assert.deepEqual(generate(tile,[tunnel]),original,'Skipped edit changed mesh');
    }
    if (previous.has(key)) return previous.get(key);
    const mesh = generate(tile,edited ? [tunnel] : []);
    checkPacked(tile,edited ? [tunnel] : [],mesh);
    return {key,tile,mesh,edges:boundary(mesh)};
  });
  const stats = audit(batch);
  if (h<50) assert.ok(stats.mixed && stats.face);
  console.log({site,h,cut,tiles:batch.length,...stats});
  if (site===0 && h<50) {
    assert.throws(()=>audit(batch.slice(1)),/unmatched/);
    assert.equal(hits(batch,0,[0,-45,14],[0,45,14]),0,'arch blocked');
    assert.ok(hits(batch,0,[0,0,14],[0,0,90]),'arch roof missing');
  }
  if (site===1 && h===27) {
    assert.equal(stats.tunnelMixed>0,cut,'mixed resolution cut wall');
    assert.equal(hits(batch,1,[-75,1,27],[75,1,27])===0,cut,'mesa cut');
    assert.ok(hits(batch,1,[1,1,27],[1,1,98]),'mesa roof missing');
    if (cut && x<0) {
      // Hysteresis can retain different outer tiles after the return trip.
      // Verify identical data for the same keys and clearance along the bore.
      for (let y=-9;y<=9;y+=3) assert.equal(hits(batch,1,[-75,y,27],[75,y,27]),0);
      for (let h=18;h<=36;h+=3) assert.equal(hits(batch,1,[-75,0,h],[75,0,h]),0);
      if (original) {
        let checked=0;
        for (const {key,mesh,tile} of batch) if (tile.level>=17 && original.has(key)) {
          assert.deepEqual(mesh,original.get(key));
          checked++;
        }
        assert.ok(checked>10);
        console.log({identicalNearTiles:checked});
      }
      original = new Map(batch.map(({key,mesh})=>[key,mesh]));
    }
  }
  previous = new Map(batch.map(item => [item.key,item]));
}
console.log({checkedPacked});
