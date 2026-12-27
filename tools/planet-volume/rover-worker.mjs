import { generator } from './rover-field.mjs';
const generate=generator();
self.onmessage=({data})=>{
  const packet=generate(data);
  // Keep one cover cached. Only clone changed visuals. Collision buffers
  // are a separate local copy so the renderer can reindex its own tiles.
  self.postMessage(packet,[packet.mesh.positions.buffer,packet.mesh.indices.buffer]);
};
