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
    const patch = mx_noise_float(p.mul(0.00032));
    const meadow = mix(grass, color('#abb55a'), smoothstep(0.05, 0.8, patch.add(broad.mul(0.5))).mul(0.52));
    const wetland = mix(color('#214d39'), meadow, smoothstep(120, 560, elevation.add(patch.mul(160))));
    const shore = mix(color('#d6c397'), wetland, smoothstep(8, 108, elevation));
    const rock = mix(color('#382e30'), color('#916550'), broad.add(0.5));
    const ground = mix(shore, rock, smoothstep(2350, 5100, elevation.add(broad.mul(950)).add(patch.mul(650))));
    const tint = mix(ground, color('#e5e9e6'), smoothstep(11900, 14100, elevation.add(grain.mul(1200))));
    const mask = smoothstep(550000, 582000, p.z);
    return { ...below, albedo: mix(below.albedo, tint.mul(grain.mul(0.23).add(1)), mask),
      roughness: mix(below.roughness, float(0.93), mask) };
  },
}];
