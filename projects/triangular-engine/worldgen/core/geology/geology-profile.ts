import { IVec3 } from '../vec3';

/** Bodies with an authored geological history. Add a profile here to support another body. */
export type GeologyBody = 'moon';

/** Plain data describing one body's geology, safe to send to a worker. Same values, same surface. */
export interface IGeologyConfig {
  /** Generator version. A change to the generated surface needs a new version. */
  readonly version: 1;
  readonly body: GeologyBody;
  readonly seed: number;
  /** Body radius in metres. Features keep the real body's proportions at any size. */
  readonly radiusM: number;
  /** Multiplies every height. 1 keeps true slopes. */
  readonly reliefScale?: number;
  /** Diameter in metres of the smallest generated crater. Default 4. */
  readonly minFeatureM?: number;
  /** Direction that carries most of the lava plains, normally the side facing the parent. Default +X. */
  readonly nearSide?: IVec3;
}

/** Settings of an airless, impact-dominated body. Lengths are kilometres on the real reference body. */
export interface IGeologyProfile {
  readonly referenceRadiusKm: number;
  /** A height no generated ground reaches. Consumers that expect dry land above a sea level put it here. */
  readonly floorKm: number;
  /** Height difference between the far and near side means. */
  readonly dichotomyKm: number;
  readonly giantBasinRadiusKm: number;
  readonly basinCount: number;
  readonly basinRadiusKm: readonly [number, number];
  /** Individually placed craters and their diameter range and cumulative size-frequency slope. */
  readonly craterCount: number;
  readonly craterDiameterKm: readonly [number, number];
  readonly craterSlope: number;
  /** Fraction of the placed craters that formed after the lava plains. */
  readonly youngCraterFraction: number;
  /** Diameters around which bowls give way to flat floors, terraces and central peaks. */
  readonly complexTransitionKm: readonly [number, number];
  /** Share of large craters surviving on the lava plains, relative to the highlands. */
  readonly mareCraterRetention: number;
  readonly rillesPerMare: number;
  readonly ridgesPerMare: number;
  readonly scarpCount: number;
  readonly domeFields: number;
  readonly craterChains: number;
}

/** Crater count follows the 5,185 mapped lunar craters of at least 20 km (Head et al. 2010). */
export const MOON_GEOLOGY: IGeologyProfile = {
  referenceRadiusKm: 1737.4,
  floorKm: -12,
  dichotomyKm: 1.9,
  giantBasinRadiusKm: 1150,
  basinCount: 22,
  basinRadiusKm: [150, 560],
  craterCount: 5185,
  craterDiameterKm: [20, 290],
  craterSlope: 1.9,
  youngCraterFraction: 0.09,
  complexTransitionKm: [12, 26],
  mareCraterRetention: 0.12,
  rillesPerMare: 3,
  ridgesPerMare: 6,
  scarpCount: 60,
  domeFields: 7,
  craterChains: 26,
};

export const GEOLOGY_PROFILES: Readonly<Record<GeologyBody, IGeologyProfile>> = { moon: MOON_GEOLOGY };

export type ResolvedGeologyConfig = Required<IGeologyConfig>;

/** Validates a config, which may be untyped worker data, and fills in the defaults. */
export function resolveGeologyConfig(config: IGeologyConfig): ResolvedGeologyConfig {
  const { version, body, seed, radiusM, reliefScale = 1, minFeatureM = 4, nearSide = { x: 1, y: 0, z: 0 } } = config;
  if (version !== 1) throw new Error(`Unsupported geology version: ${version}`);
  if (!Object.hasOwn(GEOLOGY_PROFILES, body)) throw new Error(`Unknown geology body: ${body}`);
  if (!Number.isInteger(seed) || seed < 0) throw new Error(`Geology seed must be a non-negative integer: ${seed}`);
  for (const [name, value] of Object.entries({ radiusM, reliefScale, minFeatureM })) {
    if (!Number.isFinite(value) || value <= 0) throw new Error(`Geology ${name} must be positive: ${value}`);
  }
  const length = Math.hypot(nearSide.x, nearSide.y, nearSide.z);
  if (!Number.isFinite(length) || length === 0) throw new Error('Geology nearSide must be a direction');
  return {
    version, body, seed, radiusM, reliefScale, minFeatureM,
    nearSide: { x: nearSide.x / length, y: nearSide.y / length, z: nearSide.z / length },
  };
}

/** Stable identity for caches and saves. Equal keys mean equal surfaces. Empty when there is no geology. */
export function geologyKey(config: IGeologyConfig | undefined): string {
  if (!config) return '';
  const c = resolveGeologyConfig(config);
  return `:geology-${c.version}-${c.body}-${c.seed}-${c.radiusM}-${c.reliefScale}-${c.minFeatureM}-${c.nearSide.x},${c.nearSide.y},${c.nearSide.z}`;
}
