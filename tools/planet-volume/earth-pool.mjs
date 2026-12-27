import * as T from 'three/webgpu';
import { attribute, dot, fract, screenCoordinate, uniform, varying, vec2 } from 'three/tsl';

const stride=9, never=1e9;
export const fadeMs=110;

// A pixel always samples ONE complete cover, even during several overlapping
// refinements. Its sample time trails the eye by 0..110 ms. Use flat lifetimes
// and a screen-fixed threshold so both sides make the same decision at a seam.
export function createPool(scene,material) {
  const clock=uniform(0);
  const life=varying(attribute('lifetime','vec2')).setInterpolation('flat');
  const noise=fract(fract(dot(screenCoordinate.floor(),vec2(0.06711056,0.00583715))).mul(52.982));
  const at=clock.sub(noise.mul(fadeMs));
  material.maskNode=at.greaterThanEqual(life.x).and(at.lessThan(life.y));

  // Append just the visible changes. On wrap, repack the visible set in a
  // single write. Non-visible tiles remain CPU-only until they enter the view.
  const geo=new T.BufferGeometry();
  const data=new T.InterleavedBuffer(new Float32Array(327680*stride),stride);
  const index=new T.BufferAttribute(new Uint32Array(1703936),1);
  for (const [name,size,offset] of [['position',3,0],['residual',3,3],['resolution',1,6],['lifetime',2,7]]) {
    geo.setAttribute(name,new T.InterleavedBufferAttribute(data,size,offset));
  }
  geo.setIndex(index);
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;
  scene.add(mesh);

  const sphere=new T.Sphere();
  let history=[], previous, cursor=0, epoch=1, drawing=[], dirty=true;
  const stats={reserved:data.array.byteLength+index.array.byteLength,wraps:0,peakCPU:0,peakUpload:0,blends:0,fallbacks:0};
  function flush(live) {
    history=[];
    for (const obj of live.values()) {
      if (obj.birth!==-never) obj.epoch=0;
      obj.birth=-never;
    }
    dirty=true;
  }
  function replace(live,next,packet,now,smooth) {
    const blend=smooth && previous && previous.cut===packet.cut &&
      previous.camera.distanceToSquared(new T.Vector3(...packet.camera))<1200**2;
    if (!blend) {
      flush(live);
    } else {
      for (const [key,obj] of live) if (!next.has(key)) {
        obj.end=now;
        obj.epoch=0;
        history.push(obj);
      }
      if (packet.batch.length) stats.blends++;
    }
    for (const obj of packet.batch) {
      obj.birth=blend ? now : -never;
      obj.end=never;
      obj.bound=new T.Sphere(new T.Vector3(...obj.centre),obj.radius);
      obj.bytes=obj.vertices.byteLength+obj.indices.byteLength;
    }
    previous={camera:new T.Vector3(...packet.camera),cut:packet.cut};
    if (packet.batch.length) dirty=true;
  }
  function draw(live,frustum,eye,now) {
    clock.value=now;
    const visible=[];
    let size=0, count=0, needed=0, resident=0;
    function collect(obj) {
      resident+=obj.bytes;
      sphere.copy(obj.bound);
      sphere.center.sub(eye);
      if (!frustum.intersectsSphere(sphere)) return;
      size+=obj.vertices.length;
      count+=obj.indices.length;
      if (obj.epoch!==epoch) needed+=obj.vertices.length;
      visible.push(obj);
    }
    for (const obj of live.values()) collect(obj);
    history=history.filter(obj=>obj.end>now-fadeMs);
    for (const obj of history) collect(obj);
    stats.peakCPU=Math.max(stats.peakCPU,resident);
    if (!dirty && drawing.length===visible.length && visible.every((obj,i)=>obj===drawing[i])) return;
    if (size>data.array.length || count>index.array.length || (history.length && resident>32*1024**2)) {
      if (!history.length) throw Error('Visible terrain exceeds trial buffer');
      // Prefer an instant complete cover to dropping individual old tiles.
      stats.fallbacks++;
      flush(live);
      return draw(live,frustum,eye,now);
    }
    if (cursor+needed>data.array.length) {
      cursor=0;
      epoch++;
      stats.wraps++;
    }
    const start=cursor;
    let end=0;
    for (const obj of visible) {
      const {vertices,indices}=obj;
      if (obj.epoch!==epoch) {
        const shift=cursor/stride-(obj.offset??0);
        for (let i=0;i<indices.length;i++) indices[i]+=shift;
        obj.offset=cursor/stride;
        obj.epoch=epoch;
        for (let i=7;i<vertices.length;i+=stride) {
          vertices[i]=obj.birth;
          vertices[i+1]=obj.end;
        }
        data.array.set(vertices,cursor);
        cursor+=vertices.length;
      }
      index.array.set(indices,end);
      end+=indices.length;
    }
    // The initial buffer creation copies all bytes. Later renders update
    // only the appended vertices and the visible index prefix.
    if (cursor>start) update(data,start,cursor-start);
    if (end) update(index,0,end);
    geo.setDrawRange(0,end);
    stats.peakUpload=Math.max(stats.peakUpload,(cursor-start+end)*4);
    drawing=visible;
    dirty=false;
  }
  function update(buffer,start,count) {
    buffer.clearUpdateRanges();
    if (buffer.version) buffer.addUpdateRange(start,count);
    buffer.needsUpdate=true;
  }
  return {replace,draw,stats};
}
