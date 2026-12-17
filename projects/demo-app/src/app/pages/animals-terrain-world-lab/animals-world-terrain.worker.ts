/// <reference lib="webworker" />

import { generateTerrainPatchMesh } from 'triangular-engine/terrain';
import {
  type IWorldTerrain,
  type IWorldTerrainWorkerResponse,
  type WorldTerrainWorkerRequest,
  createWorldTerrain,
  planetBodyById,
} from './animals-world-terrain';

let cached: { readonly key: string; readonly terrain: IWorldTerrain } | undefined;

addEventListener('message', ({ data }: MessageEvent<WorldTerrainWorkerRequest>) => {
  const { id, shape, bodyId, ...request } = data;
  try {
    const key = `${shape}:${bodyId}`;
    if (cached?.key !== key) {
      cached = { key, terrain: createWorldTerrain(shape, planetBodyById(bodyId)) };
    }
    const { field, domain } = cached.terrain;
    const patch = generateTerrainPatchMesh(field, domain as any, request as any);
    const transfer = [patch.surface, patch.skirt].flatMap((part) =>
      part
        ? [part.positions.buffer, part.normals.buffer, part.uvs.buffer, part.indices.buffer]
        : [],
    );
    postMessage({ id, patch } as IWorldTerrainWorkerResponse, transfer);
  } catch (error) {
    postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    } satisfies IWorldTerrainWorkerResponse);
  }
});
