import { townBounds, type TownFloor } from './town-floor';
import { canopyDistance, forestExtent, type ForestFloor } from './forest';
import { uniform, cross, dFdx, dFdy, dot, cameraPosition, texture, color, float, length, mix, normalize, modelWorldMatrix, mx_noise_float, smoothstep, vec2, vec4 } from 'three/tsl';
import type { PlanetSurfaceDetailLayer } from 'triangular-engine/lod-surface';
import { RADIUS } from './inlet';
import { miniatureScale } from './valley-layout';

import type { ShelfWater } from './shelf-water';
import type { Node } from 'three/webgpu';

/** Drifts stay fixed to the geographic sphere even as the display bends. */
export function iceColour(up: Node<'vec3'>, broad: Node<'float'>, patch: Node<'float'>, grain: Node<'float'>) {
  const drift = mx_noise_float(up.mul(81).add(broad.mul(0.4)));
  const snowCover = smoothstep(-0.58, 0.35, drift.mul(0.66).add(broad).add(patch.mul(0.24)));
  return mix(color('#87bfd7'), color('#f5fafb'), snowCover).mul(grain.mul(0.04).add(1));
}

/** Blend the authored bay into the generated biomes using the same rock and grain at both scales. */
export const inletLayers = (water: ShelfWater, canopyEnabled: ForestFloor["enabled"], bay: { floor: ForestFloor, paving: TownFloor } | undefined, biomes: import('three').DataTexture, pad?: ReturnType<typeof uniform<'vec4'>>, valley?: import('./valley-floor').ValleyFloor, settlement?: import('./inhabited').LandUse): PlanetSurfaceDetailLayer[] => [{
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
    // Break the beach into sheltered sand, exposed stone and damp tidal margins.
    const tide = elevation.add(grain.mul(32)).add(patch.mul(38));
    const exposure = smoothstep(-0.32, 0.42, broad.add(patch.mul(0.72)).add(grain.mul(0.25)));
    const sand = mix(color('#826c4f'), color('#d4bd88'), smoothstep(-5, 34, tide));
    const stone = mix(color('#394341'), color('#8c8874'), grain.add(0.48));
    const bank = mix(mix(sand, stone, exposure), reeds, river);
    const edge = tide.add(exposure.mul(42)).sub(river.mul(115));
    const shore = mix(bank, wetland, smoothstep(22, 94, edge));
    // Differentiate before the planet-scale translation. At pad height adjacent pixels can be below a world-space float ULP.
    const relative = vec4(context.bodyFixedLocal, 1).xyz;
    const face = normalize(cross(dFdx(relative), dFdy(relative)));
    const upright = dot(face, normalize(p)).abs();
    // A graded bank is exposed soil. Avoid classifying its individual triangles as mountain cliffs.
    const slope = float(1).sub(smoothstep(0.86, 0.982, upright));
    const cliff = pad ? slope.mul(smoothstep(pad.w.add(60), pad.w.add(76), length(p.sub(pad.xyz)))) : slope;
    const strata = broad.mul(0.55).add(patch.mul(0.32)).add(grain.mul(0.24)).add(0.5).clamp();
    const granite = mix(color('#384049'), color('#aba795'), strata);
    const basalt = mix(color('#37282b'), color('#946049'), strata);
    const volcanic = float(1).sub(smoothstep(18000, 33000, length(normalize(p).xy.mul(RADIUS).sub(vec2(-53000, 64000)))));
    const rock = mix(granite, basalt, volcanic);
    const altitude = elevation.add(broad.mul(950)).add(patch.mul(650));
    const exposed = smoothstep(2650, 5200, altitude).max(cliff.mul(smoothstep(1700, 3100, altitude)));
    const ground = mix(shore, rock, exposed);
    const snow = smoothstep(6200, 7800, altitude.add(grain.mul(850)).sub(volcanic.mul(5400)));
    const tint = mix(ground, color('#e5e9e6'), snow.mul(float(1).sub(cliff.mul(0.7))));
    const streets = () => {
      const { floor, paving } = bay!;
      const uv = normalize(p).xy.mul(RADIUS / forestExtent).add(0.5);
      const cover = texture(floor.map, uv).r.mul(floor.enabled);
      const far = smoothstep(135000, canopyDistance, length(cameraPosition.sub(p)));
      const shaded = mix(tint.mul(0.19), color('#174e30'), far);
      const wooded = mix(tint, shaded, cover.mul(far.mul(0.48).add(0.95)).min(1));
      const townUv = normalize(p).xy.mul(RADIUS).sub(vec2(townBounds.west, townBounds.south))
        .div(vec2(townBounds.width, townBounds.height));
      const town = texture(paving.map, townUv).rg.mul(paving.enabled);
      const gravel = mix(color('#967848'), color('#777973'), smoothstep(0.45, 0.95, town.r)).mul(grain.mul(0.48).add(1));
      return mix(wooded, gravel, town.r).mul(float(1).sub(town.g.mul(0.88)));
    };
    const up = normalize(p);
    const mask = bay ? smoothstep(547000, 582000, up.z.mul(RADIUS)) : float(0);
    // Sample a roughly 11 km footprint against cells averaging 67 km across.
    const offset = vec2(broad, patch).mul(0.002);
    const biome = texture(biomes, context.uv.add(offset)).level(float(1.6));
    const light = broad.mul(0.48).add(patch.mul(0.31)).add(0.83);
    const grove = smoothstep(0.38, 0.65, biome.a.mul(0.78).add(broad.mul(0.53)).add(patch.mul(0.55)).add(grain.mul(0.24)));
    const trees = grove.mul(canopyEnabled).mul(float(1).sub(smoothstep(1500, 3200, altitude)));
    const canopy = mix(color('#10462f'), color('#578431'), patch.add(0.42));
    const soil = mix(mix(biome.rgb, meadow, 0.12), canopy, trees).mul(light);
    const latitude = smoothstep(0.48, 0.96, up.y.abs());
    const frost = smoothstep(4900, 6400, altitude.add(latitude.mul(5400)).add(grain.mul(550)));
    const upland = smoothstep(1400, 4300, altitude).max(cliff);
    const wild = mix(mix(sand, stone, exposure), mix(mix(soil, granite, upland), color('#e5e9e6'), frost.mul(float(1).sub(cliff.mul(0.7)))), smoothstep(0, 68, tide));
    // Sheltered banks stay dark. Only expose gravel in isolated sunny patches.
    const bankLevel = river.add(patch.mul(0.08)).add(grain.mul(0.06));
    const gravelBar = smoothstep(0.36, 0.68, patch.add(broad.mul(0.42)).add(grain.mul(0.22)));
    const riparian = mix(color('#124431'), reeds, strata.mul(0.58));
    const bankCover = mix(riparian, stone, gravelBar.mul(smoothstep(0.29, 0.5, river)));
    // Lifting a flat miniature plot above the sphere adds kilometres of artificial relief.
    // Keep lowland colours across the shoulder. Rivers still use the original river sample.
    const lowland = valley?.miniature
      ? mix(soil,wild,smoothstep(128,153,length(p.sub(valley.origin)).div(miniatureScale)))
      : wild;
    const fringe = mix(lowland, bankCover, smoothstep(0.02, 0.45, river).mul(0.94));
    const channel = smoothstep(0.49, 0.63, bankLevel);
    const current = mix(color('#19605b'), color('#064157'), smoothstep(0.57, 0.97, river))
      .mul(patch.mul(0.28).add(1));
    const shallows = settlement || valley?.connected
      ? mix(color('#309b8b'), current, smoothstep(0.54,0.87,bankLevel))
      : current;
    let stream = mix(fringe, shallows, channel);
    if (settlement) {
      const ink = texture(settlement.map,water.atlasUv(up,float(1-1/settlement.side)));
      const delta = p.sub(settlement.centre);
      const offset = vec2(dot(p,settlement.east),dot(p,settlement.south))
        .mul(RADIUS*RADIUS/miniatureScale).div(dot(p,settlement.centre).max(RADIUS*RADIUS*0.85));
      const plot = texture(settlement.close.map,offset.div(256).add(0.5));
      const close = float(1).sub(smoothstep(87,116,length(delta).div(miniatureScale)))
        .mul(float(1).sub(smoothstep(260000,540000,length(cameraPosition.sub(p)))));
      const wide = mix(stream,ink.rgb,ink.a.mul(float(1).sub(smoothstep(0.22,0.54,river))));
      stream = mix(wide,mix(stream,plot.rgb,plot.a),close);
    }
    if (valley) stream = valley.apply(p, stream,river);
    if (pad) {
      const local = p.sub(pad.xyz);
      // Keep the ground pattern anchored as the pad moves vertically.
      const rise = dot(local, up);
      const planar = local.sub(up.mul(rise.clamp(-150, 150)));
      const distance = length(planar);
      const grit = mx_noise_float(planar.mul(0.57));
      const dirt = mix(color('#78593d'), color('#c5ac7c'), grit.mul(0.4).add(0.48));
      const edgeNoise = mx_noise_float(planar.mul(0.13)).mul(5);
      const bank = float(1).sub(smoothstep(pad.w.add(20), pad.w.add(55), distance.add(edgeNoise)));
      const bare = bank.mul(smoothstep(0.8, 10, rise.abs().add(edgeNoise.mul(0.7))));
      const earth = mix(color('#513321'), color('#9a754b'), grit.mul(0.35).add(edgeNoise.mul(0.04)).add(0.5));
      stream = mix(stream, earth, bare.mul(0.94));
      const cover = float(1).sub(smoothstep(pad.w.sub(6), pad.w.add(12), distance.add(edgeNoise)));
      stream = mix(stream, dirt, cover);
    }
    const soilColour = (bay ? mix(stream, streets(), mask) : stream).mul(grain.mul(0.23).add(1));
    const ice = iceColour(up, broad, patch, grain);
    const frozen = water.iceCover(up);
    const surface = mix(soilColour, ice, smoothstep(0, 0.5, frozen));
    return { ...below, albedo: water.borders.paint(up, surface.mul(water.shade.at(up))),
      roughness: mix(float(0.93), float(0.36), channel.mul(float(1).sub(mask))) };
  },
}];
