/**
 * Thin re-export of the promoted Hooman (V2 capsule human) clay-lock head rig.
 *
 * The rig now lives in `triangular-engine/procedural` (`procedural/characters/hooman/`);
 * this alias keeps the Character Studio's historical import paths compiling against the
 * single engine copy. Prefer the engine names (`buildHoomanHead`) in new code.
 *
 * Runtime identity strings (head id / preset values) are unchanged, so saved studio
 * test settings keep matching.
 */
export {
  HOOMAN_HEAD_ID as EXPERIMENTAL_PIGTAIL_HEAD_ID,
  HOOMAN_HEAD_PRESETS as EXPERIMENTAL_PIGTAIL_PRESETS,
  buildHoomanScalpGeometry as buildExperimentalScalpGeometry,
  buildHoomanHairPreview as buildExperimentalHairPreview,
  buildHoomanHead as buildExperimentalPigtailHead,
} from 'triangular-engine/procedural';
