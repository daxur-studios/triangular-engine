import { selector, generate, tunnel, nearBore } from './earth.mjs';
import { Box3, BufferAttribute, Sphere } from 'three';
import { earthStream } from './earth-packed.mjs';

let select, pack, lastKeys, lastId;
self.onmessage = ({ data: { camera, cut, resident, delay, pooled, restart, fast, id, accepted } }) => {
  const start = performance.now();
  // One outstanding request. A rejected packet must never become the
  // baseline for a delta. The host resends its keys on any discontinuity.
  const live = resident ? new Set(resident) : lastKeys;
  if (!resident && (!live || accepted!==lastId)) throw Error('Missing resident revision');
  const keys = [], batch = [], transfer = [];
  if (!select || restart) {
    if (fast) ({select, generate:pack}=earthStream());
    else select=selector();
  }
  const tiles = select(camera);
  const selection=performance.now()-start;
  let deepest = 0;
  for (const tile of tiles) {
    deepest = Math.max(deepest,tile.level);
    const edited = cut && (pooled ? nearBore(tile) : tile.level>14);
    const key = tile.key + (edited ? '/cut' : '');
    keys.push(key);
    if (live.has(key)) continue;
    if (fast) {
      const mesh=pack(tile,edited ? [tunnel] : []);
      batch.push({key,...mesh});
      transfer.push(mesh.vertices.buffer,mesh.indices.buffer);
      continue;
    }
    const mesh = generate(tile, edited ? [tunnel] : []);
    if (pooled) {
      const {high,low,indices}=mesh;
      const vertices=new Float32Array(high.length/3*9);
      for (let j=0,k=0;j<high.length;j+=3,k+=9) {
        vertices[k]=high[j]; vertices[k+1]=high[j+1]; vertices[k+2]=high[j+2];
        vertices[k+3]=low[j]; vertices[k+4]=low[j+1]; vertices[k+5]=low[j+2];
        vertices[k+6]=tile.level;
      }
      const box=new Box3().setFromBufferAttribute(new BufferAttribute(high,3));
      const {center,radius}=box.getBoundingSphere(new Sphere());
      batch.push({key,vertices,indices,centre:center.toArray(),radius:radius+1});
      transfer.push(vertices.buffer,indices.buffer);
    } else {
      batch.push({key,level:tile.level,...mesh});
      transfer.push(mesh.high.buffer,mesh.low.buffer,mesh.indices.buffer);
    }
  }
  const unchanged=fast && !batch.length && keys.length===live.size;
  if (fast) {
    lastKeys=unchanged ? live : new Set(keys);
    lastId=id;
  }
  const generation = performance.now()-start;
  const send = () => self.postMessage({ keys:unchanged ? null : keys, batch, deepest, generation, selection, camera, cut }, transfer);
  if (delay) setTimeout(send,delay);
  else send();
};
