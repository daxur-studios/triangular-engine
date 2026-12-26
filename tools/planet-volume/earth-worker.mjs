import { selector, generate, tunnel } from './earth.mjs';

const select = selector();
self.onmessage = ({ data: { camera, cut, resident, delay } }) => {
  const start = performance.now();
  const live = new Set(resident), keys = [], batch = [], transfer = [];
  const tiles = select(camera);
  let deepest = 0;
  for (const tile of tiles) {
    deepest = Math.max(deepest,tile.level);
    // Finer columns alone can resolve a cut. Include the edit revision
    // everywhere they occur, including on an unchanged tree.
    const edited = cut && tile.level>14;
    const key = tile.key + (edited ? '/cut' : '');
    keys.push(key);
    if (live.has(key)) continue;
    const mesh = generate(tile, edited ? [tunnel] : []);
    batch.push({key,level:tile.level,...mesh});
    transfer.push(mesh.high.buffer,mesh.low.buffer,mesh.indices.buffer);
  }
  const generation = performance.now()-start;
  const send = () => self.postMessage({ keys, batch, deepest, generation }, transfer);
  if (delay) setTimeout(send,delay);
  else send();
};
