import { BufferGeometry, Float32BufferAttribute, Vector3, type Object3D, type TubeGeometry } from 'three';

// A batch of locks with rounded roots and soft points. The two axes of
// each oval section can move independently along the length of a lock.
const rings = 14, sides = 14;
function locks(count: number, softness = 0) {
  const geometry = new BufferGeometry();
  const vertices = count*(rings+1)*sides;
  const position = new Float32BufferAttribute(new Float32Array(vertices*3),3);
  const uv = new Float32BufferAttribute(new Float32Array(vertices*2),2);
  const flow = new Vector3();
  const outward = softness ? position.clone() : undefined;
  const indices: number[] = [];
  for (let i=0; i<count; i++) for (let k=0; k<rings; k++) {
    const start = (i*(rings+1)+k)*sides;
    for (let j=0; j<sides; j++) {
      const a = start+j, b = start+(j+1)%sides;
      indices.push(a,b,a+sides, b,b+sides,a+sides);
    }
  }
  geometry.setAttribute('position',position).setAttribute('uv',uv).setIndex(indices);
  const centre = new Vector3(), x = new Vector3(), y = new Vector3(), p = new Vector3();
  function draw(index: number, section: (t:number,c:Vector3,x:Vector3,y:Vector3)=>number) {
    for (let k=0; k<=rings; k++) {
      const t = .5-.5*Math.cos(Math.PI*k/rings);
      const radius = Math.sin(Math.PI*k/rings)*(1.28-.81*t);
      const u = section(t,centre,x,y);
      flow.copy(x).normalize();
      for (let j=0; j<sides; j++) {
        const a = 2*Math.PI*j/sides;
        const i = (index*(rings+1)+k)*sides+j;
        p.copy(centre).addScaledVector(x,radius*Math.cos(a)).addScaledVector(y,radius*Math.sin(a));
        position.setXYZ(i,p.x,p.y,p.z);
        outward?.setXYZ(i,flow.x,flow.y,flow.z);
        uv.setX(i,u);
      }
    }
  }
  function finish() {
    position.needsUpdate = uv.needsUpdate = true;
    geometry.computeVertexNormals();
    // Blend the shading at the roots into the underlying surface.
    if (outward) {
      const normal = geometry.attributes.normal;
      for (let i=0; i<vertices; i++) {
        const t = Math.floor(i/sides)%(rings+1)/rings;
        p.fromBufferAttribute(normal,i).lerp(flow.fromBufferAttribute(outward,i),softness*(1-t*t)).normalize();
        normal.setXYZ(i,p.x,p.y,p.z);
      }
    }
    geometry.computeBoundingSphere();
  }
  return {geometry, draw, finish};
}

// Ear-local coordinates. Fold the tips down into the inner ear under glass.
export function earTufts(amount: number, helmet: boolean) {
  const batch = locks(3);
  for (const [i, [dx,dy,dz,r]] of [[12,36,-12,10],[27,20,0,8],[-5,26,6,7]].entries()) {
    batch.draw(i,(t,c,x,y) => {
      const sweep = t*t*amount;
      c.set(15 + (i-1)*5 + (helmet ? dx-18 : dx)*sweep,
        (helmet ? 54 : 68)+22*t + (helmet ? 9 : dy)*amount*t,
        -4 + (helmet ? 19*t : dz*sweep));
      x.set(r*amount,0,0);
      y.set(0,0,-r*amount*.8);
      return 0;
    });
  }
  batch.finish();
  return batch.geometry;
}

// The tube's parallel-transport frames keep the layers aligned around
// bends. Anchor their roll to the cat's side even if the initial frame
// chosen by TubeGeometry changes during a tuck.
export function tailPlume() {
  const batch = locks(21,.41);
  const radial = new Vector3(), along = new Vector3(), cross = new Vector3();
  const contact = furContact(batch.geometry,batch.finish);
  function fit(tube: TubeGeometry, amount: number) {
    const { tangents, normals, binormals, parameters: {path,tubularSegments} } = tube;
    const roll = Math.atan2(binormals[0].x,normals[0].x);
    const length = path.getLength();
    for (let i=0; i<21; i++) {
      const layer = Math.floor(i/7);
      const angle = roll+i*Math.PI*2/7+layer*.46+.11*Math.sin(i*7);
      const start = .07+.25*layer+.035*Math.sin(i*4);
      const reach = .26+.21*amount+.04*Math.cos(i*7);
      const fullness = [.76,1,.87][layer];
      batch.draw(i,(t,c,x,y) => {
        const u = start+t*reach;
        const f = Math.min(1,u)*tubularSegments, k = Math.min(Math.floor(f),tubularSegments-1);
        along.lerpVectors(tangents[k],tangents[k+1],f-k).normalize();
        radial.lerpVectors(normals[k],normals[k+1],f-k).normalize();
        cross.crossVectors(along,radial);
        radial.multiplyScalar(Math.cos(angle)).addScaledVector(cross,Math.sin(angle));
        const flare = amount*fullness;
        const radius = 7+flare*(31*Math.sin(t*2.05)+12*t) - (layer===2 ? 31*t*t*t : 0);
        path.getPointAt(Math.min(1,u),c);
        c.addScaledVector(along,Math.max(0,u-1)*length).addScaledVector(radial,radius);
        x.copy(radial).multiplyScalar(9+10*flare);
        y.crossVectors(along,radial).multiplyScalar(11+16*flare);
        return u;
      });
    }
    contact.save();
    batch.finish();
  }
  return {geometry:batch.geometry, fit, settle:contact.settle};
}

