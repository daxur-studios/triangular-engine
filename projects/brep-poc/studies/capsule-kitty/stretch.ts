import { MathUtils, Vector3 } from 'three';
import type { idleFrame } from './walk.ts';

const axis = new Vector3(1,0,0);
export const bow = (gear: boolean) => gear ? .24 : .41;

// The visor needs space for the boots underneath. Shift the whole capsule
// forward in the suit while the bare cat sits back over its hind feet.
export function stretchPoint(p: Vector3, middle: number, gear: boolean) {
  p.y -= middle;
  p.applyAxisAngle(axis, bow(gear));
  p.y += middle + (gear ? 19 : -4);
  p.z += gear ? 28 : -22;
  return p;
}

export function reach(side: number, gear: boolean) {
  return new Vector3(side*(gear ? 21 : 22),0,gear ? 34 : 168);
}

// The normal tuck and the long bow share the same endpoints. Unwrap the
// tail while reaching out, pause at full extension, then spring back up.
export function wakePose(u: number) {
  const ramp = (a: number,b: number) => MathUtils.smoothstep(u,a,b);
  const tuck = 1-ramp(.02,.46);
  const stretch = ramp(.075,.47)-ramp(.63,.91);
  const settle = ramp(.8,.91)-1.45*ramp(.91,.958)+.45*ramp(.958,1);
  // Lift the chin off the paws before opening wide. The tongue follows
  // the jaw out and slips back behind the lip before the eyes open.
  const yawn = ramp(.65,.805)-ramp(.856,.956);
  const tongue = ramp(.74,.825)-ramp(.856,.912);
  const squint = 1-.52*ramp(.025,.16)+.52*ramp(.19,.41)-ramp(.912,.997);
  return { tuck, stretch, settle, squint, yawn, tongue };
}

export function wakeMotion(u: number, girth: number, gear: boolean, wobble: number,
  frame: ReturnType<typeof idleFrame>) {
  const { stretch, settle } = wakePose(u);
  for (const [i,p] of frame.offsets.entries()) {
    if (i%2===0) p.addScaledVector(reach(i===0 ? 1 : -1,gear),stretch);
  }
  frame.tailPitch += -.28*stretch + wobble*.13*settle;
  frame.tailYaw += wobble*.23*stretch*Math.sin(10*u);
  frame.shift.y -= 4*settle;
  frame.pitch += .024*settle;
  frame.bellyY -= (6+12*(girth-.8))*wobble*settle;
}
