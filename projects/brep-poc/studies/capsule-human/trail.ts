import { MathUtils } from 'three';
import { stride, type Action } from './action.ts';
import type { Emotion } from '../capsule-kitty/reaction.ts';
import type { Gait } from '../capsule-kitty/walk.ts';

export const chapters = ['Stroll', 'Zoomies', 'Hello!'];
export const duration = 6;
export const length = duration * chapters.length;
export const catSize = 0.61;
const { sin, cos } = Math;

// Arc length along a gently winding lane. Integrate its unit tangent so that
// distance in the scene also drives each character's stride clock.
export function trail(distance: number) {
  const heading = (d: number) => 1.12 + 0.29 * sin(d / 310);
  const intervals = 40;
  const step = distance / intervals;
  let x = 0,
    z = 0;
  for (let i = 0; i < intervals; i++) {
    const yaw = heading(step * (i + 0.5));
    x += step * sin(yaw);
    z += step * cos(yaw);
  }
  return { x, z, yaw: heading(distance) };
}

export function take(seconds: number) {
  const time = MathUtils.euclideanModulo(seconds, length);
  const chapter = Math.floor(time / duration);
  const t = time - chapter * duration;
  const greeting = chapter === 2;
  const race = chapter === 1;
  const speed = race ? 336 : 113;
  const distance = speed * t;
  const hero = greeting ? { x: 132, z: 0, yaw: -0.49 } : trail(distance);
  // Follow the same bends with a little lateral separation for the camera.
  const delay = race ? 1.23 : 3.02;
  const gap = speed * delay;
  const cat = greeting ? { x: -211, z: 80, yaw: 0.78 } : trail(distance - gap);
  if (!greeting) cat.z += 225;
  const action: Action = {
    phase: distance / stride[race ? 'run' : 'walk'],
    gait: greeting ? 'stand' : race ? 'run' : 'walk',
    wave: greeting ? t : 0,
    look: greeting ? 1 : 0,
    hop: greeting ? Math.max(0, t - 2.37) : 0,
  };
  let gait: Gait = race ? 'run' : 'walk';
  // Girth 1, using the straight stance travel from the two cat gaits.
  let phase =
    (distance - gap) / (catSize * (race ? 292 - 76 / 3 : 133 - 34 / 3));
  let seat = 0;
  let emotion: Emotion = race ? 'mischievous' : 'curious';
  let age = t;
  let heart = 0;
  if (greeting) {
    const jumpTime = (t - 2.75) * 0.78;
    const jumping = jumpTime >= 0 && jumpTime < 1;
    phase = jumping ? jumpTime : t / 6.4;
    gait = jumping ? 'jump' : 'idle';
    seat = MathUtils.smoothstep(t, 4.25, 5.17);
    if (t > 4.08) {
      emotion = 'happy';
      age = t - 4.08;
      heart =
        MathUtils.smoothstep(t, 4.22, 4.6) - MathUtils.smoothstep(t, 5.59, 6);
    } else if (t > 1.25) {
      emotion = 'excited';
      age = t - 1.25;
    }
  }
  const target = greeting ? { x: -34, z: 20 } : trail(distance - gap * 0.55);
  return {
    chapter,
    t,
    hero,
    cat,
    action,
    gait,
    phase,
    seat,
    emotion,
    age,
    heart,
    target,
  };
}
