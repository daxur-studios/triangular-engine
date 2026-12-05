/**
 * Thin re-export of the promoted Hooman (V2 capsule human) eye surface material.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer the engine name (`createHoomanEyeMaterial`) in new code.
 */
export {
  createHoomanEyeMaterial as createPigtailEyeMaterial,
} from 'triangular-engine/procedural';
