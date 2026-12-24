import { buildPlanetEcology, IPlanetEcology } from './ecology';
import { computeFeatures, IPlanetFeatures } from './features';
import { generateImpactCraters, IImpactCraterResult } from './impact-craters';
import { buildPlanetGraphCore, IPlanetGraphCore } from './planet-graph';
import { createPlanetSurfaceSampler, IPlanetSurfaceSampler } from './planet-surface';
import { deriveIsLand } from './elevation';
import { buildPlanetTectonics, IPlanetTectonics } from './tectonics';
import { IVec3 } from './vec3';
import { summarizeGeologyCells } from './geology/geology-cells';
import { GEOLOGY_PROFILES, IGeologyConfig } from './geology/geology-profile';
import { buildPlanetGeology, IPlanetGeology } from './geology/planet-geology';
import { IIllustrativeTerrainConfig } from './illustrative-terrain';
import { IWorldProfile, WORLD_PROFILES, WorldProfileKind } from './world-profile';

export interface ICellPlanetWorldParams {
  readonly cellCount: number;
  readonly seed: number;
  readonly relaxationIterations?: number;
  readonly jitter?: number;
  readonly plateCount?: number;
  readonly worldProfileKind?: WorldProfileKind;
  readonly terrain?: IIllustrativeTerrainConfig;
  /**
   * Replaces the per-cell craters and landforms with continuous geology. Uses this world's `seed`. The profile must
   * match `geology.body`. The map graph then only summarises the ground, it no longer shapes it.
   */
  readonly geology?: IWorldGeologyConfig;
}

export interface IWorldGeologyConfig extends Omit<IGeologyConfig, 'seed'> {
  /** Metres per elevation unit. Use the value the consumer multiplies sampler heights by, to get true metres back. */
  readonly heightScaleM: number;
}

/**
 * One canonical cell-planet world: graph building, tectonics, multi-scale impact cratering,
 * ecology & biomes, and the detailed surface sampler that rendering and physics read from.
 */
export interface ICellPlanetWorld {
  readonly graph: IPlanetGraphCore;
  readonly tectonics: IPlanetTectonics;
  readonly ecology: IPlanetEcology;
  readonly features: IPlanetFeatures;
  readonly sampler: IPlanetSurfaceSampler;
  readonly impactCraters?: IImpactCraterResult;
  /** Present when the world was built with `geology`. Heights in metres above the datum, features and materials. */
  readonly geology?: IPlanetGeology;
  readonly profile: IWorldProfile;
  readonly eMin: number;
  readonly eMax: number;
  readonly maxSlope: number;
  /** Canonical elevation relative to sea level (unitless, pre height-scale). */
  readonly relativeElevation: (direction: IVec3) => number;
  readonly isLand: (direction: IVec3) => boolean;
}

/** Adapts continuous geology to the unitless elevations and sea level that world consumers read. */
function buildWorldGeology(config: IWorldGeologyConfig, seed: number, profileKind: WorldProfileKind) {
  const { heightScaleM, ...rest } = config;
  if (!Number.isFinite(heightScaleM) || heightScaleM <= 0) throw new Error(`Geology heightScaleM must be positive: ${heightScaleM}`);
  if (profileKind !== config.body) throw new Error(`Geology for "${config.body}" needs that world profile, not "${profileKind}"`);
  const surface = buildPlanetGeology({ ...rest, seed });
  const { radiusM, reliefScale } = surface.config, { floorKm, referenceRadiusKm } = GEOLOGY_PROFILES[config.body];
  const floor = ((floorKm / referenceRadiusKm) * radiusM * reliefScale) / heightScaleM;
  const sample = (direction: IVec3) => {
    const elevation = surface.elevationM(direction) / heightScaleM;
    return { baseElevation: elevation, ridgeRelief: 0, riverCarve: 0, elevation, seaLevel: floor, isLand: true };
  };
  const sampler: IPlanetSurfaceSampler = { sample, sampleNear: sample };
  return { surface, sampler, floor, heightScaleM };
}

export function buildCellPlanetWorld(
  params: ICellPlanetWorldParams,
): ICellPlanetWorld {
  const profileKind = params.worldProfileKind ?? 'terran';
  const profile = WORLD_PROFILES[profileKind] ?? WORLD_PROFILES.terran;
  const seed = params.seed;

  const graph = buildPlanetGraphCore({
    cellCount: params.cellCount,
    seed,
    relaxationIterations: params.relaxationIterations ?? 2,
    jitter: params.jitter ?? 0.15,
  });

  const tectonics = buildPlanetTectonics(graph, {
    plateCount: params.plateCount ?? profile.tectonics?.plateCount ?? 10,
    seed,
    ...profile.tectonics,
  });

  if (params.geology && params.terrain) throw new Error('A world takes either `terrain` or `geology`, not both');
  const geology = params.geology && buildWorldGeology(params.geology, seed, profileKind);
  const cells = geology && summarizeGeologyCells(graph, geology.surface);

  let impactCraters: IImpactCraterResult | undefined;
  if (geology && cells) {
    tectonics.seaLevelElevation = geology.floor;
    tectonics.elevation = cells.elevationM.map((metres) => metres / geology.heightScaleM);
    tectonics.ridgeCellIds = [];
  } else if (profile.impactCraters) {
    impactCraters = generateImpactCraters(graph, tectonics.elevation, {
      seed,
      ...profile.impactCraters,
    });
    tectonics.elevation = impactCraters.elevation;
  }

  tectonics.isLand = deriveIsLand(
    graph,
    tectonics.elevation,
    tectonics.seaLevelElevation,
    profile.tectonics?.minRegionCellFraction,
  );

  const generated = buildPlanetEcology(graph, tectonics, {
    climate: profile.climate,
    biomes: {
      archetype: profile.archetype,
      ...profile.biomes,
      craterLandform: cells?.landform ?? impactCraters?.craterLandform,
    },
  });
  // Ridge and river paths come from plate and rainfall rules that do not apply here.
  const ecology: IPlanetEcology = geology
    ? { ...generated, ridgePaths: [], ridgePathStrength: [], ridgePeaks: [], ridgePeakCellIds: [], riverPaths: [], riverFlow: [] }
    : generated;

  const features = computeFeatures(
    graph,
    tectonics,
    ecology.waterBodyKind,
    profile.features,
  );

  const sampler = geology ? geology.sampler : createPlanetSurfaceSampler(graph, tectonics, ecology, {
    features,
    featureComposition: 'cell',
    illustrativeTerrain: params.terrain,
  });

  let eMin = Infinity;
  let eMax = -Infinity;
  for (let i = 0; i < tectonics.elevation.length; i += 1) {
    const e = tectonics.elevation[i]!;
    if (e < eMin) eMin = e;
    if (e > eMax) eMax = e;
  }

  let maxSlope = 0;
  for (let i = 0; i < ecology.slope.length; i += 1) {
    const s = ecology.slope[i] ?? 0;
    if (s > maxSlope) maxSlope = s;
  }

  return {
    graph,
    tectonics,
    ecology,
    features,
    sampler,
    impactCraters,
    ...(geology ? { geology: geology.surface } : {}),
    profile,
    eMin,
    eMax,
    maxSlope,
    relativeElevation: (direction: IVec3) => {
      const sample = sampler.sample(direction);
      return sample.elevation - sample.seaLevel;
    },
    isLand: (direction: IVec3) => sampler.sample(direction).isLand,
  };
}
