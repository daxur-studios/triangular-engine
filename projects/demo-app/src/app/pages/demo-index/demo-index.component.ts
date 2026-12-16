import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogThumbnailComponent } from '../../shared/catalog-thumbnails/catalog-thumbnail.component';
import { ThemeService } from '../../theme/theme.service';

export type DemoTier = 'gem' | 'lab' | 'archived';
export type DemoSort = 'default' | 'newest' | 'oldest' | 'title';

/** Sort order the demo hub loads with by default. */
export const DEFAULT_SORT: DemoSort = 'newest';

export interface DemoCategory {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface DemoItem {
  readonly id: string;
  readonly number: string;
  readonly title: string;
  readonly route: string;
  readonly categoryId: string;
  readonly tier: DemoTier;
  readonly createdAt: string;
  readonly entryPoints: readonly string[];
  readonly package: string;
  readonly description: string;
  readonly requiresJolt?: boolean;
  /** Set when the demo depends on code removed from the engine. */
  readonly deprecated?: boolean;
}

export const CATEGORIES: readonly DemoCategory[] = [
  {
    id: 'water',
    label: 'Water Simulation',
    description: 'Gerstner wave dynamics, multi-domain water, and underwater postprocessing.',
  },
  {
    id: 'terrain',
    label: 'Terrain & World Composition',
    description: 'Multi-domain terrain streaming, rivers, geological features, and composer tools.',
  },
  {
    id: 'fauna',
    label: 'Fauna & Ecosystems',
    description: 'Deterministic flocking, herds, aquatic schools, and multi-biome life networks.',
  },
  {
    id: 'vegetation',
    label: 'Vegetation & Procedural Scatter',
    description: 'Procedural flora, meadow grass sway, impostor baking, and instanced scatter.',
  },
  {
    id: 'atmosphere',
    label: 'Atmosphere & Sky',
    description: 'Volumetric atmosphere, cloud layers, and daylight cycle integration.',
  },
  {
    id: 'physics',
    label: 'Physics & FX',
    description: 'Ribbon trails, vehicle physics, soft-bodies, and destruction dynamics.',
  },
  {
    id: 'core',
    label: 'Core & Architecture',
    description: 'Scene architecture, floating origin precision, pathfinding, and splines.',
  },
];

export const DEMOS: readonly DemoItem[] = [
  {
    id: 'cylinder-coast', number: '104', title: 'O’Neill Cylinder Coast', route: '/cylinder-coast',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-12-15', entryPoints: ['core'], package: 'triangular-engine + ribcage',
    description: 'Unroll a spinning habitat into a planning map. Follow a throw over the tidal channel and compare terrain detail.',
  },
  {
    id: 'planetary-clouds-poc', number: '095', title: 'Planetary Clouds POC', route: '/planetary-clouds-poc',
    categoryId: 'atmosphere', tier: 'archived', createdAt: '2026-12-14', entryPoints: ['core'], package: 'triangular-engine (WebGPU TSL)',
    description: 'Archived POC (retired for a fresh restart): planetary-scale volumetric 3D Worley clouds + 4×4 temporal reprojection + angular crepuscular godrays across Small (0.01×), Medium (0.1×), and Large (1× Earth) planets.',
  },
  {
    id: 'volumetric-cumulus-poc', number: '094', title: 'Volumetric Cumulus POC', route: '/volumetric-cumulus-poc',
    categoryId: 'atmosphere', tier: 'archived', createdAt: '2026-12-14', entryPoints: ['core'], package: 'triangular-engine (WebGPU TSL)',
    description: 'Archived POC (retired for a fresh restart): procedural 3D Worley-eroded cumulus cloud with live multi-scattering, golden-hour atmosphere, and 3D volumetric godrays.',
  },
  {
    id: 'ribcage-lab', number: '093', title: 'Ribcage Lab', route: '/ribcage-lab',
    categoryId: 'physics', tier: 'lab', createdAt: '2026-12-10', entryPoints: ['demo-kit'], package: 'triangular-engine/demo-kit + ribcage',
    description: "Fly ribcage's node-beam two-stage rocket (wasm physics) with the DemoKit side camera following the craft.",
  },
  {
    id: 'capsule-crowd', number: '086a', title: 'Capsule Crowd', route: '/capsule-crowd',
    categoryId: 'core', tier: 'lab', createdAt: '2026-11-23',
    entryPoints: ['crowd-navigation', 'impostor'], package: 'triangular-engine/crowd-navigation + impostor',
    description: 'Compare shared low-poly meshes and animated octahedral impostors for the same 256 walking capsule humans.',
  },
  {
    id: 'bob-hair-lock-spike', number: '074a', title: 'WebGPU Bob Hair Lock', route: '/bob-hair-lock-spike',
    categoryId: 'core', tier: 'lab', createdAt: '2026-11-21', entryPoints: ['core'], package: 'triangular-engine',
    description: 'Adjust the hem of a curved hair lock generated with TSL on the capsule workshop scalp.',
  },
  {
    id: 'crowd-navigation-grid', number: '086', title: 'Crowd Navigation Grid Layers', route: '/crowd-navigation-grid',
    categoryId: 'core', tier: 'lab', createdAt: '2026-11-07', entryPoints: ['crowd-navigation'], package: 'triangular-engine/crowd-navigation',
    description: 'A generated island turned into a navigation grid: slope cost, structure, road and territory layers, flags, composed cost and clearance by unit class, drawn as switchable terrain overlays.',
  },
  {
    id: 'cat-space-program', number: '084', title: 'Cat Space Program · Moon Boop', route: '/cat-space-program',
    categoryId: 'core', tier: 'lab', createdAt: '2026-11-05', entryPoints: ['characters', 'procedural', 'testing'], package: 'triangular-engine/characters + procedural + testing',
    description: 'An incremental cat-stacking mission: one capsule human, catnip, food, six-kitten batches and a nearby Moon. Semantic scene actions, functional checks and narrated recording experiments.',
  },
  {
    id: 'character-studio', number: '20f', title: 'Capsule Character Studio', route: '/character-studio',
    categoryId: 'core', tier: 'lab', createdAt: '2026-10-31', entryPoints: ['characters', 'procedural'], package: 'triangular-engine/characters + procedural',
    description: 'A focused procedural capsule human and cat studio with editable character presets, appearance controls, expressions, and motion preview.',
  },
  {
    id: 'capsule-human-sandbox',
    number: '079',
    title: 'Capsule Human Sandbox',
    route: '/capsule-human-sandbox',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-11-01',
    entryPoints: ['characters', 'procedural'],
    package: 'triangular-engine/characters + procedural',
    description:
      'Use a procedural human in a playable scene: walk to a point, pick up a rock, sit in a chair, and switch between 1, 16, and 48 full characters.',
  },
  {
    id: 'characters-lab', number: '20e', title: 'Face Rig & Humanoid Lab', route: '/characters-lab',
    categoryId: 'core', tier: 'lab', createdAt: '2026-10-31', entryPoints: ['characters', 'procedural', 'testing'], package: 'triangular-engine/characters + procedural + testing',
    description: 'Procedural capsule humans and cats with customizable parts, animation, facial expressions, close-up visual verification, and reusable test evidence.',
  },
  {
    id: 'illustrative-cell-planet', number: '054', title: 'Illustrative Cell Planet', route: '/illustrative-cell-planet',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-10-18', entryPoints: ['worldgen', 'worldgen/render', 'testing'], package: 'triangular-engine',
    description: 'Controlled same-world comparison of low-relief plains, angular peaks and volcanoes, with repeatable camera tests.',
  },
  {
    id: 'planet-shape-lab', number: '055', title: 'Planet Shape Lab (test track)', route: '/planet-shape-lab',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-10-19', entryPoints: ['testing'], package: 'triangular-engine',
    description: 'Plan 055 Phase 0: a plain sphere at 64 km, 600 km and 6,371 km with shared camera poses, spin time warp, a feature registry and a WebGPU-only baseline test suite.',
  },
  {
    id: 'lod-surface-lab', number: '059', title: 'LOD Surface Lab', route: '/lod-surface-lab',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-10-25', entryPoints: ['testing'], package: 'triangular-engine',
    description: 'Plan 059 M1: one instanced grid on a 100 km plane and 10 km / 600 km cube-spheres, a CPU quadtree with 2:1 balance, edge folding, LOD colours, a crack probe and a WebGPU-only baseline suite.',
  },
  {
    id: 'planet-showcase', number: '094', title: 'Planet Showcase', route: '/planet-showcase',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-12-11', entryPoints: ['lod-surface', 'atmosphere'], package: 'triangular-engine',
    description: 'Caldera Bay · Compare shelf water and spherical waves over a carved inlet from four camera positions.',
  },
  {
    id: 'planet-scene', number: '059', title: 'Planet Scene', route: '/planet-scene',
    categoryId: 'terrain', tier: 'lab', createdAt: '2026-10-29', entryPoints: ['lod-surface', 'atmosphere', 'testing'], package: 'triangular-engine',
    description: 'Plan 059 G5: <planet> with <planetTerrain> and <planetAtmosphere> as a game writes it, at orbit, 20 km and the 2 m eye, with a descent, a turn, layer toggles, the morph slider and a WebGPU-only performance suite. Clouds are a placeholder.',
  },
  {
    id: 'test-results', number: '058', title: 'Test Results', route: '/tests',
    categoryId: 'core', tier: 'lab', createdAt: '2026-10-20', entryPoints: ['testing'], package: 'triangular-engine',
    description: 'Browse the browser test runs the dev result receiver saved: a case thumbnail, median and p95, the change from a baseline run, and two runs side by side.',
  },
  {
    id: 'development-map', number: '066', title: 'Development Map', route: '/development-map',
    categoryId: 'core', tier: 'lab', createdAt: '2026-10-25', entryPoints: ['development-map', 'testing'], package: 'triangular-engine/development-map',
    description: 'Explore feature branches, example pages, plan readiness, scope history and saved test evidence in one reusable view.',
  },
  // --- Shining Gems ---
  {
    id: 'photo-mode-lab',
    number: '00',
    title: 'Scenic World & Photo Mode',
    route: '/photo-mode-lab',
    categoryId: 'core',
    tier: 'gem',
    createdAt: '2026-08-28',
    entryPoints: ['procedural', 'terrain', 'scatter', 'water'],
    package: 'triangular-engine',
    description:
      'Multi-biome procedural landscape (coastal palms, meadow oaks, mountain pines, grass sway, 3D water, catch tower) with progressive anti-aliased (SSAA) 4K/8K photo capture.',
  },
  {
    id: 'audio-lab',
    number: '00a',
    title: '3D Spatial Audio & Mixer',
    route: '/audio-lab',
    categoryId: 'core',
    tier: 'gem',
    createdAt: '2026-10-01',
    entryPoints: ['triangular-engine'],
    package: 'triangular-engine',
    description:
      'Interactive 3D spatial audio with listener tracking, distance attenuation, revolving audio orbs, multi-bus volume mixing, and one-shot sound effects.',
  },
  {
    id: 'vfx-lab',
    number: '00b',
    title: 'GPU Particle & VFX System',
    route: '/vfx-lab',
    categoryId: 'core',
    tier: 'gem',
    createdAt: '2026-10-02',
    entryPoints: ['triangular-engine'],
    package: 'triangular-engine',
    description:
      'High-performance GPU-instanced billboard particles with real-time physics, campfire, sparks, magic portals, explosions, and live HUD parameter tuning.',
  },
  {
    id: 'csm-lab',
    number: '00c',
    title: 'Cascaded Shadow Maps (CSM)',
    route: '/csm-lab',
    categoryId: 'core',
    tier: 'gem',
    createdAt: '2026-10-03',
    entryPoints: ['triangular-engine'],
    package: 'triangular-engine',
    description:
      'Compare standard single-box shadows against multi-cascade depth partitioning (1-4 cascades) with razor-sharp contact shadows, frustum debug visualizer, and planetary altitude scaling.',
  },
  {
    id: 'water',
    number: '01',
    title: 'Water Library',
    route: '/water',
    categoryId: 'water',
    tier: 'gem',
    createdAt: '2026-07-25',
    entryPoints: ['water', 'terrain', 'postprocessing'],
    package: 'triangular-engine/water',
    description:
      'Official flat, sphere, and cylinder water demo with quality presets, motion dynamics, and underwater postprocessing.',
  },
  {
    id: 'terrain-lab',
    number: '02',
    title: 'Terrain Lab',
    route: '/terrain-lab',
    categoryId: 'terrain',
    tier: 'gem',
    createdAt: '2026-07-22',
    entryPoints: ['terrain', 'jolt'],
    package: 'triangular-engine/terrain',
    requiresJolt: true,
    description:
      'Multi-surface terrain (plane, sphere, cylinder), streaming worker, screen-space BSP error selector, and Jolt physics integration.',
  },
  {
    id: 'terrain-chunk-optimizer-lab',
    number: '02a',
    title: 'Terrain Chunk Optimizer',
    route: '/terrain-chunk-optimizer-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-13',
    entryPoints: ['terrain', 'meshoptimizer'],
    package: 'triangular-engine/terrain + meshoptimizer',
    description:
      'C0 fixture for independently simplified neighbouring terrain chunks, border locking, and ridge/river feature preservation.',
  },
  {
    id: 'terrain-chunk-streaming-lab',
    number: '02aa',
    title: 'Terrain Chunk Streaming',
    route: '/terrain-chunk-streaming-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-15',
    entryPoints: ['terrain', 'meshoptimizer'],
    package: 'triangular-engine/terrain + meshoptimizer',
    description:
      'C1 large-area terrain coverage with camera-driven quadtree refinement, asynchronous chunk replacement, parent fallback and live residency diagnostics.',
  },
  {
    id: 'planet-terrain-sphere-lab',
    number: '02ab',
    title: 'Planet Terrain Sphere',
    route: '/planet-terrain-sphere-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-16',
    entryPoints: ['terrain'],
    package: 'triangular-engine/terrain',
    description:
      'Whole-sphere terrain streaming with global continents, mountain belts, volcanic features, river valleys, and adaptive six-face LOD.',
  },
  {
    id: 'cdlod-planet-lab',
    number: '02b',
    title: 'CDLOD Planet Lab',
    route: '/cdlod-planet-lab',
    categoryId: 'terrain',
    tier: 'gem',
    createdAt: '2026-08-18',
    entryPoints: ['terrain', 'celestial'],
    package: 'triangular-engine/terrain',
    description:
      'Continuous Distance-Dependent Level of Detail planetary terrain with GPU vertex geomorphing, roughness decimation, and motion prediction.',
  },
  {
    id: 'cell-planet-25d-map',
    number: '02c',
    title: 'Cell Planet 2.5D Map',
    route: '/cell-planet-25d-map',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-13',
    entryPoints: ['worldgen', 'terrain'],
    package: 'triangular-engine/worldgen + terrain',
    description:
      'Civilization-style oblique map preview using the shared cell planet sampler, baked ridge and river relief, and GPU-morphed clipmap terrain.',
  },
  {
    id: 'cell-planet-globe',
    number: '02d',
    title: 'Cell Planet Globe',
    route: '/cell-planet-globe',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-14',
    entryPoints: ['worldgen'],
    package: 'triangular-engine/worldgen + worldgen/render',
    description:
      'Fixed-resolution prototype globe that radially displaces the shared cell planet surface sampler (runbook 032): orbit/zoom, shared colour modes, height exaggeration and seabed relief. Defers chunked LOD/streaming to runbook 031.',
  },
  {
    id: 'cell-planet-morph-spike',
    number: '02e',
    title: 'Cell Planet 2.5D ↔ 3D Morph Spike',
    route: '/cell-planet-morph-spike',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-16',
    entryPoints: ['worldgen'],
    package: 'triangular-engine/worldgen + worldgen/render',
    description:
      'Seamless animated transition between a 3D spherical planet and a 2.5D flat map (Equal Earth/Equirectangular) with live game units that adapt positions and surface orientation in real time.',
  },
  {
    id: 'cell-planet-morph-streaming',
    number: '02f',
    title: 'Cell Planet Morph Streaming',
    route: '/cell-planet-morph-streaming',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-09-20',
    entryPoints: ['terrain', 'worldgen'],
    package: 'triangular-engine/terrain + worldgen/render',
    description:
      'Gap-free quadtree LOD chunk streaming with 2.5D flat map ↔ 3D sphere morphing. Features background Web Worker meshing, Meshoptimizer LockBorder simplification, dual edge conforming, and recognizable caldera volcano, crater, and mountains.',
  },
  {
    id: 'cell-planet-tsl',
    number: '02g',
    title: 'Cell Planet TSL Material',
    route: '/cell-planet-tsl',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-10-16',
    entryPoints: ['planet-material', 'terrain', 'worldgen'],
    package: 'triangular-engine/planet-material + worldgen/render',
    description:
      'The morph-streaming planet drawn by an extensible TSL PlanetSurfaceMaterial on WebGPURenderer (WebGPU or its WebGL2 fallback): sphere to flat-map morph, Equal Earth and equirectangular projection, seam cull, vertex-colour base layer.',
  },
  {
    id: 'planet-material-extensions',
    number: '02h',
    title: 'Planet Material Extensions',
    route: '/planet-material-extensions',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-10-16',
    entryPoints: ['planet-material'],
    package: 'triangular-engine/planet-material',
    description:
      'The PlanetSurfaceMaterial extension slots on a plain sphere: a road surface layer, a moon-eclipse sun occluder, a city-lights emissive and the replaceable day/night lighting stage, each a toggle with live uniform sliders.',
  },
  {
    id: 'slope-suitability-lab',
    number: '02i',
    title: 'Terrain Slope Suitability',
    route: '/slope-suitability-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-11-02',
    entryPoints: ['planet-material'],
    package: 'triangular-engine/planet-material',
    description:
      'A live green-to-red slope overlay on rolling planet terrain; change the maximum grade to compare vehicle suitability without recompiling the shader.',
  },
  {
    id: 'plane-atmosphere',
    number: '02l',
    title: 'Infinite coast atmosphere',
    route: '/plane-atmosphere',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-12-16',
    entryPoints: ['atmosphere'],
    package: 'triangular-engine/atmosphere',
    description: 'Follow the sunrise over an infinite plane. Fly east or look down to see the moving day and night boundary.',
  },
  {
    id: 'atmosphere-lab',
    number: '02h',
    title: 'Atmosphere Lab (plain sphere)',
    route: '/atmosphere-lab',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-10-16',
    entryPoints: ['atmosphere'],
    package: 'triangular-engine/atmosphere',
    description:
      'Plan 049 Phase 2a: LUT-driven sky, sunset, limb glow, planet shadow and aerial perspective on an analytic ground sphere, from the ground to space, at planet radii from 64 km to Earth. WebGPU or its WebGL2 fallback.',
  },
  {
    id: 'cloud-volumes-lab',
    number: '02j',
    title: 'Cloud Volumes Lab (plain sphere)',
    route: '/cloud-volumes-lab',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-10-17',
    entryPoints: ['cloud-volumes'],
    package: 'triangular-engine/cloud-volumes',
    description:
      'Plan 051 Phases 0-1: a flyable 128^3 noise cloud volume with a baked sun optical-depth texture, on a plain sphere planet, with camera presets and a GPU-millisecond readout (WebGPU or ?forceWebGL).',
  },
  {
    id: 'atmosphere-planet',
    number: '02i',
    title: 'Atmosphere on the Planet Material',
    route: '/atmosphere-planet',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-10-16',
    entryPoints: ['atmosphere', 'planet-material'],
    package: 'triangular-engine/atmosphere',
    description:
      'Plan 049 Phase 2b: PlanetSurfaceMaterial lit and hazed by the atmosphere (lighting stage and aerial-perspective stage), with the sky and limb glow behind the globe, from space to the ground. Toggle each part; planet sizes 64 km to Earth.',
  },
  {
    id: 'atmosphere-multi-lab',
    number: '02k',
    title: 'Two Atmospheres (Planet and Moon)',
    route: '/atmosphere-multi-lab',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-11-01',
    entryPoints: ['atmosphere', 'planet-material'],
    package: 'triangular-engine/atmosphere',
    description:
      'Plan 078 spike: a planet and a smaller moon, each with its own atmosphere, in one scene. Camera presets from space, inside each air, and close to one body; the test suite records frame time and a picture per case.',
  },
  {
    id: 'takram-clouds',
    number: '03',
    title: 'Takram Clouds',
    route: '/takram-clouds',
    categoryId: 'atmosphere',
    tier: 'gem',
    createdAt: '2026-07-14',
    entryPoints: [],
    deprecated: true,
    package: 'deprecated (was triangular-engine/takram)',
    description:
      'Declarative volumetric clouds and physical atmospheric haze with smooth daylight cycle transitions.',
  },
  {
    id: 'meadow-lab',
    number: '04',
    title: 'Meadow Lab',
    route: '/meadow-lab',
    categoryId: 'vegetation',
    tier: 'gem',
    createdAt: '2026-08-17',
    entryPoints: ['procedural', 'scatter'],
    package: 'triangular-engine/procedural',
    description:
      'Ground-cover grass clumps registered as scatter species on fine identity cells, swaying under traveling wind gust bands.',
  },
  {
    id: 'flora-scatter-lab',
    number: '05',
    title: 'Flora Scatter Lab',
    route: '/flora-scatter-lab',
    categoryId: 'vegetation',
    tier: 'gem',
    createdAt: '2026-08-14',
    entryPoints: ['procedural', 'scatter', 'jolt'],
    package: 'triangular-engine/procedural',
    requiresJolt: true,
    description:
      'Flora variants registered as scatter species — instancing, wind-weight sway, trunk colliders, and socket queries.',
  },
  {
    id: 'animals-worlds-lab',
    number: '06',
    title: 'Bird Worlds Lab',
    route: '/animals-worlds-lab',
    categoryId: 'fauna',
    tier: 'gem',
    createdAt: '2026-08-16',
    entryPoints: ['animals'],
    package: 'triangular-engine/animals',
    description:
      'Production air-flock boids policy reconstructed directly from Universal Time on an infinite plane, planet sphere, and cylinder.',
  },
  {
    id: 'animals-herd-worlds-lab',
    number: '07',
    title: 'Herd Worlds Lab',
    route: '/animals-herd-worlds-lab',
    categoryId: 'fauna',
    tier: 'gem',
    createdAt: '2026-08-16',
    entryPoints: ['animals'],
    package: 'triangular-engine/animals',
    description:
      'Production land-herd policy reconstructed directly from Universal Time across plane, planet sphere, and inside cylinder.',
  },
  {
    id: 'animals-fish-worlds-lab',
    number: '08',
    title: 'Fish Worlds Lab',
    route: '/animals-fish-worlds-lab',
    categoryId: 'fauna',
    tier: 'gem',
    createdAt: '2026-08-16',
    entryPoints: ['animals', 'water'],
    package: 'triangular-engine/animals',
    description:
      'Production aquatic-school policy constrained to water volume across plane, sphere, and cylinder world geometries.',
  },
  {
    id: 'impostor-baker',
    number: '09',
    title: 'Octahedral Impostor Baker',
    route: '/impostor-baker',
    categoryId: 'vegetation',
    tier: 'gem',
    createdAt: '2026-07-31',
    entryPoints: ['impostor', 'procedural'],
    package: 'triangular-engine/impostor',
    description:
      'Bakes procedural tree skeletons into hemispherical octahedral atlases and renders lit camera-facing impostors across thousands-strong fields.',
  },
  {
    id: 'vehicle-trail-lab',
    number: '10',
    title: 'Vehicle Trail Lab',
    route: '/vehicle-trail-lab',
    categoryId: 'physics',
    tier: 'gem',
    createdAt: '2026-07-28',
    entryPoints: ['trail', 'jolt', 'terrain'],
    package: 'triangular-engine/trail',
    requiresJolt: true,
    description:
      'Driven box vehicle leaves live fading ribbon trails with radial gravity following ground curvature on plane, sphere, and cylinder.',
  },

  // --- Feature Labs ---
  {
    id: 'engine-demo',
    number: '11',
    title: 'Engine Demo',
    route: '/engine-demo',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-07-13',
    entryPoints: ['core', 'postprocessing'],
    package: 'triangular-engine',
    description:
      'Core scene architecture, lighting, geometry, environment, and postprocessing pipeline demonstration.',
  },
  {
    id: 'camera-and-floating-origin',
    number: '12',
    title: 'Camera & Floating Origin',
    route: '/camera-and-floating-origin',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-07-17',
    entryPoints: ['core'],
    package: 'triangular-engine',
    description:
      'Authoritative camera follow, coordinate rebasing, and floating origin large-distance precision.',
  },
  {
    id: 'multi-viewport-lab',
    number: '12b',
    title: 'Multi-Viewport Lab',
    route: '/multi-viewport-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-09-05',
    entryPoints: ['core', 'camera'],
    package: 'triangular-engine',
    description:
      'Split a single scene into multiple camera viewports: side-by-side, quadrants, or custom layouts. Same scene, multiple angles.',
  },
  {
    id: 'river-lab',
    number: '13',
    title: 'Procedural River Lab',
    route: '/river-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-08-01',
    entryPoints: ['terrain', 'water'],
    package: 'triangular-engine/terrain',
    description:
      'One continuous river spline drives terrain carving, riverbed width, elevation profiles, and downstream water flow.',
  },
  {
    id: 'terrain-composer-lab',
    number: '14',
    title: 'Terrain Composer Lab',
    route: '/terrain-composer-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-08-02',
    entryPoints: ['terrain'],
    package: 'triangular-engine/terrain',
    description:
      'Combine island boundaries, mountain ridges, rivers, and seeded noise into live procedural terrain heightmaps.',
  },
  {
    id: 'geological-features-lab',
    number: '15',
    title: 'Geological Features Lab',
    route: '/geological-features-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-08-06',
    entryPoints: ['terrain'],
    package: 'triangular-engine/terrain',
    description:
      'Interactive volcano and canyon feature modeling plus reusable terrain-feature catalogue.',
  },
  {
    id: 'navigation-lab',
    number: '16',
    title: 'Navigation Lab',
    route: '/navigation-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-10',
    entryPoints: ['navigation', 'terrain'],
    package: 'triangular-engine/navigation',
    description:
      'Flat and 3D heightfield path finding with seeded terrain elevation and live dynamic obstacles.',
  },
  {
    id: 'character-lab',
    number: '20d',
    title: 'Character Lab',
    route: '/character-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-30',
    entryPoints: ['core'],
    package: 'triangular-engine',
    description:
      'Scratch sandbox for iterating on character attempts (people and robots) — procedural mesh, svg, and other techniques side by side.',
  },
  {
    id: 'scene-inspection-lab',
    number: '16b',
    title: 'Scene Inspection Lab',
    route: '/scene-inspection-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-22',
    entryPoints: ['core'],
    package: 'triangular-engine',
    description:
      'Visualizes bounded scene snapshots, camera facts, deterministic warnings, filters, and truncation for agent-facing inspection.',
  },
  {
    id: 'animals-lab',
    number: '17',
    title: 'Animals Lab',
    route: '/animals-lab',
    categoryId: 'fauna',
    tier: 'lab',
    createdAt: '2026-08-09',
    entryPoints: ['animals'],
    package: 'triangular-engine/animals',
    description:
      'Deterministic flock slice — Boids-style steering and velocity clamping on a seeded population.',
  },
  {
    id: 'animals-terrain-world-lab',
    number: '18',
    title: 'Animals Terrain World Lab',
    route: '/animals-terrain-world-lab',
    categoryId: 'fauna',
    tier: 'lab',
    createdAt: '2026-08-17',
    entryPoints: ['animals', 'terrain'],
    package: 'triangular-engine/animals',
    description:
      'Animals flocking and navigation integrated onto live procedural heightfield terrain and obstacles.',
  },
  {
    id: 'flora-lab',
    number: '19',
    title: 'Flora Lab',
    route: '/flora-lab',
    categoryId: 'vegetation',
    tier: 'lab',
    createdAt: '2026-08-13',
    entryPoints: ['procedural'],
    package: 'triangular-engine/procedural',
    description:
      'Seeded tree skeleton + low-poly mesh generator, colored by the baked windWeight vertex attribute.',
  },
  {
    id: 'flora-affordance-lab',
    number: '20',
    title: 'Flora Affordance Lab',
    route: '/flora-affordance-lab',
    categoryId: 'vegetation',
    tier: 'lab',
    createdAt: '2026-08-14',
    entryPoints: ['procedural', 'animals'],
    package: 'triangular-engine/procedural',
    description:
      'Birds landing on queried tree branch perch sockets via stepArrival; interactive fruit slot detachment.',
  },
  {
    id: 'parts-lab',
    number: '20b',
    title: 'Procedural Parts Lab',
    route: '/parts-lab',
    categoryId: 'physics',
    tier: 'lab',
    createdAt: '2026-08-17',
    entryPoints: ['procedural', 'jolt'],
    package: 'triangular-engine/procedural',
    requiresJolt: true,
    description:
      'Deterministic vehicle parts (wings, landing legs, rocket engines), load-bearing sockets, kinematic articulation, and mass properties.',
  },
  {
    id: 'structures-lab',
    number: '20c',
    title: 'Procedural Structures Lab',
    route: '/structures-lab',
    categoryId: 'physics',
    tier: 'lab',
    createdAt: '2026-08-22',
    entryPoints: ['procedural', 'jolt'],
    package: 'triangular-engine/procedural',
    requiresJolt: true,
    description:
      'Deterministic spaceport structures (runways, launchpads, Mechazilla chopstick catch towers), 2D grading footprints, sockets, and Jolt compound physics.',
  },
  {
    id: 'cities-lab',
    number: '26',
    title: 'Procedural Cities & Roads Lab',
    route: '/cities-lab',
    categoryId: 'terrain',
    tier: 'lab',
    createdAt: '2026-08-30',
    entryPoints: ['procedural', 'terrain', 'city', 'roads'],
    package: 'triangular-engine/procedural',
    description:
      'Procedural city and multi-modal transit graphs (runbook 026): dynamic 3D terrain adaptation (cut-and-fill, valley bridges, mountain tunnels), and procedural road mesh/collider synthesis.',
  },
  {
    id: 'scatter-lab',
    number: '21',

    title: 'Scatter Lab',
    route: '/scatter-lab',
    categoryId: 'vegetation',
    tier: 'lab',
    createdAt: '2026-07-24',
    entryPoints: ['scatter', 'terrain'],
    package: 'triangular-engine/scatter',
    description:
      'Deterministic placement, spatial hashing, instancing, and LOD rendering across plane, sphere, and cylinder.',
  },
  {
    id: 'scatter-physics-lab',
    number: '22',
    title: 'Scatter Physics Lab',
    route: '/scatter-physics-lab',
    categoryId: 'vegetation',
    tier: 'lab',
    createdAt: '2026-07-25',
    entryPoints: ['scatter', 'jolt'],
    package: 'triangular-engine/scatter',
    requiresJolt: true,
    description:
      'Jolt collider ring around camera, tree felling from collision impact momentum, and driveable rover.',
  },
  {
    id: 'trail-lab',
    number: '23',
    title: 'Trail Lab',
    route: '/trail-lab',
    categoryId: 'physics',
    tier: 'lab',
    createdAt: '2026-07-28',
    entryPoints: ['trail'],
    package: 'triangular-engine/trail',
    description:
      'Ribbon-trail dynamic geometry and point-stamp decals for ground scorch and vehicle tracks.',
  },
  {
    id: 'water-buoyancy-poc',
    number: '24',
    title: 'Water Buoyancy Lab',
    route: '/water-buoyancy-poc',
    categoryId: 'water',
    tier: 'lab',
    createdAt: '2026-07-26',
    entryPoints: ['water', 'jolt'],
    package: 'triangular-engine/water',
    requiresJolt: true,
    description:
      'Water surface sampling and Jolt rigid-body buoyancy simulation with wave response.',
  },
  {
    id: 'spline-lab',
    number: '25',
    title: 'Spline Lab',
    route: '/spline-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-02',
    entryPoints: ['spline'],
    package: 'triangular-engine/spline',
    description:
      'Interactive Bezier spline editor: point dragging, handle modes (auto/mirrored/broken/linear), open/closed loops.',
  },
  {
    id: 'takram-mini-planet',
    number: '26',
    title: 'Takram Mini Planet',
    route: '/takram-mini-planet',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-07-16',
    entryPoints: [],
    deprecated: true,
    package: 'deprecated (was triangular-engine/takram)',
    description:
      'Small-planet scale and volumetric-to-texture cloud handoff for celestial rendering.',
  },
  {
    id: 'takram-cylinder-clouds',
    number: '27',
    title: 'O\'Neill Cylinder Clouds',
    route: '/takram-cylinder-clouds',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-07-21',
    entryPoints: [],
    deprecated: true,
    package: 'deprecated (was triangular-engine/takram)',
    description:
      'Cylindrical volumetric clouds and internal atmospheric haze inside an O\'Neill habitat.',
  },

  // --- Spikes & Archived ---
  {
    id: 'takram-clouds-spike',
    number: '28',
    title: 'Takram Clouds Spike',
    route: '/takram-clouds-spike',
    categoryId: 'atmosphere',
    tier: 'archived',
    createdAt: '2026-07-13',
    entryPoints: [],
    deprecated: true,
    package: 'deprecated (was triangular-engine/takram)',
    description:
      'Frozen plain Three.js reference spike for early Takram atmosphere port.',
  },
  {
    id: 'water-surface-spike',
    number: '29',
    title: 'Water Surface Spike',
    route: '/water-surface-spike',
    categoryId: 'water',
    tier: 'archived',
    createdAt: '2026-07-22',
    entryPoints: ['water'],
    package: 'triangular-engine/water',
    description:
      'Phase 0: shared Gerstner wave model with CPU/GPU parity.',
  },
  {
    id: 'water-lod-poc',
    number: '30',
    title: 'Water LOD POC',
    route: '/water-lod-poc',
    categoryId: 'water',
    tier: 'archived',
    createdAt: '2026-07-22',
    entryPoints: ['water'],
    package: 'triangular-engine/water',
    description:
      'Phase 1a: large-scale CDLOD-style morphing clipmap without seams.',
  },
  {
    id: 'water-material-poc',
    number: '31',
    title: 'Water Material POC',
    route: '/water-material-poc',
    categoryId: 'water',
    tier: 'archived',
    createdAt: '2026-07-22',
    entryPoints: ['water'],
    package: 'triangular-engine/water',
    description:
      'Phase 1b: detail-normal chop, fresnel, and depth-texture shore fade against sloped shores.',
  },
  {
    id: 'water-sphere-poc',
    number: '32',
    title: 'Water Sphere POC',
    route: '/water-sphere-poc',
    categoryId: 'water',
    tier: 'archived',
    createdAt: '2026-07-23',
    entryPoints: ['water'],
    package: 'triangular-engine/water',
    description:
      'Phase 1c: CDLOD grid and material curved onto a sphere via a recentring local tangent frame.',
  },
  {
    id: 'water-cylinder-poc',
    number: '33',
    title: 'Water Cylinder POC',
    route: '/water-cylinder-poc',
    categoryId: 'water',
    tier: 'archived',
    createdAt: '2026-07-23',
    entryPoints: ['water'],
    package: 'triangular-engine/water',
    description:
      'Phase 1d: CDLOD grid curved onto the inside of an O\'Neill-cylinder wall.',
  },
  {
    id: 'life-lab',
    number: '34',
    title: 'A Little Life (Flock Spike)',
    route: '/life-lab',
    categoryId: 'fauna',
    tier: 'archived',
    createdAt: '2026-08-05',
    entryPoints: ['life'],
    package: 'triangular-engine/life',
    description:
      'Phase 0: flock of birds avoiding a moving player influence and tree canopies.',
  },
  {
    id: 'destruction-poc',
    number: '35',
    title: 'Destruction POC',
    route: '/destruction-poc',
    categoryId: 'physics',
    tier: 'archived',
    createdAt: '2026-08-09',
    entryPoints: ['jolt'],
    package: 'triangular-engine/jolt',
    requiresJolt: true,
    description:
      'Impact-driven permanent squash and deterministic rigid-body fracture debris.',
  },
  {
    id: 'soft-body-lab',
    number: '36',
    title: 'Soft Body Lab',
    route: '/soft-body-lab',
    categoryId: 'physics',
    tier: 'lab',
    createdAt: '2026-10-31',
    entryPoints: ['jolt', 'testing'],
    package: 'triangular-engine/jolt + testing',
    requiresJolt: true,
    description:
      'The two official Jolt.js soft-body pages rebuilt with <joltSoftBody>: pinned cloth with heavy spheres, and pressure-inflated spheres, with shape and penetration measurements.',
  },
  {
    id: 'cell-planet-lab',
    number: '39',
    title: 'Cell Planet Lab',
    route: '/cell-planet-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-26',
    entryPoints: ['worldgen'],
    package: 'triangular-engine/worldgen',
    description:
      'V4 structure-first planet generation (runbook 022): Fibonacci sphere sites, Lloyd relaxation, and their spherical Voronoi dual — 3D orbit view plus a 2D equirectangular unwrap.',
  },
  {
    id: 'planet-archetypes-lab',
    number: '39b',
    title: 'Planetary Archetypes & Crater Lab',
    route: '/planet-archetypes-lab',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-10-13',
    entryPoints: ['worldgen'],
    package: 'triangular-engine/worldgen',
    description:
      'Planetary surface regimes (Moon, Mars, Venus, Earth, Protoplanet): multi-scale impact crater fields, giant multi-cell impact basins (Maria) with basalt infill, crustal depressions, and planetary biomes.',
  },
  {
    id: 'cell-planet-map',
    number: '42',
    title: 'Cell Planet Map',
    route: '/cell-planet-map',
    categoryId: 'core',
    tier: 'lab',
    createdAt: '2026-08-30',
    entryPoints: ['worldgen'],
    package: 'triangular-engine/worldgen',
    description:
      'Standalone, pan/zoomable fantasy-style 2D map of the same V4 planet graph — smooth coastline/river curves at full cell-edge resolution plus scattered biome/feature icons, decoupled from the 3D sphere mesh entirely.',
  },
  {
    id: 'cloud-puffs-lab',
    number: '40',
    title: 'Mesh Puff Clouds',
    route: '/cloud-puffs-lab',
    categoryId: 'atmosphere',
    tier: 'lab',
    createdAt: '2026-08-29',
    entryPoints: ['clouds'],
    package: 'triangular-engine/clouds',
    description:
      'Instanced, flat-shaded low-poly cloud puffs (runbook 023): crisp sun-lit silhouettes plus dynamic point lights for a rocket engine or storm lightning glowing a cloud from inside.',
  },
  {
    id: 'planet-physics-lab',
    number: '41',
    title: 'Planet Physics Lab',
    route: '/planet-physics-lab',
    categoryId: 'physics',
    tier: 'lab',
    createdAt: '2026-08-30',
    entryPoints: ['worldgen', 'jolt'],
    package: 'triangular-engine/jolt',
    description:
      'Real-scale Jolt physics on a Voronoi-cell planet (runbook 022 M4d, split out of Cell Planet Lab): a collider patch and dropped ball positioned in true meters via RVec3 double precision, across the same world-size tiers as Cell Planet Lab.',
  },
];

export interface TagWithCount {
  readonly tag: string;
  readonly count: number;
}

export interface CategoryGroup {
  readonly category: DemoCategory;
  readonly demos: readonly DemoItem[];
}

@Component({
  selector: 'app-demo-index',
  imports: [RouterLink, CatalogThumbnailComponent],
  templateUrl: './demo-index.component.html',
  styleUrl: './demo-index.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex-page' },
})
export class DemoIndexComponent {
  readonly categories = CATEGORIES;
  readonly demos = DEMOS;

