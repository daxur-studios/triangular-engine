import { BufferGeometry, MathUtils, Vector3 } from 'three';
import { layout } from './layout.ts';

const tau = 2 * Math.PI;
const { sin, cos } = Math;
const { smoothstep } = MathUtils;
const stance = .61;

// Phase is measured in complete strides. All four supporting paws move
// backwards at the same rate, as if the floor were a treadmill.
export function step(phase: number, girth: number, front: boolean, side: number) {
  const t = MathUtils.euclideanModulo(phase + (side < 0 ? .5 : 0) + (front ? 0 : .18), 1);
  const weight = (girth - .8) / .6;
  const stride = 133 - 34 * weight;
  const swing = Math.max(0, (t - stance) / (1 - stance));
  // The return stroke has the same velocity as the ground at each end.
  const advance = swing - sin(tau * swing) / tau;
  const lift = sin(Math.PI * swing) ** 2;
  return new Vector3(side * 6 * lift, (front ? 29 : 25) * (1 - .26 * weight) * lift,
    stride * (stance / 2 - t + advance));
}

export type Gait = 'walk' | 'run';

export function cadence(girth: number, gait: Gait = 'walk') {
  return gait === 'run' ? 1.92 - (girth - 1) * .86 : 1.16 - (girth - 1) * .58;
}

// Periodic response of a damped spring to the head's rocking and landing
// harmonics. Sampling directly keeps pause, scrubbing and slow motion exact.
function spring(angle: number, ratio: number, damping: number) {
  const a = 1 - ratio * ratio, b = 2 * damping * ratio;
  return ratio * ratio * (a * sin(angle) - b * cos(angle)) / (a * a + b * b);
}

export function gaze(phase: number, side: number, amount: number) {
  const t = phase * tau;
  const r = .41 + .034 * side;
  const yaw = .52 * spring(t + .24 * side, r, .31) + .048 * spring(3*t, 3*r, .24);
  const pitch = .17 * spring(2*t - .55, 2*r, .28) + .058 * spring(4*t - .85, 4*r, .18);
  return new Vector3(.52 * side + amount * yaw, .08 + amount * pitch, .85).normalize();
}

export function walkFrame(phase: number, girth: number, wobble: number, gear = false) {
  const t = tau * phase;
  const weight = (girth - .8) / .6;
  const sway = sin(t + .22);
  const bob = sin(2*t - .55);
  const roll = (.034 + .043 * weight) * wobble;
  const jiggle = (3 + 7 * weight) * wobble;
  const offsets = layout(girth, false).legs.map(({front, side}) => step(phase, girth, front, side));
  // On the shortest builds the visor rim hangs over the front boots.
  // Move the entire forefoot track back to keep its ground velocity intact.
  if (gear && girth < 1) {
    const clearance = (1 - girth) * 5;
    for (const foot of [offsets[0], offsets[2]]) {
      foot.z -= 28 * clearance;
      foot.y *= 1 - .32 * clearance;
    }
  }
  return {
    offsets,
    ankle: offsets.map(() => 0),
    shift: new Vector3((6 + weight * 6) * sway * wobble, 3 + (7 - 2 * weight) * bob, 0),
    pitch: -.019 * sin(2*t - 1.2),
    yaw: -.036 * cos(t + .4),
    roll: -roll * sway,
    bellyX: jiggle * sin(t - 1.05),
    bellyY: jiggle * (.69 * sin(2*t - 1.6) + .24 * sin(4*t - 1.9)),
    tailYaw: .23 * sin(t - 1.4) * wobble,
    tailPitch: .085 * sin(2*t - 1.8),
  };
}

export type Frame = ReturnType<typeof walkFrame>;

