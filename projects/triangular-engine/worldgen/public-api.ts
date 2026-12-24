/** Framework-free deterministic Voronoi cell-graph planet generation (V4, see docs/runbook/022). */
export * from './core/vec3';
export * from './core/seeded-random';
export * from './core/fibonacci-sphere';
export * from './core/convex-hull3';
export * from './core/dual-cells';
export * from './core/corner-graph';
export * from './core/lloyd-relaxation';
export * from './core/planet-graph';
export * from './core/landmasses';
export * from './core/cell-path';
export * from './core/plate-tectonics';
export * from './core/plate-boundaries';
export * from './core/elevation';
export {
  cellCornerElevation,
  findCellAt,
  findCellNear,
  sampleElevation,
  sampleElevationNear,
} from './core/sample-elevation';
export * from './core/planet-surface';
export { ILLUSTRATIVE_TERRAIN_DEFAULTS, resolveIllustrativeTerrain, illustrativeTerrainKey } from './core/illustrative-terrain';
export type { IIllustrativeTerrainConfig } from './core/illustrative-terrain';
export * from './core/planet-surface-bake';
export * from './core/chunking';
export * from './core/sub-cells';
export * from './core/collider-patch';
export * from './core/terrain-edits';
export * from './core/salience';
export * from './core/tectonics';
export * from './core/climate';
export * from './core/biomes';
export * from './core/rivers';
export * from './core/ridges';
export * from './core/coastlines';
export * from './core/polyline-detail';
export * from './core/ecology';
export * from './core/ecology-diff';
export * from './core/geological-shapes';
export * from './core/features';
export * from './core/impact-craters';
export * from './core/world-profile';
export * from './core/cell-borders';
export * from './core/cell-planet-world';
export { MOON_GEOLOGY, resolveGeologyConfig, geologyKey } from './core/geology/geology-profile';
export type { GeologyBody, IGeologyConfig, IGeologyProfile, ResolvedGeologyConfig } from './core/geology/geology-profile';
export { summarizeGeologyCells, cellsOfFeature } from './core/geology/geology-cells';
export type { IGeologyCells } from './core/geology/geology-cells';
export { buildPlanetGeology, GEOLOGY_UNITS } from './core/geology/planet-geology';
export type { GeologyFeatureKind, GeologyUnit, IGeologyFeature, IGeologySample, IPlanetGeology } from './core/geology/planet-geology';
