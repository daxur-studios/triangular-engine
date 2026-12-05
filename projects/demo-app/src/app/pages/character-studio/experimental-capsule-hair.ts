/**
 * Thin re-export of the promoted Hooman (V2 capsule human) hair system.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer the engine names (`buildHoomanHair`) in new code.
 */
export {
  type CapsuleHairStyle,
  DEFAULT_WORKSHOP_HAIR_COLORS,
  buildHoomanHair as buildExperimentalCapsuleHair,
} from 'triangular-engine/procedural';
