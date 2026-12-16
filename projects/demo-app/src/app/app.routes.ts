import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'planetary-clouds-poc',
    loadComponent: () =>
      import('./pages/planetary-clouds-poc/planetary-clouds-poc-page.component').then(
        (m) => m.PlanetaryCloudsPocPageComponent,
      ),
  },
  {
    path: 'volumetric-cumulus-poc',
    loadComponent: () =>
      import('./pages/volumetric-cumulus-poc/volumetric-cumulus-poc-page.component').then(
        (m) => m.VolumetricCumulusPocPageComponent,
      ),
  },
  {
    path: 'capsule-crowd',
    loadComponent: () => import('./pages/capsule-crowd/capsule-crowd-page.component').then(m => m.CapsuleCrowdPageComponent),
  },
  {
    path: 'crowd-navigation-grid',
    loadComponent: () => import('./pages/crowd-navigation-grid/crowd-navigation-grid-page.component').then(m => m.CrowdNavigationGridPageComponent),
  },
  {
    path: 'cat-space-program',
    loadComponent: () => import('./pages/cat-space-program/cat-space-program-page.component').then(m => m.CatSpaceProgramPageComponent),
  },
  {
    path: 'illustrative-cell-planet',
    loadComponent: () => import('./pages/illustrative-cell-planet/illustrative-cell-planet-page.component').then(m => m.IllustrativeCellPlanetPageComponent),
  },
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./pages/demo-index/demo-index.component').then(
        ({ DemoIndexComponent }) => DemoIndexComponent,
      ),
  },
  {
    path: 'engine-demo',
    loadComponent: () =>
      import('./engine-demo/engine-demo.component').then(
        ({ EngineDemoComponent }) => EngineDemoComponent,
      ),
  },
  {
    path: 'impostor-baker',
    loadComponent: () =>
      import('./pages/impostor-baker/impostor-baker-page.component').then(
        ({ ImpostorBakerPageComponent }) => ImpostorBakerPageComponent,
      ),
  },
  {
    path: 'camera-and-floating-origin',
    loadComponent: () =>
      import('./pages/camera-floating-origin/camera-floating-origin-page.component').then(
        ({ CameraFloatingOriginPageComponent }) =>
          CameraFloatingOriginPageComponent,
      ),
  },
  {
    path: 'multi-viewport-lab',
    loadComponent: () =>
      import('./pages/multi-viewport-lab/multi-viewport-lab-page.component').then(
        ({ MultiViewportLabPageComponent }) => MultiViewportLabPageComponent,
      ),
  },
  {
    path: 'offline-render-lab',
    loadComponent: () =>
      import('./pages/offline-render-lab/offline-render-lab-page.component').then(
        ({ OfflineRenderLabPageComponent }) => OfflineRenderLabPageComponent,
      ),
  },
  {
    path: 'audio-lab',
    loadComponent: () =>
      import('./pages/audio-lab/audio-lab-page.component').then(
        ({ AudioLabPageComponent }) => AudioLabPageComponent,
      ),
  },
  {
    path: 'vfx-lab',
    loadComponent: () =>
      import('./pages/vfx-lab/vfx-lab-page.component').then(
        ({ VfxLabPageComponent }) => VfxLabPageComponent,
      ),
  },
  {
    path: 'csm-lab',
    loadComponent: () =>
      import('./pages/csm-lab/csm-lab-page.component').then(
        ({ CsmLabPageComponent }) => CsmLabPageComponent,
      ),
  },
  {
    path: 'takram-clouds-spike',
    loadComponent: () =>
      import('./pages/deprecated-takram/deprecated-takram-page.component').then(
        ({ DeprecatedTakramPageComponent }) => DeprecatedTakramPageComponent,
      ),
  },
  {
    path: 'bob-hair-lock-spike',
    loadComponent: () =>
      import('./bob-hair-lock-spike/bob-hair-lock-spike.component').then(
        ({ BobHairLockSpikeComponent }) => BobHairLockSpikeComponent,
      ),
  },
  {
    path: 'gpu-morph-lod-spike',
    loadComponent: () =>
      import('./gpu-morph-lod-spike/gpu-morph-lod-spike.component').then(
        ({ GpuMorphLodSpikeComponent }) => GpuMorphLodSpikeComponent,
      ),
  },
  {
    path: 'clipmap-far-coverage-spike',
    loadComponent: () =>
      import('./clipmap-far-coverage-spike/clipmap-far-coverage-spike.component').then(
        ({ ClipmapFarCoverageSpikeComponent }) => ClipmapFarCoverageSpikeComponent,
      ),
  },
  {
    path: 'planet-surface-detail-spike',
    loadComponent: () =>
      import('./planet-surface-detail-spike/planet-surface-detail-spike.component').then(
        ({ PlanetSurfaceDetailSpikeComponent }) => PlanetSurfaceDetailSpikeComponent,
      ),
  },
  {
    path: 'cloud-ground-shadows-spike',
    loadComponent: () =>
      import('./cloud-ground-shadows-spike/cloud-ground-shadows-spike.component').then(
        (m) => m.CloudGroundShadowsSpikeComponent,
      ),
  },
  {
    path: 'lod-surface-morph-spike',
    loadComponent: () =>
      import('./lod-surface-morph-spike/lod-surface-morph-spike.component').then(
        ({ LodSurfaceMorphSpikeComponent }) => LodSurfaceMorphSpikeComponent,
      ),
  },
  {
    path: 'water-lod-spike',
    loadComponent: () =>
      import('./water-lod-spike/water-lod-spike.component').then(
        ({ WaterLodSpikeComponent }) => WaterLodSpikeComponent,
      ),
  },
  {
    path: 'water-fft-spike',
    loadComponent: () =>
      import('./water-fft-spike/water-fft-spike.component').then(
        ({ WaterFftSpikeComponent }) => WaterFftSpikeComponent,
      ),
  },
  {
    path: 'water-lod-spike-sphere',
    loadComponent: () =>
      import('./water-lod-spike/water-lod-spike-sphere.component').then(
        ({ WaterLodSpikeSphereComponent }) => WaterLodSpikeSphereComponent,
      ),
  },
  {
    path: 'spikes',
    loadComponent: () =>
      import('./pages/spikes-index/spikes-index.component').then(
        ({ SpikesIndexComponent }) => SpikesIndexComponent,
      ),
  },
  {
    path: 'takram-clouds',
    loadComponent: () =>
      import('./pages/deprecated-takram/deprecated-takram-page.component').then(
        ({ DeprecatedTakramPageComponent }) => DeprecatedTakramPageComponent,
      ),
  },
  {
    path: 'takram-mini-planet',
    loadComponent: () =>
      import('./pages/deprecated-takram/deprecated-takram-page.component').then(
        ({ DeprecatedTakramPageComponent }) => DeprecatedTakramPageComponent,
      ),
  },
  {
    path: 'takram-cylinder-clouds',
    loadComponent: () =>
      import('./pages/deprecated-takram/deprecated-takram-page.component').then(
        ({ DeprecatedTakramPageComponent }) => DeprecatedTakramPageComponent,
      ),
  },
  {
    path: 'cloud-puffs-lab',
    loadComponent: () =>
      import('./pages/cloud-puffs-lab/cloud-puffs-lab-page.component').then(
        ({ CloudPuffsLabPageComponent }) => CloudPuffsLabPageComponent,
      ),
  },
  {
    path: 'terrain-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/terrain-lab/terrain-lab-page.component').then(
        ({ TerrainLabPageComponent }) => TerrainLabPageComponent,
      ),
  },
  {
    path: 'cdlod-planet-lab',
    loadComponent: () =>
      import('./pages/cdlod-planet-lab/cdlod-planet-lab-page.component').then(
        ({ CdlodPlanetLabPageComponent }) => CdlodPlanetLabPageComponent,
      ),
  },
  {
    path: 'cell-planet-lab',
    loadComponent: () =>
      import('./pages/cell-planet-lab/cell-planet-lab-page.component').then(
        ({ CellPlanetLabPageComponent }) => CellPlanetLabPageComponent,
      ),
  },
  {
    path: 'planet-archetypes-lab',
    loadComponent: () =>
      import('./pages/planet-archetypes-lab/planet-archetypes-lab-page.component').then(
        ({ PlanetArchetypesLabPageComponent }) => PlanetArchetypesLabPageComponent,
      ),
  },
  {
    path: 'cell-subdivision-lod-lab',
    loadComponent: () =>
      import('./pages/cell-subdivision-lod-lab/cell-subdivision-lod-lab-page.component').then(
        ({ CellSubdivisionLodLabPageComponent }) => CellSubdivisionLodLabPageComponent,
      ),
  },
  {
    path: 'cell-planet-map',
    loadComponent: () =>
      import('./pages/cell-planet-map/cell-planet-map-page.component').then(
        ({ CellPlanetMapPageComponent }) => CellPlanetMapPageComponent,
      ),
  },
  {
    path: 'cell-planet-25d-map',
    loadComponent: () =>
      import('./pages/cell-planet-25d-map/cell-planet-25d-map-page.component').then(
        ({ CellPlanet25dMapPageComponent }) => CellPlanet25dMapPageComponent,
      ),
  },
  {
    path: 'terrain-chunk-optimizer-lab',
    loadComponent: () =>
      import('./pages/terrain-chunk-optimizer-lab/terrain-chunk-optimizer-lab-page.component').then(
        ({ TerrainChunkOptimizerLabPageComponent }) =>
          TerrainChunkOptimizerLabPageComponent,
      ),
  },
  {
    path: 'terrain-chunk-streaming-lab',
    loadComponent: () =>
      import('./pages/terrain-chunk-streaming-lab/terrain-chunk-streaming-lab-page.component').then(
        ({ TerrainChunkStreamingLabPageComponent }) =>
          TerrainChunkStreamingLabPageComponent,
      ),
  },
  {
    path: 'planet-terrain-sphere-lab',
    loadComponent: () =>
      import('./pages/planet-terrain-sphere-lab/planet-terrain-sphere-lab-page.component').then(
        ({ PlanetTerrainSphereLabPageComponent }) =>
          PlanetTerrainSphereLabPageComponent,
      ),
  },
  {
    path: 'planet-physics-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/planet-physics-lab/planet-physics-lab-page.component').then(
        ({ PlanetPhysicsLabPageComponent }) => PlanetPhysicsLabPageComponent,
      ),
  },
  {
    path: 'navigation-lab',
    loadComponent: () =>
      import('./pages/navigation-lab/navigation-lab-page.component').then(
        ({ NavigationLabPageComponent }) => NavigationLabPageComponent,
      ),
  },
  {
    path: 'river-lab',
    loadComponent: () =>
      import('./pages/river-lab/river-lab-page.component').then(
        ({ RiverLabPageComponent }) => RiverLabPageComponent,
      ),
  },
  {
    path: 'water',
    loadComponent: () =>
      import('./pages/water/water-page.component').then(
        ({ WaterPageComponent }) => WaterPageComponent,
      ),
  },
  {
    path: 'water-surface-spike',
    loadComponent: () =>
      import('./pages/water-surface-spike/water-surface-spike-page.component').then(
        ({ WaterSurfaceSpikePageComponent }) => WaterSurfaceSpikePageComponent,
      ),
  },
  {
    path: 'water-lod-poc',
    loadComponent: () =>
      import('./pages/water-lod-poc/water-lod-poc-page.component').then(
        ({ WaterLodPocPageComponent }) => WaterLodPocPageComponent,
      ),
  },
  {
    path: 'water-material-poc',
    loadComponent: () =>
      import('./pages/water-material-poc/water-material-poc-page.component').then(
        ({ WaterMaterialPocPageComponent }) => WaterMaterialPocPageComponent,
      ),
  },
  {
    path: 'water-sphere-poc',
    loadComponent: () =>
      import('./pages/water-sphere-poc/water-sphere-poc-page.component').then(
        ({ WaterSpherePocPageComponent }) => WaterSpherePocPageComponent,
      ),
  },
  {
    path: 'water-cylinder-poc',
    loadComponent: () =>
      import('./pages/water-cylinder-poc/water-cylinder-poc-page.component').then(
        ({ WaterCylinderPocPageComponent }) => WaterCylinderPocPageComponent,
      ),
  },
  {
    path: 'water-buoyancy-poc',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/water-buoyancy-poc/water-buoyancy-poc-page.component').then(
        ({ WaterBuoyancyPocPageComponent }) => WaterBuoyancyPocPageComponent,
      ),
  },
  {
    path: 'ribcage-lab',
    loadComponent: () =>
      import('./pages/ribcage-lab/ribcage-lab-page.component').then(
        ({ RibcageLabPageComponent }) => RibcageLabPageComponent,
      ),
  },
  {
    path: 'trail-lab',
    loadComponent: () =>
      import('./pages/trail-lab/trail-lab-page.component').then(
        ({ TrailLabPageComponent }) => TrailLabPageComponent,
      ),
  },
  {
    path: 'scatter-lab',
    loadComponent: () =>
      import('./pages/scatter-lab/scatter-lab-page.component').then(
        ({ ScatterLabPageComponent }) => ScatterLabPageComponent,
      ),
  },
  {
    path: 'scatter-physics-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/scatter-physics-lab/scatter-physics-lab-page.component').then(
        ({ ScatterPhysicsLabPageComponent }) => ScatterPhysicsLabPageComponent,
      ),
  },
  {
    path: 'spline-lab',
    loadComponent: () =>
      import('./pages/spline-lab/spline-lab-page.component').then(
        ({ SplineLabPageComponent }) => SplineLabPageComponent,
      ),
  },
  {
    path: 'life-lab',
    loadComponent: () =>
      import('./pages/life-lab/life-lab-page.component').then(
        ({ LifeLabPageComponent }) => LifeLabPageComponent,
      ),
  },
  {
    path: 'flora-lab',
    loadComponent: () =>
      import('./pages/flora-lab/flora-lab-page.component').then(
        ({ FloraLabPageComponent }) => FloraLabPageComponent,
      ),
  },
  {
    path: 'flora-scatter-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/flora-scatter-lab/flora-scatter-lab-page.component').then(
        ({ FloraScatterLabPageComponent }) => FloraScatterLabPageComponent,
      ),
  },
  {
    path: 'flora-affordance-lab',
    loadComponent: () =>
      import('./pages/flora-affordance-lab/flora-affordance-lab-page.component').then(
        ({ FloraAffordanceLabPageComponent }) => FloraAffordanceLabPageComponent,
      ),
  },
  {
    path: 'meadow-lab',
    loadComponent: () =>
      import('./pages/meadow-lab/meadow-lab-page.component').then(
        ({ MeadowLabPageComponent }) => MeadowLabPageComponent,
      ),
  },
  {
    path: 'animals-lab',
    loadComponent: () =>
      import('./pages/animals-lab/animals-lab-page.component').then(
        ({ AnimalsLabPageComponent }) => AnimalsLabPageComponent,
      ),
  },
  {
    path: 'animals-worlds-lab',
    loadComponent: () =>
      import('./pages/animals-worlds-lab/animals-worlds-lab-page.component').then(
        ({ AnimalsWorldsLabPageComponent }) => AnimalsWorldsLabPageComponent,
      ),
  },
    {
      path: 'animals-terrain-world-lab',
      loadComponent: () => import('./pages/animals-terrain-world-lab/animals-terrain-world-lab-page.component').then(({ AnimalsTerrainWorldLabPageComponent }) => AnimalsTerrainWorldLabPageComponent),
    },
    {
      path: 'animals-herd-worlds-lab',
    loadComponent: () =>
      import('./pages/animals-herd-worlds-lab/animals-herd-worlds-lab-page.component').then(
        ({ AnimalsHerdWorldsLabPageComponent }) => AnimalsHerdWorldsLabPageComponent,
      ),
  },
  {
    path: 'animals-fish-worlds-lab',
    loadComponent: () =>
      import('./pages/animals-fish-worlds-lab/animals-fish-worlds-lab-page.component').then(
        ({ AnimalsFishWorldsLabPageComponent }) => AnimalsFishWorldsLabPageComponent,
      ),
  },

  {
    path: 'terrain-composer-lab',
    loadComponent: () =>
      import('./pages/terrain-composer-lab/terrain-composer-lab-page.component').then(
        ({ TerrainComposerLabPageComponent }) =>
          TerrainComposerLabPageComponent,
      ),
  },
  {
    path: 'geological-features-lab',
    loadComponent: () =>
      import('./pages/geological-features/geological-features-page.component').then(
        ({ GeologicalFeaturesPageComponent }) =>
          GeologicalFeaturesPageComponent,
      ),
  },
  {
    path: 'vehicle-trail-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/vehicle-trail-lab/vehicle-trail-lab-page.component').then(
        ({ VehicleTrailLabPageComponent }) => VehicleTrailLabPageComponent,
      ),
  },
  {
    path: 'soft-body-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/soft-body-lab/soft-body-lab-page.component').then(
        ({ SoftBodyLabPageComponent }) => SoftBodyLabPageComponent,
      ),
  },
  {
    path: 'destruction-poc',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/destruction-poc/destruction-poc-page.component').then(
        ({ DestructionPocPageComponent }) => DestructionPocPageComponent,
      ),
  },
  {
    path: 'parts-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/parts-lab/parts-lab-page.component').then(
        ({ PartsLabPageComponent }) => PartsLabPageComponent,
      ),
  },
  {
    path: 'structures-lab',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/structures-lab/structures-lab-page.component').then(
        ({ StructuresLabPageComponent }) => StructuresLabPageComponent,
      ),
  },
  {
    path: 'cities-lab',
    loadComponent: () =>
      import('./pages/cities-lab/cities-lab-page.component').then(
        ({ CitiesLabPageComponent }) => CitiesLabPageComponent,
      ),
  },
  {
    path: 'character-lab',
    loadComponent: () =>
      import('./pages/character-lab/character-lab-page.component').then(
        ({ CharacterLabPageComponent }) => CharacterLabPageComponent,
      ),
  },
  {
    path: 'character-studio',
    loadComponent: () =>
      import('./pages/character-studio/character-studio-page.component').then(
        ({ CharacterStudioPageComponent }) => CharacterStudioPageComponent,
      ),
  },
  {
    path: 'consensus-debrief',
    loadComponent: () =>
      import('./pages/consensus-debrief/consensus-debrief-page.component').then(
        ({ ConsensusDebriefPageComponent }) => ConsensusDebriefPageComponent,
      ),
  },
  {
    path: 'capsule-human-sandbox',
    loadComponent: () =>
      import('./pages/capsule-human-sandbox/capsule-human-sandbox-page.component').then(
        ({ CapsuleHumanSandboxPageComponent }) =>
          CapsuleHumanSandboxPageComponent,
      ),
  },
  {
    path: 'characters-lab',
    loadComponent: () =>
      import('./pages/characters-lab/characters-lab-page.component').then(
        ({ CharactersLabPageComponent }) => CharactersLabPageComponent,
      ),
  },
  {
    path: 'scene-inspection-lab',
    loadComponent: () =>
      import('./pages/scene-inspection-lab/scene-inspection-lab-page.component').then(
        ({ SceneInspectionLabPageComponent }) => SceneInspectionLabPageComponent,
      ),
  },
  {
    path: 'photo-mode-lab',
    loadComponent: () =>
      import('./pages/photo-mode-lab/photo-mode-lab-page.component').then(
        ({ PhotoModeLabPageComponent }) => PhotoModeLabPageComponent,
      ),
  },
  {
    path: 'cell-planet-globe',
    loadComponent: () =>
      import('./pages/cell-planet-globe/cell-planet-globe-page.component').then(
        ({ CellPlanetGlobePageComponent }) => CellPlanetGlobePageComponent,
      ),
  },
  {
    path: 'cell-planet-morph-spike',
    loadComponent: () =>
      import('./pages/cell-planet-morph-spike/cell-planet-morph-spike-page.component').then(
        ({ CellPlanetMorphSpikePageComponent }) => CellPlanetMorphSpikePageComponent,
      ),
  },
  {
    path: 'cell-planet-morph-streaming',
    loadComponent: () =>
      import('./pages/cell-planet-morph-streaming/cell-planet-morph-streaming-page.component').then(
        ({ CellPlanetMorphStreamingPageComponent }) => CellPlanetMorphStreamingPageComponent,
      ),
  },
  {
    path: 'plane-atmosphere',
    loadComponent: () =>
      import('./pages/atmosphere-lab/plane-atmosphere.component').then(
        ({ PlaneAtmosphereComponent }) => PlaneAtmosphereComponent,
      ),
  },
  {
    path: 'atmosphere-lab',
    loadComponent: () =>
      import('./pages/atmosphere-lab/atmosphere-lab-page.component').then(
        ({ AtmosphereLabPageComponent }) => AtmosphereLabPageComponent,
      ),
  },
  {
    path: 'cloud-volumes-lab',
    loadComponent: () =>
      import('./pages/cloud-volumes-lab/cloud-volumes-lab-page.component').then(
        ({ CloudVolumesLabPageComponent }) => CloudVolumesLabPageComponent,
      ),
  },
  {
    path: 'planet-shape-lab',
    loadComponent: () =>
      import('./pages/planet-shape-lab/planet-shape-lab-page.component').then(
        ({ PlanetShapeLabPageComponent }) => PlanetShapeLabPageComponent,
      ),
  },
  {
    path: 'lod-surface-lab',
    loadComponent: () =>
      import('./pages/lod-surface-lab/lod-surface-lab-page.component').then(
        ({ LodSurfaceLabPageComponent }) => LodSurfaceLabPageComponent,
      ),
  },
  {
    path: 'cylinder-coast',
    loadComponent: () => import('./pages/cylinder-coast/cylinder-coast.component').then(m => m.CylinderCoastComponent),
  },
  {
    path: 'planet-showcase',
    loadComponent: () => import('./pages/planet-showcase/planet-showcase.component').then(m => m.PlanetShowcaseComponent),
  },
  {
    path: 'planet-scene',
    loadComponent: () =>
      import('./pages/planet-scene/planet-scene-page.component').then(
        ({ PlanetScenePageComponent }) => PlanetScenePageComponent,
      ),
  },
  {
    path: 'jolt-perf',
    canActivate: [
      () =>
        import('triangular-engine/jolt').then(({ JoltPhysicsService }) =>
          JoltPhysicsService.load().then(() => true),
        ),
    ],
    loadComponent: () =>
      import('./pages/jolt-perf/jolt-perf-page.component').then(
        ({ JoltPerfPageComponent }) => JoltPerfPageComponent,
      ),
  },
  {
    path: 'collider-blocks-bench',
    loadComponent: () =>
      import('./pages/planet-shape-lab/collider-blocks/collider-blocks-bench-page.component').then(
        ({ ColliderBlocksBenchPageComponent }) => ColliderBlocksBenchPageComponent,
      ),
  },
  {
    path: 'development-map',
    loadComponent: () =>
      import('./pages/development-map/development-map-page.component').then(
        ({ DevelopmentMapPageComponent }) => DevelopmentMapPageComponent,
      ),
  },
  {
    path: 'tests',
    loadComponent: () =>
      import('./pages/test-results/test-results-page.component').then(
        ({ TestResultsPageComponent }) => TestResultsPageComponent,
      ),
  },
  {
    path: 'atmosphere-planet',
    loadComponent: () =>
      import('./pages/atmosphere-planet/atmosphere-planet-page.component').then(
        ({ AtmospherePlanetPageComponent }) => AtmospherePlanetPageComponent,
      ),
  },
  {
    path: 'atmosphere-multi-lab',
    loadComponent: () =>
      import('./pages/atmosphere-multi-lab/atmosphere-multi-lab-page.component').then(
        ({ AtmosphereMultiLabPageComponent }) => AtmosphereMultiLabPageComponent,
      ),
  },
  {
    path: 'cell-planet-tsl',
    loadComponent: () =>
      import('./pages/cell-planet-tsl/cell-planet-tsl-page.component').then(
        ({ CellPlanetTslPageComponent }) => CellPlanetTslPageComponent,
      ),
  },
  {
    path: 'planet-material-extensions',
    loadComponent: () =>
      import('./pages/planet-material-extensions/planet-material-extensions-page.component').then(
        ({ PlanetMaterialExtensionsPageComponent }) => PlanetMaterialExtensionsPageComponent,
      ),
  },
  {
    path: 'slope-suitability-lab',
    loadComponent: () =>
      import('./pages/slope-suitability-lab/slope-suitability-lab-page.component').then(
        ({ SlopeSuitabilityLabPageComponent }) => SlopeSuitabilityLabPageComponent,
      ),
  },
  {
    // Plan 050 Phase 0 throwaway spike; removed once `cell-planet-tsl` exists.
    path: 'tsl-webgpu-spike',
    loadComponent: () =>
      import('./pages/tsl-webgpu-spike/tsl-webgpu-spike-page.component').then(
        ({ TslWebgpuSpikePageComponent }) => TslWebgpuSpikePageComponent,
      ),
  },
  {
    path: 'cell-planet-morph-streaming-lib',
    loadComponent: () =>
      import(
        './pages/cell-planet-morph-streaming-lib/cell-planet-morph-streaming-lib-page.component'
      ).then(
        ({ CellPlanetMorphStreamingLibPageComponent }) => CellPlanetMorphStreamingLibPageComponent,
      ),
  },
];
