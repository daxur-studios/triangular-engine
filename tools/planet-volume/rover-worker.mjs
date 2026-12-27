import { generator } from './rover-field.mjs';
const generate=generator();
function send(port,data) {
  const packet=generate(data);
  // Keep one cover cached. Only clone changed visuals. Collision buffers
  // are a separate local copy so the renderer can reindex its own tiles.
  port.postMessage(packet,[packet.mesh.positions.buffer,packet.mesh.indices.buffer]);
}
self.onmessage=({data})=>{
  if (data.port) data.port.onmessage=event=>send(data.port,event.data);
  else send(self,data);
};
