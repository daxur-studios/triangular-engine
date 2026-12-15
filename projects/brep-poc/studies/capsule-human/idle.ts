import { Group, Vector3 } from 'three';

export const period = 10;
const tau = 2 * Math.PI;
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

// Short glances lead the head. Leave quiet holds between the two looks.
function look(t: number) {
  const turn = smooth((t - 0.83) / 0.54) - smooth((t - 2.52) / 0.82);
  const peek = smooth((t - 4.38) / 0.67) - smooth((t - 6.58) / 0.72);
  return turn - 0.76 * peek;
}

// Sample from time alone so pause, scrubbing and different refresh rates
// all produce the same follow-through, including at the loop boundary.
export function idle(seconds: number) {
  const t = seconds - Math.floor(seconds / period) * period;
  const phase = (tau * t) / period;
  const breath = Math.sin(phase * 3 + 0.24 * Math.sin(phase));
  const blinkAt = (at: number) =>
    smooth((t - at + 0.083) / 0.083) - smooth((t - at - 0.045) / 0.13);
  const blink = Math.max(
    blinkAt(0.79),
    blinkAt(3.49),
    blinkAt(6.55),
    blinkAt(6.91),
  );
  const turn = look(t);
  const lead = look(t + 0.2);
  const nod = Math.sin(phase * 3) - Math.sin(phase * 6) * 0.18;
  const dip = Math.max(0, 1 - Math.abs(t - 6.8) / 0.52);
  const roll = (time: number) => 0.118 * look(time);
  const pitch = (time: number) =>
    -0.065 * Math.abs(look(time)) +
    0.06 * smooth(1 - Math.abs(time - 6.8) / 0.52);
  return {
    breath,
    sway: 0.014 * Math.sin(phase),
    blink,
    glance: -0.285 * lead + 0.13 * turn,
    lift: -0.14 * Math.abs(lead) + 0.06 * smooth(dip),
    roll: roll(t) + 0.018 * Math.sin(2 * phase),
    yaw: -0.215 * turn,
    pitch: pitch(t) - 0.023 * nod,
    // Lag the head, then spring back past neutral as it settles.
    hairRoll:
      1.55 * (roll(t - 0.16) - roll(t)) -
      0.62 * (roll(t - 0.33) - roll(t - 0.16)),
    hairPitch: pitch(t - 0.18) - pitch(t) + 0.015 * nod,
  };
}

// Keep the original assembly coordinates at rest and rotate about a local anchor.
export function hinge(parent: Group, x: number, y: number, z: number) {
  const group = new Group();
  parent.add(group);
  const pivot = new Vector3(x, y, z);
  return {
    group,
    turn(pitch: number, yaw: number, roll: number) {
      group.rotation.set(pitch, yaw, roll, 'YXZ');
      group.position
        .copy(pivot)
        .multiply(group.scale)
        .applyQuaternion(group.quaternion)
        .negate()
        .add(pivot);
    },
  };
}
