import type { BakeLayout, CellPlanetDescription, Vec3 } from 'triangular-engine/lod-surface/core';
import { unpackMap } from './settled-world';
import type { DevelopmentJob, FaceJob, finishWorld, sampleFaces } from './world-bake';

function send<T>(worker: Worker, job: FaceJob | DevelopmentJob, signal: AbortSignal, transfer: Transferable[] = []) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      signal.removeEventListener('abort', abort);
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.onerror = (event) => {
      signal.removeEventListener('abort', abort);
      reject(Error(event.message));
    };
    worker.postMessage(job, transfer);
  });
}

/** A bounded pool for a single cold load. Keep at least one core for the browser. */
export async function parallelWorld(
  layout: BakeLayout,
  planet: CellPlanetDescription,
  sun: Vec3,
  count: number,
  density: number,
  signal: AbortSignal,
) {
  const start = performance.now();
  const workers: Worker[] = [];
  const cores = navigator.hardwareConcurrency || 2;
  const size = cores >= 8 ? 6 : cores >= 4 ? 3 : cores >= 3 ? 2 : 1;
  try {
    for (let i = 0; i < size; i++) {
      workers.push(new Worker(new URL('./world-bake.worker', import.meta.url), { type: 'module' }));
    }
    const parts = await Promise.all(
      workers.map((worker, i) =>
        send<ReturnType<typeof sampleFaces>>(
          worker,
          { layout, planet, first: (i * 6) / size, count: 6 / size },
          signal,
        ),
      ),
    );
    const sampleMs = performance.now() - start;
    while (workers.length > 1) workers.pop()!.terminate();
    const { baked, probes, rivers, map, ...costs } = await send<ReturnType<typeof finishWorld>>(
      workers[0],
      { layout, parts, seed: planet.seed, sun, count, density },
      signal,
      parts.map((p) => p.texels.buffer),
    );
    const worldBuildMs = Math.max(...parts.map((p) => p.buildMs));
    const terrain = { baked, probes, worldBuildMs, roundTripMs: performance.now() - start };
    return { terrain, rivers, map: unpackMap(baked, rivers, map), costs: { ...costs, sampleMs, workers: size } };
  } finally {
    for (const worker of workers) worker.terminate();
  }
}
