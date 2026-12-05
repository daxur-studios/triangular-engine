/**
 * Thin re-export of the promoted Hooman (V2 capsule human) clay-lock primitives.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer importing from the engine in new code.
 */
export {
  type ClayPoint,
  type ClayLock,
  buildClayLock,
} from 'triangular-engine/procedural';
