import { townBounds, type TownFloor } from './town-floor';
import { canopyDistance, forestExtent, type ForestFloor } from './forest';
import { cameraPosition, texture, color, float, length, mix, normalize, modelWorldMatrix, mx_noise_float, smoothstep, vec2, vec4 } from 'three/tsl';
import type { PlanetSurfaceDetailLayer } from 'triangular-engine/lod-surface';
import { RADIUS } from './inlet';

import type { ShelfWater } from './shelf-water';

/** Repaint the edited region from its drawn elevation. Keep the original world beyond the inlet. */
export const inletLayers = (water: ShelfWater, floor: ForestFloor, paving: TownFloor): PlanetSurfaceDetailLayer[] => [{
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
    const river = water.sample(normalize(p)).g;
    const reeds = mix(color('#536331'), color('#869749'), patch.mul(0.6).add(0.5));
    const bank = mix(color('#d6c397'), reeds, river);
    const shore = mix(bank, wetland, smoothstep(8, 108, elevation.sub(river.mul(115)).add(grain.mul(42))));
    const rock = mix(color('#382e30'), color('#916550'), broad.add(0.5));
    const ground = mix(shore, rock, smoothstep(2350, 5100, elevation.add(broad.mul(950)).add(patch.mul(650))));
    const tint = mix(ground, color('#e5e9e6'), smoothstep(11900, 14100, elevation.add(grain.mul(1200))));
    const uv = normalize(p).xy.mul(RADIUS / forestExtent).add(0.5);
    const cover = texture(floor.map, uv).r.mul(floor.enabled);
    const far = smoothstep(135000, canopyDistance, length(cameraPosition.sub(p)));
    const shaded = mix(tint.mul(0.19), color('#174e30'), far);
    const wooded = mix(tint, shaded, cover.mul(far.mul(0.48).add(0.95)).min(1));
    const townUv = normalize(p).xy.mul(RADIUS).sub(vec2(townBounds.west, townBounds.south))
      .div(vec2(townBounds.width, townBounds.height));
    const town = texture(paving.map, townUv).rg.mul(paving.enabled);
    const gravel = mix(color('#967848'), color('#777973'), smoothstep(0.45, 0.95, town.r)).mul(grain.mul(0.48).add(1));
    const streets = mix(wooded, gravel, town.r).mul(float(1).sub(town.g.mul(0.88)));
    const mask = smoothstep(550000, 582000, p.z);
    return { ...below, albedo: mix(below.albedo, streets.mul(grain.mul(0.23).add(1)), mask),
      roughness: mix(below.roughness, float(0.93), mask) };
  },
}];
