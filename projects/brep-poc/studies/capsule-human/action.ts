import { MathUtils, TubeGeometry, type BufferGeometry, Vector3, Quaternion, type Group } from 'three';

export type Action = {
  gait: 'walk' | 'run' | 'stand';
  phase: number;
  wave: number;
  look: number;
  hop: number;
  /** External vertical travel is applied to the root. Keep just the airborne pose. */
  airborne?: number;
  /** Local boot displacement in model units and joint angles in radians, +X first. */
  limbs?: readonly {
    rise: number; z: number; swing: number; elbow: number; flexion?: number;
    /** Pitch relative to the floor, positive for heel lift. */
    toe?: number;
    /** Fade the sole constraint from planted (1) to airborne (0). */
    support?: number;
  }[];
  /** Height under a local (x, z) in the same units as the rig. */
  floor?: (x: number, z: number) => number;
};

const { sin, cos, PI } = Math;
const tau = PI * 2;
export const stride = { walk: 158, run: 274, stand: 1 };
export function motion({ gait, phase, look, wave, hop, airborne, limbs, floor }: Action) {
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
    floor,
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
      if (target) return {
        ...target,
        knee: target.rise * 0.55,
        toe: target.toe ?? 0,
        support: target.support ?? 1,
      };
      // While the boot bears weight, subtract exactly the distance travelled.
      const t = MathUtils.euclideanModulo(phase + (s < 0 ? 0.5 : 0), 1);
      const support = run ? 0.36 : 0.58;
      const swing = Math.max(0, (t - support) / (1 - support));
      const recovery = swing - sin(tau * swing) / tau;
      const lift = moving ? sin(PI * swing) ** 2 : 0;
      const reach = moving ? stride[gait] * (support / 2 - t + recovery) : 0;
      return {
        support: undefined,
        flexion: undefined,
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

// The boot points slightly outwards. Tilt around the centre of its contact
// patch so changing grade doesn't slide the planted foot along the trail.
export function bootContact(shoe: Group) {
  const centre = new Vector3(0, 0, 13).applyQuaternion(shoe.quaternion).add(shoe.position);
  const rim = Array.from({ length: 8 }, (_, i) => {
    const a = i * tau / 8;
    return new Vector3(36 * cos(a), 0, 36 * 1.29 * sin(a)).applyQuaternion(shoe.quaternion);
  });
  const up = new Vector3(0, 1, 0), normal = new Vector3(), point = new Vector3();
  const tilt = new Quaternion(), pivot = new Vector3();
  return (ankle: Group, floor: NonNullable<Action['floor']>, roll?: {
    z: number; rise: number; toe: number; support?: number;
  }) => {
    // In flight the cuff is the pivot. Transfer that pivot to the leading
    // or trailing rim as the boot takes weight, without moving the contact.
    const support = roll?.support ?? 1;
    const pin = roll ? support * (1 - MathUtils.smoothstep(roll.rise, 0, 32)) : 0;
    const free = point.copy(centre).applyQuaternion(ankle.quaternion).add(ankle.position);
    const y = free.y;
    let x = free.x, z = MathUtils.lerp(free.z, centre.z + (roll?.z ?? 0), pin);
    const dx = (floor(x + 34, z) - floor(x - 34, z)) / 68;
    const dz = (floor(x, z + 43) - floor(x, z - 43)) / 86;
    tilt.setFromUnitVectors(up, normal.set(-dx, 1, -dz).normalize());
    // Compose with the authored toe roll. Check the rim too, where a
    // rounded hill can rise above the plane at the centre.
    ankle.quaternion.premultiply(tilt);
    if (roll && pin > 0) {
      const edge = rim[roll.toe > 0 ? 2 : 6];
      pivot.copy(edge).applyQuaternion(tilt)
        .sub(point.copy(edge).applyQuaternion(ankle.quaternion));
      x += pin * pivot.x;
      z += pin * pivot.z;
    }
    const lifted = floor(x, z) + y;
    let height = lifted;
    // Give a rotating toe some clearance as soon as it breaks contact.
    const gap = roll ? Math.max(0, roll.rise) * .35 : 0;
    for (const edge of rim) {
      point.copy(edge).applyQuaternion(ankle.quaternion);
      height = Math.max(height, floor(x + point.x, z + point.z) - point.y + gap);
    }
    ankle.position.set(x, MathUtils.lerp(lifted, height, support), z)
      .sub(point.copy(centre).applyQuaternion(ankle.quaternion));
  };
}

// Solve the two links between the suit and the planted ankle. Keep the
// walker's 45:39 thigh/shin ratio and signed knee angle as the span changes.
function articulatedLeg(geometry: TubeGeometry) {
  const { path, tubularSegments, radialSegments, radius } = geometry.parameters;
  const pos = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
  const hip = path.getPoint(0), boot = path.getPoint(1);
  const a = new Vector3(), b = new Vector3(), knee = new Vector3();
  const upper = new Vector3(), lower = new Vector3(), centre = new Vector3();
  const tangent = new Vector3(), normal = new Vector3(), binormal = new Vector3(), n = new Vector3();
  const ring = Array.from({length: radialSegments + 1}, (_, i) => {
    const angle = tau * i / radialSegments;
    return { x: -cos(angle), y: sin(angle) };
  });
  return (chest: Group, ankle: Group, flexion: number) => {
    a.copy(hip).applyQuaternion(chest.quaternion).add(chest.position);
    b.copy(boot).applyQuaternion(ankle.quaternion).add(ankle.position);
    const k = MathUtils.clamp(flexion, -.1, 1.8);
    const along = 45 + 39 * cos(k), across = 39 * sin(k);
    const scale = 45 / (along * along + across * across);
    knee.lerpVectors(a, b, scale * along);
    knee.z += (a.y - b.y) * scale * across;
    knee.y += (b.z - a.z) * scale * across;
    upper.subVectors(knee, a);
    lower.subVectors(b, knee);
    // Round only the join. Reorient each cross-section so a folded shin
    // keeps the same thickness as a straight one, including under the boot.
    const width = .4;
    for (let i = 0; i <= tubularSegments; i++) {
      const t = 2 * i / tubularSegments - 1;
      const w = MathUtils.clamp((t + width) / (2 * width), 0, 1);
      const arc = width * w * (1 - w);
      centre.copy(knee)
        .addScaledVector(upper, t * (1 - w) - arc)
        .addScaledVector(lower, t * w + arc);
      tangent.lerpVectors(upper, lower, w).normalize();
      normal.set(0, -tangent.z, tangent.y).normalize();
      binormal.crossVectors(tangent, normal);
      for (let j = 0; j <= radialSegments; j++) {
        const index = i * ring.length + j;
        n.copy(normal).multiplyScalar(ring[j].x).addScaledVector(binormal, ring[j].y);
        normals.setXYZ(index, n.x, n.y, n.z);
        n.multiplyScalar(radius).add(centre);
        pos.setXYZ(index, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = normals.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
}

// Warp from the original sweep every frame. Keep the rounded silhouette at
// the elbow and knee, with no break between the two halves of a limb.
export function bend(geometry: BufferGeometry, top: number, bottom: number, chest?: Group) {
  const pos = geometry.getAttribute('position');
  const rest = pos.clone();
  const v = new Vector3(),
    end = new Vector3();
  let straight = true;
  const articulate = chest && geometry instanceof TubeGeometry ? articulatedLeg(geometry) : undefined;
  return (active: boolean, joint: Group, knee = 0, hip = 0, flexion?: number) => {
    if (!active && straight) return;
    straight = !active;
    if (active && articulate && flexion !== undefined) return articulate(chest!, joint, flexion);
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
