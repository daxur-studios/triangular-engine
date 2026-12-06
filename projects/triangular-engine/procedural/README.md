# triangular-engine/procedural
type: Architecture Note
title: procedural
description: TODO: describe purpose + why, not what
timestamp: 2026-09-06T23:49:03.783Z
generated: true
tags: [token-map, stub]
---

# projects/triangular-engine/procedural

<!-- doc-section section-id="sec_1051eb08db18" path="projects/triangular-engine/procedural" baseline-tokens="171834" -->
Deterministic procedural generation sublibrary for synthetic 3D assets, macro-scale architecture, and ecological environments. Designed around seedable deterministic random streams and hierarchical assembly grammars, separating geometry synthesis from Three.js render loops so asset creation can run in workers or background tasks without thread stalls.

### Subsystems & Domains

- **Core & Generators (`procedural/core`)**: Seeded PRNGs, noise functions, spline utilities, and geometric layout algorithms.
- **Vegetation & Ecology (`procedural/flora`, `ground-cover`)**: Algorithmic trees, shrubs, foliage density profiles, and ground clutter.
- **Civil Infrastructure (`procedural/cities`, `structures`)**: Road network graph extraction, building footprints, zoning, and procedural structural facades.
- **Modular Assembly (`procedural/parts`, `furniture`)**: Part sockets, snap boundaries, and generative prop composition.
- **Creatures & Avatars (`procedural/characters`)**: Procedural mesh generation for humanoid and non-humanoid entities.

### Design Principles

1. **Determinism**: Identical seeds must produce identical geometry and topology across platforms and runs.
2. **BufferGeometry Output**: Output clean, indexed `BufferGeometry` structures ready for instancing or batching to minimize WebGL draw calls.

### Capsule Doodle characters and space cats

`triangular-engine/procedural` assembles the Capsule Doodle characters from the framework-free contracts in `triangular-engine/characters`:

- **Humanoid capsule** (`procedural/characters/capsule`): `CapsuleCharacterActor`, `buildCapsuleBodyMesh`, `buildCapsuleFaceRig`, `RubberHoseLimbMesh`, `buildCapsuleGlovedHand`, `buildCapsuleSpaceBoot`, `buildCapsuleHairKit`, `buildCapsuleSpaceGear`.
- **Flat ID-colour render** (`procedural/characters/capsule`): `actor.setIdColourMode(true)` swaps every mesh of a `CapsuleCharacterActor` to one unlit, untone-mapped colour per part. The parts are head skin, suit, eye whites, pupils, mouth, hair, brows, eyelids, nose and other. See-through meshes, such as the helmet dome, are not drawn. The body keeps the shaded body's suit split and mouth outline. The mode survives `setDna`; `setIdColourMode(false)` restores the shaded materials.
  - Render without antialiasing into a linear render target with a black clear colour, then decode each pixel with `decodeCapsuleIdPixel`.
  - Also exported: `CAPSULE_ID_COLOURS`, `CapsulePartId`, `CapsuleIdPixel`, `tagCapsulePart`, `resolveCapsulePart`, `createCapsuleIdMaterial`, `createCapsuleBodyIdMaterial` and `CapsuleIdColourSwap`.
- **Four-legged space cats**: `CapsuleCatActor`, `buildCapsuleCatBodyMesh` (horizontal capsule with three suit/fur patterns and the projected `:3` / `MEOW` mouth), `buildCapsuleCatFaceRig` (ears, tuft, googly eyes, eyelids, nose, whiskers), `CapsuleCatTailMesh` (zero-allocation tapered S-curve), `buildCapsuleCatPaw` (fur or space-bootie paws), and `buildCapsuleCatSpaceGear` (angled bubble helmet, dorsal pet jetpack with harness, brown/blue mini saddle packs).
  - `CapsuleSpaceCatActor.setFusedBrepBody` accepts optional leg rest positions and four tail curve points in torso-local metres. Supply the positions generated with the shape so the skeleton and skin weights follow changed proportions.
  - Set `CapsuleCatTailOptions.tipRadiusRatio` to adjust the thickness of the rounded tip relative to the base. The default is `0.25`.
  - Set `CapsuleCatActorOptions.closedSmileStyle` to `'paired-curves'` for a shallower closed smile. The default is `'omega'`. Both styles share the open-mouth and frown animations.
<!-- /doc-section -->
