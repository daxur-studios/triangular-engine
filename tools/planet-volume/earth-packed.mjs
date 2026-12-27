import { createPlanetVolumeStream } from '../../dist/triangular-engine/fesm2022/triangular-engine-lod-surface-core.mjs';
import { R, profile } from './earth.mjs';

// The same public worker API a game uses, with this trial's screen metric.
export function earthStream() {
  const { select, generate } = createPlanetVolumeStream({radiusM:R, layerM:4, baseLevel:14}, profile);
  return { generate, select(camera) {
    const altitude = Math.hypot(...camera) - R;
    return select(camera, 0.00136 / (1 + 3*Math.min(1,Math.max(0,altitude/5000000))));
  }};
}
