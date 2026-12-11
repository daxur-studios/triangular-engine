import { color, float, length, mix, modelWorldMatrix, mx_noise_float, smoothstep, vec4 } from 'three/tsl';
import type { PlanetSurfaceDetailLayer } from 'triangular-engine/lod-surface';
import { RADIUS } from './inlet';

/** Repaint the edited region from its drawn elevation. Keep the original world beyond the inlet. */
export const inletLayers: PlanetSurfaceDetailLayer[] = [{
  id: 'calderaGround',
  layer: (context, below) => {
    const p = modelWorldMatrix.mul(vec4(context.bodyFixedLocal, 1)).xyz;
    const elevation = length(p).sub(RADIUS);
    const broad = mx_noise_float(p.mul(0.000054));
    const grain = mx_noise_float(p.mul(0.0014));
    const grass = mix(color('#195738'), color('#76a34d'), broad.mul(0.65).add(0.45));
    const shore = mix(color('#e6d6a4'), grass, smoothstep(10, 195, elevation));
    const rock = mix(color('#594843'), color('#9d8270'), broad.add(0.5));
    const ground = mix(shore, rock, smoothstep(2100, 4400, elevation.add(broad.mul(950))));
    const tint = mix(ground, color('#e5e9e6'), smoothstep(11000, 13700, elevation.add(grain.mul(1200))));
    const mask = smoothstep(550000, 582000, p.z);
    return { ...below, albedo: mix(below.albedo, tint.mul(grain.mul(0.23).add(1)), mask),
      roughness: mix(below.roughness, float(0.93), mask) };
  },
}];
