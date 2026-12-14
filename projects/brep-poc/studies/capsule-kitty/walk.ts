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

export type Gait = 'walk' | 'run' | 'jump' | 'idle';

export function cadence(girth: number, gait: Gait = 'walk') {
  if (gait === 'idle') return 1 / (6.4 + 1.5 * (girth - 1));
  if (gait === 'jump') return .74 - (girth - 1) * .19;
  return gait === 'run' ? 1.92 - (girth - 1) * .86 : 1.16 - (girth - 1) * .58;
}

// Periodic response of a damped spring to the head's rocking and landing
// harmonics. Sampling directly keeps pause, scrubbing and slow motion exact.
function spring(angle: number, ratio: number, damping: number) {
  const a = 1 - ratio * ratio, b = 2 * damping * ratio;
  return ratio * ratio * (a * sin(angle) - b * cos(angle)) / (a * a + b * b);
}

export function gaze(phase: number, side: number, amount: number, gait: Gait = 'walk') {
  if (gait === 'idle') {
    const { glance, up } = expression(phase, side);
    return new Vector3(.52 * side + amount * .34 * glance, .08 + amount * .21 * up, .85).normalize();
  }
  if (gait === 'jump') {
    // Brief inertial lag on push-off and impact. Both eyes rest between jumps.
    const response = (start: number) => {
      const age = Math.max(0, phase - start);
      return sin((48 + side * 3) * age) * Math.exp(-11 * age) * (1 - smoothstep(age, .24, .36));
    };
    const lag = amount * (.28 * response(.225) + .34 * response(.57));
    return new Vector3(.52 * side + .18 * lag, .08 - lag, .85).normalize();
  }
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

export type Frame = ReturnType<typeof walkFrame> & {
  bends?: number[];
  padLoad?: number[];
  pads?: { dx: number; dz: number }[];
};

// Keep the long back roughly parallel to the bank. Sample at fixed points
// for the spine so a paw swinging forwards cannot rock the entire cat.
export function fitPaws(frame: Frame, legs: ReturnType<typeof layout>['legs'],
  floor: (x: number, z: number) => number, gear: boolean) {
  frame.pitch -= .83 * Math.atan((floor(0, 85) - floor(0, -115)) / 200);
  frame.roll += .72 * Math.atan((floor(65, 0) - floor(-65, 0)) / 130);
  frame.pads = legs.map(({paw}, i) => {
    const p = frame.offsets[i];
    const x = paw[0] + p.x, z = paw[2] + p.z;
    p.y += floor(x, z);
    const dx = (floor(x + 23, z) - floor(x - 23, z)) / 46;
    const dz = (floor(x, z + 23) - floor(x, z - 23)) / 46;
    if (gear) frame.ankle[i] -= Math.atan(dz);
    return {dx, dz};
  });
}

// Eyes lead the turn. The two ears react at different times. Keep the
// eyelids independent of the pupil slider, even with the eyes locked.
export function expression(phase: number, side: number) {
  const t = phase - Math.floor(phase);
  const hold = (a: number, b: number, c: number, d: number) =>
    smoothstep(t, a, b) - smoothstep(t, c, d);
  const blink = hold(.142, .156, .165, .186) + hold(.691, .709, .728, .755);
  const left = hold(.212, .24, .404, .449);
  const right = hold(.519, .544, .695, .736);
  const ear = side > 0 ? hold(.465, .483, .484, .509) - .3 * hold(.509, .525, .526, .553)
    : hold(.193, .216, .22, .255) + .55 * hold(.846, .864, .868, .894);
  return { blink, ear, glance: right - left, up: left - .56 * right };
}

export function idleFrame(phase: number, girth: number, wobble: number): Frame {
  const t = phase - Math.floor(phase);
  const breath = sin(2 * tau * t);
  const turn = smoothstep(t,.54,.61) - smoothstep(t,.69,.8)
    - smoothstep(t,.232,.308) + smoothstep(t,.404,.49);
  const offsets = Array.from({ length: 4 }, () => new Vector3());
  return {
    offsets, ankle: offsets.map(() => 0),
    shift: new Vector3(0, 1.7 * breath, 0),
    pitch: -.012 * breath + .026 * turn,
    yaw: .065 * turn, roll: -.04 * turn,
    bellyX: 0, bellyY: -3.2 * girth * wobble * sin(2 * tau * t - .32),
    tailYaw: wobble * (.29 * sin(tau * t) + .07 * sin(3 * tau * t)),
    tailPitch: wobble * (.07 * sin(2 * tau * t) + .075 * turn),
  };
}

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

// One jump from rest. Match the speed of the push and catch to the
// parabola at both ends, then let the belly and tail settle after the feet.
export function jumpFrame(phase: number, girth: number, wobble: number, gear = false): Frame {
  const weight = (girth - .8) / .6;
  const t = phase - Math.floor(phase);
  const launch = .25, land = .57;
  const arc = 130 - 38 * weight;
  const depth = 18 + 3 * weight;
  const stretch = 12;
  const push = 2 * (depth + stretch) / (4 * arc / (land - launch));
  const crouch = launch - push, catchEnd = land + push;
  const u = MathUtils.clamp((t - launch) / (land - launch), 0, 1);
  const flight = 4 * arc * u * (1 - u);
  const ramp = (from: number, to: number) => smoothstep(t, from, to);
  const pulse = (start: number, peak: number, end: number) => ramp(start, peak) - ramp(peak, end);
  const rise = t < crouch ? -depth * ramp(.025, crouch)
    : t < launch ? -depth + (depth + stretch) * ((t - crouch) / push) ** 2
    : t <= land ? stretch + flight
    : t < catchEnd ? -depth + (depth + stretch) * ((catchEnd - t) / push) ** 2
    : -depth * (1 - ramp(catchEnd, .765)) + 3 * pulse(catchEnd, .765, .88);

  // Forefeet lift first and catch first. Keep horizontal motion and toe
  // rotation entirely inside the airborne interval so planted paws stay put.
  const tuck = (flight / arc) ** 2;
  const tilt = smoothstep(u, 0, 1);
  const offsets = layout(girth, false).legs.map(({front, side}) => {
    const lead = front ? 21 * ramp(launch - .03, launch) * (1 - tilt)
      : 21 * tilt * (1 - ramp(land, land + .03));
    const lift = flight + lead + (front ? (gear ? 18 : 29) : 21) * tuck;
    if (!lift) return new Vector3();
    const reach = front ? -32 + 58 * tilt : -45 + 42 * tilt;
    return new Vector3(side * 9 * tuck, lift, (reach + (front && !gear ? 17 : 0)) * tuck);
  });
  const jiggle = (4 + 6 * weight) * wobble;
  const settle = -pulse(.57, .665, .735) + .55 * pulse(.735, .795, .86)
    - .22 * pulse(.86, .90, .965);
  return {
    offsets,
    ankle: offsets.map((p,i) => p.y ? (i % 2 ? .38 : .35 - .68 * tilt) * smoothstep(p.y, 0, 46) : 0),
    shift: new Vector3(0, rise || 0, 0),
    pitch: .027 * pulse(.02, .145, crouch) - .11 * (ramp(.155, .27) - tilt)
      + .08 * (tilt - ramp(land, .71)) - .014 * pulse(land, .71, .84),
    yaw: 0, roll: 0,
    bellyX: 0,
    bellyY: jiggle * (settle - .75 * pulse(.19, .28, .4) + .38 * pulse(.4, .515, .57)),
    tailYaw: .15 * wobble * pulse(.18, .49, .84),
    tailPitch: wobble * (.19 * pulse(.04, .19, .28) - .37 * pulse(.21, .35, .52)
      + .24 * pulse(.46, .63, .75) + .1 * settle),
  };
}

// Bind once, in the standing pose. Below the ankles each sole follows its
// own paw exactly. Across the belly the four influences fade into one another.
export function bindSkin(geometry: BufferGeometry, middle: number, gear: boolean, legs: ReturnType<typeof layout>['legs']) {
  const { position, limb } = geometry.attributes;
  const rest = position.clone();
  geometry.setAttribute('rest', rest);
  geometry.setAttribute('coatPosition', geometry.getAttribute('coat') ?? rest);
  const weights = new Float32Array(position.count * 4);
  const bootedJump = gear ? new Float32Array(position.count) : null;
  const gallop = new Float32Array(position.count * 2);
  const kneeWeight = new Float32Array(position.count);
  const toes: { i: number; foot: number; x: number; y: number; z: number; weight: number }[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = rest.getX(i), y = rest.getY(i) + middle, z = rest.getZ(i);
    const leg = 1 - smoothstep(y, 18, 111);
    const right = smoothstep(x, -31, 31);
    const fore = smoothstep(z, -74, 28);
    const belly = (gear ? 0 : 1) * (1 - smoothstep(Math.abs(z + 34), 12, 140))
      * (1 - smoothstep(y, middle - 42, middle + 24)) * (1 - smoothstep(limb.getX(i), 0, .85));
    weights.set([leg, right, fore, belly], i * 4);
    // Only deform the continuous leg skin between the sock and the body.
    kneeWeight[i] = smoothstep(y, 28, 62) * (1 - smoothstep(y, 62, 103))
      * smoothstep(limb.getX(i), 0, .55);
    // Hold the skin under the strap in the tank's frame as the legs tuck.
    if (bootedJump) bootedJump[i] = leg * smoothstep(Math.abs(z + 58), 14, 47);
    // The paws pass closer together in a bound. Spread the compression
    // across the whole underside, keeping the toes rigid.
    gallop[i*2] = 1 - smoothstep(y, 16, 101);
    gallop[i*2+1] = smoothstep(z, -81, 39);
    if (!gear && y < 49) {
      const foot = (x > 0 ? 0 : 2) + (z > 0 ? 0 : 1);
      const paw = legs[foot].paw;
      toes.push({ i, foot, x: x - paw[0], y: y - paw[1], z: z - paw[2], weight: 1 - smoothstep(y, 15, 49) });
    }
  }

  // World-space body motion is blended out toward the planted paws.
  // The coat shader reads the rest coordinates, so markings move with the skin.
  return (frame: Frame | null, transform: import('three').Matrix4, gait: Gait) => {
    if (!frame) {
      position.array.set(rest.array);
    } else {
      const [rf, rh, lf, lh] = frame.offsets;
      const bends = frame.bends;
      const p = new Vector3();
      for (let i = 0; i < position.count; i++) {
        const leg = gait === 'run' ? gallop[i*2] : gait === 'jump' && bootedJump ? bootedJump[i] : weights[i*4];
        const fore = gait === 'run' ? gallop[i*2+1] : weights[i*4+2];
        const right = weights[i*4+1];
        // In a seated idle, fade the breath out over the contact patch.
        const belly = weights[i*4+3] * (gait === 'idle' ? 1-leg : 1);
        const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
        p.set(x, y + middle, z).applyMatrix4(transform);
        const a = right * fore, b = right * (1 - fore), c = (1 - right) * fore, d = (1 - right) * (1 - fore);
        const dx = rf.x*a + rh.x*b + lf.x*c + lh.x*d;
        const dy = rf.y*a + rh.y*b + lf.y*c + lh.y*d;
        const dz = rf.z*a + rh.z*b + lf.z*c + lh.z*d;
        const bend = bends && kneeWeight[i]
          ? kneeWeight[i] * (bends[0]*a + bends[1]*b + bends[2]*c + bends[3]*d)
          : 0;
        position.setXYZ(i,
          (1-leg)*p.x + leg*(x + dx) + belly*frame.bellyX,
          (1-leg)*(p.y-middle) + leg*(y + dy) + belly*frame.bellyY,
          (1-leg)*p.z + leg*(z + dz) + bend);
      }
      if (frame.pads || frame.padLoad || gait === 'run' || gait === 'jump') {
        const angles = frame.ankle.map((angle, i) => {
          const s = sin(angle), c = cos(angle) - 1;
          // The sock is rounded, with its sole centred 10 mm ahead of the
          // ankle. Roll around that patch under load to avoid skating.
          const load = frame.padLoad?.[i] ?? 0;
          return { s, c, load, shift: load * (s * legs[i].paw[1] - c * 10), lift: 0 };
        });
        if (frame.padLoad) {
          // Find the lowest point on the curved pad after rotation. Its
          // contact moves continuously from the flat centre to the toe.
          for (const { foot, y, z } of toes) {
            const a = angles[foot];
            const height = y + legs[foot].paw[1];
            if (a.load && height <= 15)
              a.lift = Math.max(a.lift, a.load * (a.s*z - a.c*y - height));
          }
        }
        for (const { i, foot, x, y, z, weight } of toes) {
          const { s, c, lift, shift } = angles[foot];
          // Conform just the soft pad, fading into the continuous leg skin.
          const pad = frame.pads?.[foot];
          const dz = s*y + c*z + shift;
          const grade = pad ? pad.dx*x + pad.dz*(frame.padLoad ? z + dz : z) : 0;
          position.setY(i, position.getY(i) + weight * (c*y - s*z + lift + grade));
          position.setZ(i, position.getZ(i) + weight * dz);
        }
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
