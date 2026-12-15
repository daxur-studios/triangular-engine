/// <reference lib="webworker" />

import { bakeBuffers } from 'triangular-engine/lod-surface/core';
import { prewarmPlanetGraphs } from 'triangular-engine/worldgen';
import { finishWorld, sampleFaces, type DevelopmentJob, type FaceJob } from './world-bake';

addEventListener('message', async ({ data }: MessageEvent<FaceJob | DevelopmentJob>) => {
  try {
    if ('parts' in data) {
      const result = finishWorld(data);
      postMessage(result, [...bakeBuffers(result.baked), result.rivers.buffer, result.map.forest.buffer]);
    } else {
      const { cellCount, seed, relaxationIterations, jitter = 0.15 } = data.planet;
      await prewarmPlanetGraphs([{ cellCount, seed, relaxationIterations, jitter }]).catch(() => undefined);
      const result = sampleFaces(data);
      postMessage(result, [result.texels.buffer]);
    }
  } catch (error) {
    postMessage({ error: String(error) });
  }
});
