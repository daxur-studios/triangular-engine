/**
 * Thin re-export of the promoted Hooman (V2 capsule human) suit preset ids.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer importing from the engine in new code.
 */
export {
  CAPSULE_SPACESUIT_PRESETS,
  type CapsuleSpacesuitPreset,
} from 'triangular-engine/procedural';