  /** Active theme, driven by the app-wide ThemeService. */
  protected readonly themeService = inject(ThemeService);

  readonly searchQuery = signal('');
  readonly selectedTier = signal<'all' | DemoTier>('all');
  readonly selectedCategory = signal<string>('all');
  readonly selectedTag = signal<string>('all');
  readonly selectedSort = signal<DemoSort>(DEFAULT_SORT);

  /** Switch the demo app between light and dark themes. */
  toggleTheme(): void {
    this.themeService.toggle();
  }

  /** All unique entry point tags with demo counts. */
  readonly allTags = computed<readonly TagWithCount[]>(() => {
    const counts = new Map<string, number>();
    for (const demo of this.demos) {
      for (const ep of demo.entryPoints) {
        counts.set(ep, (counts.get(ep) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }));
  });

  /** Summary stats counts */
  readonly totalDemosCount = DEMOS.length;
  readonly gemsCount = DEMOS.filter((d) => d.tier === 'gem').length;
  readonly labsCount = DEMOS.filter((d) => d.tier === 'lab').length;
  readonly archivedCount = DEMOS.filter((d) => d.tier === 'archived').length;

  /** Demos matching active search, tier, category, and tag filters. */
  readonly filteredDemos = computed<readonly DemoItem[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const tier = this.selectedTier();
    const cat = this.selectedCategory();
    const tag = this.selectedTag();

    return this.demos.filter((demo) => {
      // Tier filter
      if (tier !== 'all' && demo.tier !== tier) {
        return false;
      }
      // Category filter
      if (cat !== 'all' && demo.categoryId !== cat) {
        return false;
      }
      // Tag / entry point filter
      if (tag !== 'all' && !demo.entryPoints.includes(tag)) {
        return false;
      }
      // Search query
      if (q) {
        const matchesTitle = demo.title.toLowerCase().includes(q);
        const matchesDesc = demo.description.toLowerCase().includes(q);
        const matchesPkg = demo.package.toLowerCase().includes(q);
        const matchesNum = demo.number.includes(q);
        const matchesRoute = demo.route.toLowerCase().includes(q);
        const matchesTag = demo.entryPoints.some((ep) => ep.toLowerCase().includes(q));
        const category = this.categories.find((c) => c.id === demo.categoryId);
        const matchesCat = category?.label.toLowerCase().includes(q);

        if (
          !matchesTitle &&
          !matchesDesc &&
          !matchesPkg &&
          !matchesNum &&
          !matchesRoute &&
          !matchesTag &&
          !matchesCat
        ) {
          return false;
        }
      }
      return true;
    });
  });

