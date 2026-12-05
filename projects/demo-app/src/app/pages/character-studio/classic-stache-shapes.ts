/**
 * Thin re-export of the promoted Hooman (V2 capsule human) classic-mustache shapes.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer importing from the engine in new code.
 */
export {
  type StacheHandle,
  type ShapeOffset,
  type StacheShape,
  CLASSIC_STACHE_YAW,
  DEFAULT_STACHE_SHAPE,
  stacheTip,
  boundStacheOffset,
  classicStacheTemple,
  classicStacheSweep,
  classicStacheFringe,
  buildClassicMustache,
} from 'triangular-engine/procedural';
