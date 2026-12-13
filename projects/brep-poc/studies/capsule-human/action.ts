import { MathUtils, type BufferGeometry, Vector3, type Group } from 'three';

export type Action = {
  gait: 'walk' | 'run' | 'stand';
  phase: number;
  wave: number;
  look: number;
  hop: number;
  /** External vertical travel is applied to the root. Keep just the airborne pose. */
  airborne?: number;
  /** Local boot displacement in model units and arm angles in radians, +X first. */
  limbs?: readonly { rise: number; z: number; swing: number; elbow: number }[];
};

const { sin, cos, PI } = Math;
const tau = PI * 2;
export const stride = { walk: 158, run: 274, stand: 1 };
export function motion({ gait, phase, look, wave, hop, airborne, limbs }: Action) {
  const run = gait === 'run';
  const moving = gait !== 'stand';
  const angle = tau * phase;
  const hello =
    MathUtils.smoothstep(wave, 0, 0.51) -
    MathUtils.smoothstep(wave, 1.92, 2.46);
  const wiggle = hello * sin((wave - 0.51) * 10.5);
  const spring =
    MathUtils.smoothstep(hop, 0, 0.22) -
    MathUtils.smoothstep(hop, 0.22, 0.35) +
    MathUtils.smoothstep(hop, 0.88, 1) -
    MathUtils.smoothstep(hop, 1, 1.28);
  const u = MathUtils.clamp((hop - 0.35) / 0.53, 0, 1);
  const air = airborne ?? 4 * u * (1 - u);
  const bob = moving ? (run ? 9 : 4) * cos(2 * angle - (run ? 5.4 : 0.5)) : 0;
  const bounce = airborne === undefined ? 94 * air - 22 * spring : 0;
  return {
    look,
    hello,
    wiggle,
    air,
    spring,
    bounce,
    bob,
    lean: (run ? 0.16 : 0) + 0.12 * look + 0.18 * spring,
    sway: moving ? 0.035 * cos(angle) : -0.045 * hello,
    legs(s: number) {
      const target = limbs?.[s > 0 ? 0 : 1];
      if (target) return { ...target, knee: target.rise * 0.55, toe: 0 };
      // While the boot bears weight, subtract exactly the distance travelled.
      const t = MathUtils.euclideanModulo(phase + (s < 0 ? 0.5 : 0), 1);
      const support = run ? 0.36 : 0.58;
      const swing = Math.max(0, (t - support) / (1 - support));
      const recovery = swing - sin(tau * swing) / tau;
      const lift = moving ? sin(PI * swing) ** 2 : 0;
      const reach = moving ? stride[gait] * (support / 2 - t + recovery) : 0;
      return {
        elbow: undefined,
        rise: lift * (run ? 52 : 26) + air * (s > 0 ? 119 : 105),
        z: reach + s * 19 * air,
        knee: (run ? 34 : 18) * lift + 29 * spring + 19 * air,
        toe: lift * (run ? 0.48 : 0.23) * cos(PI * swing) + 0.16 * air,
        swing: moving ? -(run ? 0.96 : 0.53) * sin(tau * (t - support / 2)) : 0,
      };
    },
  };
}

// Warp from the original sweep every frame. Keep the rounded silhouette at
// the elbow and knee, with no break between the two halves of a limb.
export function bend(geometry: BufferGeometry, top: number, bottom: number) {
  const pos = geometry.getAttribute('position');
  const rest = pos.clone();
  const v = new Vector3(),
    end = new Vector3();
  let straight = true;
  return (active: boolean, joint: Group, knee = 0, hip = 0) => {
    if (!active && straight) return;
    straight = !active;
    joint.updateMatrix();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(rest, i);
      if (active) {
        const blend = MathUtils.clamp((top - v.y) / (top - bottom), 0, 1);
        end.copy(v).applyMatrix4(joint.matrix);
        v.lerp(end, blend);
        v.y += hip * (1 - blend);
        v.z += 4 * knee * blend * (1 - blend);
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
}