// A gallop in place. The forepaws catch the landing, the hind paws
// gather under the belly and push off, then all four paws leave the floor.
export function runFrame(phase: number, girth: number, wobble: number, gear = false): Frame {
  const weight = (girth - .8) / .6;
  const support = .26 + .06 * weight;
  const stride = 292 - 76 * weight;
  const t = tau * phase;
  const flight = cos(t - tau * .865);
  const rise = 15 + (21 - 6 * weight) * flight;
  const pitch = .074 * cos(t - tau * .145);
  const offsets = layout(girth, false).legs.map(({ front, side }) => {
    const touch = (front ? 0 : .33) + (side > 0 ? 0 : .095);
    const elapsed = MathUtils.euclideanModulo(phase - touch, 1);
    const swing = Math.max(0, (elapsed - support) / (1 - support));
    const advance = swing - sin(tau * swing) / tau;
    const lift = sin(Math.PI * swing) ** 2;
    const reach = stride * (support / 2 - elapsed + advance);
    // Recover each foot high during suspension, low under the belly.
    const height = 23 + rise + (front ? -75 : 120) * pitch;
    const clearance = front && gear ? Math.max(0, 1.025 - girth) * 5 : 0;
    return new Vector3(side * 8 * lift, height * lift * (1 - .27 * clearance),
      reach + (front ? 7 : -16) - 31 * clearance);
  });
  const jiggle = (4 + 7 * weight) * wobble;
  return {
    offsets,
    // Let toes trail on takeoff and turn up on the forward reach.
    // Fade to a level sole before contact, even when scrubbing backwards.
    ankle: offsets.map(p => -MathUtils.clamp(p.z / 165, -.42, .25) * smoothstep(p.y, 1, 25)),
    shift: new Vector3(5 * wobble * sin(t + .1), rise, 0),
    pitch,
    yaw: -.025 * cos(t + .4),
    roll: -(.025 + .018 * weight) * wobble * sin(t + .1),
    bellyX: jiggle * .56 * sin(t - .75),
    bellyY: jiggle * (-.65 * cos(t + .45) + .28 * sin(2*t - .75)),
    tailYaw: .18 * sin(t - 1.1) * wobble,
    tailPitch: .22 * sin(t - .25) * wobble,
  };
}

// Bind once, in the standing pose. Below the ankles each sole follows its
// own paw exactly. Across the belly the four influences fade into one another.
export function bindSkin(geometry: BufferGeometry, middle: number, gear: boolean, legs: ReturnType<typeof layout>['legs']) {
  const { position, limb } = geometry.attributes;
  const rest = position.clone();
  geometry.setAttribute('rest', rest);
  const weights = new Float32Array(position.count * 4);
  const gallop = new Float32Array(position.count * 2);
  const toes: { i: number; foot: number; y: number; z: number; weight: number }[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = rest.getX(i), y = rest.getY(i) + middle, z = rest.getZ(i);
    const leg = 1 - smoothstep(y, 18, 111);
    const right = smoothstep(x, -31, 31);
    const fore = smoothstep(z, -74, 28);
    const belly = (gear ? 0 : 1) * (1 - smoothstep(Math.abs(z + 34), 12, 140))
      * (1 - smoothstep(y, middle - 42, middle + 24)) * (1 - smoothstep(limb.getX(i), 0, .85));
    weights.set([leg, right, fore, belly], i * 4);
    // The paws pass closer together in a bound. Spread the compression
    // across the whole underside, keeping the toes rigid.
    gallop[i*2] = 1 - smoothstep(y, 16, 101);
    gallop[i*2+1] = smoothstep(z, -81, 39);
    if (!gear && y < 49) {
      const foot = (x > 0 ? 0 : 2) + (z > 0 ? 0 : 1);
      const paw = legs[foot].paw;
      toes.push({ i, foot, y: y - paw[1], z: z - paw[2], weight: 1 - smoothstep(y, 15, 49) });
    }
  }

  // World-space body motion is blended out toward the planted paws.
  // The coat shader reads the rest coordinates, so markings move with the skin.
  return (frame: Frame | null, transform: import('three').Matrix4, gait: Gait) => {
    if (!frame) {
      position.array.set(rest.array);
    } else {
      const [rf, rh, lf, lh] = frame.offsets;
      const p = new Vector3();
      for (let i = 0; i < position.count; i++) {
        const leg = gait === 'run' ? gallop[i*2] : weights[i*4];
        const fore = gait === 'run' ? gallop[i*2+1] : weights[i*4+2];
        const right = weights[i*4+1], belly = weights[i*4+3];
        const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
        p.set(x, y + middle, z).applyMatrix4(transform);
        const a = right * fore, b = right * (1 - fore), c = (1 - right) * fore, d = (1 - right) * (1 - fore);
        const dx = rf.x*a + rh.x*b + lf.x*c + lh.x*d;
        const dy = rf.y*a + rh.y*b + lf.y*c + lh.y*d;
        const dz = rf.z*a + rh.z*b + lf.z*c + lh.z*d;
        position.setXYZ(i,
          (1-leg)*p.x + leg*(x + dx) + belly*frame.bellyX,
          (1-leg)*(p.y-middle) + leg*(y + dy) + belly*frame.bellyY,
          (1-leg)*p.z + leg*(z + dz));
      }
      if (gait === 'run') {
        const angles = frame.ankle.map(angle => ({ s: sin(angle), c: cos(angle) - 1 }));
        for (const { i, foot, y, z, weight } of toes) {
          const { s, c } = angles[foot];
          position.setY(i, position.getY(i) + weight * (c*y - s*z));
          position.setZ(i, position.getZ(i) + weight * (s*y + c*z));
        }
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
