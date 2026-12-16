import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, RepeatWrapping } from 'three';
import { buildCellPlanetLookup, resolveCellPlanetWorld, type CellPlanetSource } from 'triangular-engine/lod-surface/core';

// Linear RGB and potential canopy coverage, filtered together across cell edges.
const palette: Record<string, readonly number[]> = {
  meadow: [0.19, 0.34, 0.075, 0.52],
  hills: [0.15, 0.27, 0.065, 0.72],
  taiga: [0.095, 0.19, 0.105, 0.95],
  jungle: [0.065, 0.26, 0.065, 1],
  rainforest: [0.04, 0.21, 0.07, 1],
  steppe: [0.34, 0.32, 0.105, 0.25],
  savanna: [0.42, 0.33, 0.08, 0.32],
  tundra: [0.16, 0.21, 0.08, 0.32],
  alpine: [0.105, 0.205, 0.058, 0.68],
  glacier: [0.42, 0.49, 0.51, 0],
};

/** Filter display colours only. Cell ids and the height sampler keep their precise boundaries. */
export function biomeMap(source: CellPlanetSource) {
  const world = resolveCellPlanetWorld(source);
  const { cellIdWidth, cellIdHeight, cellIdData, cellData } = buildCellPlanetLookup(world, { atlasWidth: 1024 });
  // Keep frozen water separate from canopy and from the switchable tile overlay.
  const cover = new Uint8Array(cellIdWidth * cellIdHeight * 2);
  const ids = new DataTexture(cellIdData.slice(), cellIdWidth, cellIdHeight);
  for (let i = 0; i < cellIdData.length; i += 4) {
    const id = cellIdData[i] + 256 * cellIdData[i + 1];
    const biome = world.ecology.biome[id];
    if (world.tectonics.isLand[id]) cover[(i >> 1) + 1] = 255;
    else if (biome === 'ice_cap') cover[i >> 1] = 255;
    // Interpolated shores can expose a little of the ocean cell above sea level.
    const water = biome === 'ocean' || biome === 'lake';
    const style = palette[biome];
    cellIdData[i + 3] = Math.round(255 * (style?.[3] ?? 0));
    const beach = [0.28, 0.26, 0.13];
    for (let channel = 0; channel < 3; channel++) {
      const value = water ? beach[channel] : style?.[channel] ?? cellData[id * 4 + channel];
      cellIdData[i + channel] = Math.round(255 * value);
    }
  }
  const map = new DataTexture(cellIdData, cellIdWidth, cellIdHeight);
  map.wrapS = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const ice = new DataTexture(cover, cellIdWidth, cellIdHeight, RGFormat);
  ice.wrapS = RepeatWrapping;
  ice.generateMipmaps = true;
  ice.minFilter = LinearMipmapLinearFilter;
  ice.magFilter = LinearFilter;
  ice.needsUpdate = true;
  return { map, ids, ice };
}
