import { Group, Mesh, SphereGeometry, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const moods = [
  'Natural',
  'Excited',
  'Terrified',
  'Delighted',
  'Clueless',
  'Angry',
  'Suspicious',
  'Sad',
  'Mischievous',
] as const;
/** A temporary performance, independent of the character's saved appearance. */
export type Mood = (typeof moods)[number];

// Sample a complete pose at any time, including while the workshop is paused.
export function reaction(mood: Mood, seconds: number) {
  const beat = seconds * Math.PI * 2;
  const giggle = Math.sin(beat * 2.6);
  const shake = Math.sin(beat * 7);
  const drift = Math.sin(beat * 0.3);
  switch (mood) {
    case 'Excited':
      return {
        pitch: -0.083 + 0.022 * giggle,
        roll: -0.067,
        opening: 1 + 0.072 * giggle,
      };
    case 'Terrified':
      return { pitch: -0.108, roll: 0.018 * shake, opening: 1 + 0.063 * shake };
    case 'Delighted':
      return {
        pitch: -0.12 + 0.052 * giggle,
        roll: 0.095 + 0.035 * drift,
        opening: 1 + 0.14 * giggle,
      };
    case 'Clueless':
      return {
        pitch: -0.025,
        roll: -0.24 + 0.04 * drift,
        opening: 1 + 0.06 * drift,
      };
    case 'Angry':
      return {
        pitch: 0.095 + 0.012 * shake,
        roll: -0.035,
        opening: 1 + 0.05 * shake,
      };
    case 'Suspicious':
      return { pitch: -0.044, roll: 0.14 + 0.028 * drift, opening: 1 };
    case 'Sad':
      return {
        pitch: 0.114 + 0.026 * drift,
        roll: -0.1,
        opening: 1 + 0.12 * shake,
      };
    case 'Mischievous':
      return {
        pitch: 0.024 + 0.018 * giggle,
        roll: -0.12,
        opening: 1 + 0.07 * giggle,
      };
    default:
      return { pitch: 0, roll: 0, opening: 1 };
  }
}

// Keep the pupils on the spheres. Turn the sockets' gaze pivots independently
// for the vacant stare, without moving the glasses or disturbing the lashes.
export function eyePose(
  mood: Mood,
  seconds: number,
  side: number,
  fun: number,
) {
  const drift = Math.sin(seconds * Math.PI * 0.6 + side);
  switch (mood) {
    case 'Excited':
      return {
        size: 1.33,
        pitch: -0.13,
        yaw: -0.05 - side * 0.05,
        brow: 4,
        tilt: 0.1,
      };
    case 'Terrified':
      return {
        size: 0.51,
        pitch: 0.015,
        yaw: -0.15 + 0.042 * Math.sin(seconds * 39),
        brow: 3,
        tilt: -0.55,
      };
    case 'Clueless':
      return {
        size: 0.84 - side * 0.21,
        pitch: side * 0.27 + 0.06 * drift,
        yaw: -0.16 + side * (0.47 + 0.1 * fun),
        brow: side * 4,
        tilt: side * 0.27,
      };
    case 'Angry':
      return {
        size: 0.84,
        pitch: 0.07,
        yaw: -0.16 - side * 0.11,
        brow: -5,
        tilt: 0.55,
        top: 6,
        slope: 0.58,
        bottom: -21,
      };
    case 'Suspicious':
      return {
        size: 0.91,
        pitch: 0.05,
        yaw: -0.68 + 0.06 * drift,
        brow: side * 6,
        tilt: -0.2 * side,
        top: 9 + side * 5,
        slope: -0.09,
        bottom: -12,
      };
    case 'Sad':
      return {
        size: 1.36,
        pitch: -0.13 + 0.03 * drift,
        yaw: -0.19 - side * 0.09,
        brow: 1,
        tilt: -0.57,
        top: 17,
        slope: -0.5,
      };
    case 'Mischievous':
      return {
        size: 0.91,
        pitch: 0.03,
        yaw: 0.25 + 0.045 * drift,
        brow: -2 - side * 4,
        tilt: 0.35,
        top: 8 - side * 3,
        slope: 0.31,
        bottom: -16,
      };
    default:
      return {
        size: 1,
        pitch: side * 0.11 * fun,
        yaw: side * 0.36 * fun,
        brow: 0,
        tilt: 0,
      };
  }
}

/** Soft clay mouth pieces in face space, built once per actor. */
export function mouths(
  parent: Group,
  material: (colour: string) => Material,
  moustache: number,
) {
  const open = new Group();
  parent.add(open);
  const height = moustache >= 2 ? 324 : moustache ? 327 : 330;
  open.position.set(0, height, 60);
  const inside = material('#401b21');
  const pink = material('#fa8275');
  const enamel = material('#fff9e9');
  const pieces: [Mesh, Mood][] = [];
  function part(mood: Mood, mesh: Mesh, x: number, y: number, z: number) {
    mesh.name = mood;
    mesh.position.set(x, y, z);
    mesh.visible = false;
    pieces.push([mesh, mood]);
    open.add(mesh);
    return mesh;
  }
  // Bend the centre line of a flattened oval up into a grin or down into
  // a frightened arch. Wrap the corners around the cheeks.
  function opening(
    mood: Mood,
    width: number,
    height: number,
    curl: number,
    skew = 0,
  ) {
    const geo = new SphereGeometry(1, 48, 32);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setXYZ(
        i,
        width * x,
        height * p.getY(i) + curl * x * x + skew * x,
        3.3 * p.getZ(i) - 0.007 * width * width * x * x,
      );
    }
    geo.computeVertexNormals();
    part(mood, new Mesh(geo, inside), 0, 0, 0);
  }
  function tongue(
    mood: Mood,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const mesh = part(
      mood,
      new Mesh(new SphereGeometry(1, 28, 18), pink),
      x,
      y,
      2.15,
    );
    mesh.scale.set(width, height, 1.55);
    return mesh;
  }
  function tooth(mood: Mood, x: number, y: number, w: number, h: number) {
    part(
      mood,
      new Mesh(new RoundedBoxGeometry(w, h, 2.4, 3, 1.1), enamel),
      x,
      y,
      2.25,
    );
  }
  opening('Excited', 19, 10, 7);
  tooth('Excited', -4, 8, 6.6, 4.3);
  tooth('Excited', 3, 8, 6.6, 4.3);
  tongue('Excited', 1, -5.9, 10, 3.7);
  opening('Terrified', 16, 11, -8);
  tooth('Terrified', 0, 7.1, 12, 3.8);
  tongue('Terrified', 0, -8, 8.5, 3);
  opening('Delighted', 20, 12, 7);
  tongue('Delighted', 1, -7, 11, 4.6);
  opening('Clueless', 10, 2.8, 1);
  tongue('Clueless', 4, -3.8, 5.3, 6.2).rotation.z = 0.23;
  opening('Angry', 18, 6, -6);
  tooth('Angry', 0, 1.8, 18, 4.1);
  opening('Suspicious', 11, 2.2, -0.7, -2.4);
  opening('Sad', 13, 3.1, -6.8);
  opening('Mischievous', 19, 5.8, 6.7, 4.5);
  tooth('Mischievous', 5, 5.2, 6, 4.6);
  return (mood: Mood, amount: number) => {
    for (const [mesh, name] of pieces) mesh.visible = mood === name;
    open.position.y = height - (mood === 'Terrified' && !moustache ? 2 : 0);
    open.scale.y = amount * (moustache >= 2 ? 0.79 : moustache ? 0.91 : 1);
  };
}