  /** Demos matching active search, tier, category, and tag filters, ordered by selectedSort. */
  readonly sortedFilteredDemos = computed<readonly DemoItem[]>(() => {
    const demos = [...this.filteredDemos()];
    const sourceOrder = new Map(demos.map((demo, index) => [demo.id, index] as const));
    const sort = this.selectedSort();

    switch (sort) {
      case 'newest':
        return demos.sort(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) ||
            sourceOrder.get(a.id)! - sourceOrder.get(b.id)!,
        );
      case 'oldest':
        return demos.sort(
          (a, b) =>
            a.createdAt.localeCompare(b.createdAt) ||
            sourceOrder.get(a.id)! - sourceOrder.get(b.id)!,
        );
      case 'title':
        return demos.sort((a, b) => a.title.localeCompare(b.title));
      case 'default':
      default:
        return demos;
    }
  });

  readonly sortTitle = computed<string>(() => {
    switch (this.selectedSort()) {
      case 'newest':
        return 'Sorted: Newest First';
      case 'oldest':
        return 'Sorted: Oldest First';
      case 'title':
        return 'Sorted: Title (A–Z)';
      default:
        return 'All Demos';
    }
  });

  readonly sortDescription = computed<string>(() => {
    switch (this.selectedSort()) {
      case 'newest':
        return 'creation date (most recent first)';
      case 'oldest':
        return 'creation date (oldest first)';
      case 'title':
        return 'alphabetical title order';
      default:
        return 'default catalog ordering';
    }
  });

  /** Shining Gems spotlight items (when no restrictive filter/search is active, or matching current search). */
  readonly featuredGems = computed<readonly DemoItem[]>(() => {
    return this.filteredDemos().filter((demo) => demo.tier === 'gem');
  });

  /** Group filtered demos by category. */
  readonly categoryGroups = computed<readonly CategoryGroup[]>(() => {
    const filtered = this.filteredDemos();
    const groups: CategoryGroup[] = [];

    for (const category of this.categories) {
      const matchingDemos = filtered.filter((d) => d.categoryId === category.id);
      if (matchingDemos.length > 0) {
        groups.push({
          category,
          demos: matchingDemos,
        });
      }
    }
    return groups;
  });

  /** Whether any non-default filter or sort is currently active. */
  readonly hasActiveFilters = computed<boolean>(() => {
    return (
      this.searchQuery().trim().length > 0 ||
      this.selectedTier() !== 'all' ||
      this.selectedCategory() !== 'all' ||
      this.selectedTag() !== 'all' ||
      this.selectedSort() !== DEFAULT_SORT
    );
  });

  @HostListener('window:keydown', ['$event'])
  handleKeyboardShortcut(event: KeyboardEvent): void {
    if (event.key === '/' && !this.isInputElement(event.target)) {
      event.preventDefault();
      document.getElementById('demo-search-input')?.focus();
    } else if (event.key === 'Escape' && this.hasActiveFilters()) {
      this.clearAllFilters();
    }
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
  }

  selectTier(tier: 'all' | DemoTier): void {
    this.selectedTier.set(tier);
  }

  selectCategory(categoryId: string): void {
    this.selectedCategory.set(categoryId);
  }

  selectTag(tag: string): void {
    this.selectedTag.update((current) => (current === tag ? 'all' : tag));
  }

  selectSort(sort: DemoSort): void {
    this.selectedSort.set(sort);
  }

  getCategoryLabel(categoryId: string): string {
    return this.categories.find((c) => c.id === categoryId)?.label ?? categoryId;
  }

  clearAllFilters(): void {
    this.searchQuery.set('');
    this.selectedTier.set('all');
    this.selectedCategory.set('all');
    this.selectedTag.set('all');
    this.selectedSort.set(DEFAULT_SORT);
  }

  private isInputElement(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    );
  }
}
