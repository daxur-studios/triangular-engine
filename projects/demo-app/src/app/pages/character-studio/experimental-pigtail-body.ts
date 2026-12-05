/**
 * Thin re-export of the promoted Hooman (V2 capsule human) body rig.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer the engine names (`buildHoomanBody`) in new code.
 */
export {
  buildHoomanBody as buildExperimentalPigtailBody,
} from 'triangular-engine/procedural';
