import { generatePlanetVolumeTile, planetVolumeEditTiles } from 'triangular-engine/lod-surface/core';
import { grid, landscape } from './landscape.mjs';

function* all() {
  const side = 2 ** grid.level;
  for (let root = 0; root < 6; root++) {
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) yield { root, i, j };
  }
}

self.onmessage = ({ data: edits }) => {
  const start = performance.now(), batch = [], buffers = [];
  const selected = edits.length ? planetVolumeEditTiles(grid, edits.at(-1)) : all();
  for (const tile of selected) {
    const mesh = generatePlanetVolumeTile(grid, tile, landscape, edits);
    batch.push({ tile, mesh });
    buffers.push(mesh.positions.buffer, mesh.indices.buffer, mesh.normals.buffer);
  }
  self.postMessage({ batch, generationMs: performance.now() - start }, buffers);
};