// Press only the tips that approach the floor. Always start from the
// uncompressed locks so lifting the chin or tail restores the silhouette.
export function furContact(geometry: BufferGeometry, finish = () => {
  geometry.attributes.position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}) {
  const {position} = geometry.attributes;
  const free = position.clone(), up = new Vector3(), radial = new Vector3();
  let pressed = false;
  function settle(pivot: Object3D, low: boolean) {
    if (!pressed && !low) return;
    pressed = low;
    pivot.updateMatrix();
    const m = pivot.matrix.elements;
    up.set(m[1],m[5],m[9]);
    position.array.set(free.array);
    if (low) for (let i=0; i<position.count; i++) {
      const h = up.dot(radial.fromBufferAttribute(free,i))+m[13];
      if (h>=18) continue;
      radial.addScaledVector(up,18*Math.exp((h-18)/18)-h);
      position.setXYZ(i,radial.x,radial.y,radial.z);
    }
    finish();
  }
  return {save: () => free.copyArray(position.array), settle};
}

// Follow the same skin samples through every pose. Two points along
// the spine and the local surface normal define a moving brush direction.
export function bodyFur(skin: BufferGeometry, width: number, height: number) {
  const {rest,position,normal} = skin.attributes;
  const sample = new Vector3();
  function closest(angle: number, z: number) {
    const target = new Vector3(width*Math.sin(angle),height*Math.cos(angle),z);
    let best = Infinity, index = 0;
    for (let i=0; i<rest.count; i++) {
      const d = sample.fromBufferAttribute(rest,i).distanceToSquared(target);
      if (d<best) { best=d; index=i; }
    }
    return index;
  }
  // Sweep from the shoulders and hips, leaving the saddle smooth.
  // Angle around spine, fore/aft location, reach, downward sweep, lift.
  const roots = [-1,1].flatMap(side => [
    [.22,64,102,10,17], [.59,73,95,28,21], [.95,62,108,47,19],
    [1.34,66,89,55,21], [1.69,51,79,51,17],
    [1.08,-39,99,50,20], [1.52,-52,88,54,22], [1.89,-60,72,34,18],
  ].map(([a,z,reach,drop,lift]) => ({
    start:closest(side*a,z),end:closest(side*a,z-53),reach,drop:side*drop,lift,
  })));
  const batch = locks(roots.length,.61);
  const geometry = batch.geometry;
  const coat = geometry.attributes.position.clone();
  geometry.setAttribute('coatPosition',coat);
  geometry.setAttribute('limb',new Float32BufferAttribute(new Float32Array(coat.count),1));
  const origin = new Vector3(), out = new Vector3(), back = new Vector3(), across = new Vector3();
  function fit(amount: number, neutral = false) {
    const points = neutral ? rest : position;
    roots.forEach(({start,end,reach,drop,lift},i) => {
      origin.fromBufferAttribute(points,start);
      if (neutral) out.set(origin.x/width**2,origin.y/height**2,0).normalize();
      else out.fromBufferAttribute(normal,start).normalize();
      back.fromBufferAttribute(points,end).sub(origin);
      across.crossVectors(back,out).normalize();
      back.crossVectors(out,across).normalize();
      const length = reach*(.42+.58*amount);
      batch.draw(i,(t,c,x,y) => {
        c.copy(origin).addScaledVector(back,t*length)
          .addScaledVector(out,-18+amount*lift*1.45*Math.sin(1.77*t))
          .addScaledVector(across,drop*amount*t);
        x.copy(out).multiplyScalar(11+4*amount);
        y.copy(across).multiplyScalar(18+10*amount);
        return 0;
      });
    });
    if (neutral) {
      coat.copyArray(geometry.attributes.position.array);
      coat.needsUpdate = true;
    } else batch.finish();
  }
  return {geometry,fit};
}
