import { selector, generate, tunnel, nearBore } from './earth.mjs';
import { Box3, BufferAttribute, Sphere } from 'three';

let select = selector();
self.onmessage = ({ data: { camera, cut, resident, delay, pooled, restart } }) => {
  const start = performance.now();
  const live = new Set(resident), keys = [], batch = [], transfer = [];
  if (restart) select=selector();
  const tiles = select(camera);
  let deepest = 0;
  for (const tile of tiles) {
    deepest = Math.max(deepest,tile.level);
    const edited = cut && (pooled ? nearBore(tile) : tile.level>14);
    const key = tile.key + (edited ? '/cut' : '');
    keys.push(key);
    if (live.has(key)) continue;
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
  const generation = performance.now()-start;
  const send = () => self.postMessage({ keys, batch, deepest, generation, camera, cut }, transfer);
  if (delay) setTimeout(send,delay);
  else send();
};
