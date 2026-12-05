/**
 * Thin re-export of the promoted Hooman (V2 capsule human) short-beard geometry.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer importing from the engine in new code.
 */
export {
  SHORT_BEARD_REFERENCE_YAW,
  SHORT_BEARD_MOUTH_Y,
  buildShortBeard,
} from 'triangular-engine/procedural';
