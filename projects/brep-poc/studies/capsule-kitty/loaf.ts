import { BufferGeometry, MathUtils, Matrix4, Vector3 } from 'three';
import { layout } from './layout.ts';
import { wakeMotion, wakePose } from './stretch.ts';
import type { idleFrame } from './walk.ts';

const { smoothstep } = MathUtils;
type Frame = ReturnType<typeof idleFrame>;

export const loafFold = (progress: number) => smoothstep(progress,.04,.78);

// Keep the boots rigid and leave room between the chin, visor and floor.
export const loafDrop = (gear: boolean) => gear ? 39 : 74;

export function loafMotion(t: number, phase: number, girth: number, gear: boolean, wobble: number, frame: Frame, wake = false) {
  const u = 1-t;
  const bow = wake ? wakePose(u) : null;
  const stretch = bow?.stretch ?? 0;
  const fold = bow?.tuck ?? loafFold(t);
  const awake = 1-fold-stretch;
  const breath = Math.sin(2*Math.PI*phase);
  const sleepy = bow ? fold+stretch : smoothstep(t,.33,1);
  const blink = bow?.squint ?? (.57 * smoothstep(t,.18,.48) - .32 * smoothstep(t,.48,.63) + .75 * smoothstep(t,.63,.97));
  const drop = loafDrop(gear);
  const sink = drop * fold;
  const { legs } = layout(girth,false);
  const tuck = bow ? fold : smoothstep(t,.02,.7);
  for (const [i,{front,side,paw}] of legs.entries()) {
    const x = front ? side * (gear ? 43 : 41) : paw[0]*.81;
    const z = front ? (gear ? 30 : 86) : (gear ? -119 : -108);
    frame.offsets[i].set(x-paw[0],0,z-paw[2]).multiplyScalar(tuck);
  }
  frame.shift.y = awake*frame.shift.y + fold*(gear ? 2 : 4)*breath;
  frame.pitch = awake*frame.pitch + fold*(gear ? .004 : .012)*(1-breath);
  frame.roll *= awake;
  frame.yaw *= awake;
  frame.bellyY *= awake;
  frame.tailYaw *= awake;
  frame.tailPitch *= awake;
  const tucked = stretch && gear ? frame.offsets.map(p => p.clone()) : frame.offsets;
  if (bow) wakeMotion(u,girth,gear,wobble,frame);
  return { fold, sink, sleepy, blink, stretch, tucked, breath: breath*wobble*fold,
    yawn: bow?.yawn ?? 0, tongue: bow?.tongue ?? 0 };
}

/** Lower the upper loft as one piece. The legs fold under it, with a
 * smoothly changing compression rate so the soles stay on the floor. */
export function bindLoaf(geometry: BufferGeometry, middle: number, curled: BufferGeometry | null) {
  const target = curled?.attributes.position;
  const gear = !target;
  const { position, rest, limb } = geometry.attributes;
  const drop = loafDrop(true);
  const weights = new Float32Array(rest.count*6);
  const foot = new Uint8Array(rest.count);
  const p = new Vector3(), q = new Vector3(), origin = new Vector3();
  for (let i=0; i<rest.count; i++) {
    const x = rest.getX(i), y = rest.getY(i)+middle, z = rest.getZ(i);
    foot[i] = (x>0 ? 0 : 2) + (z>0 ? 0 : 1);
    const tuck = (1-smoothstep(y,42,135))*Math.tanh(Math.abs(x)/42)*smoothstep(Math.abs(z),0,65);
    // Round the join between the compressed lower skin and the upper loft.
    const a = y*.53;
    const d = Math.max(0, 24-Math.abs(a-drop));
    const sink = Math.min(a,drop) - d*d/96;
    const flank = (1-smoothstep(Math.abs(z+40),40,160))*(1-smoothstep(limb.getX(i),0,.7))
      * (1-smoothstep(y,middle-30,middle+15));
    const belly = (1-smoothstep(Math.abs(z+34),12,140))*(1-smoothstep(y,middle-42,middle+24))
      *(1-smoothstep(limb.getX(i),0,.85));
    // Leave the section under the strap in the same frame as the tanks.
    const belt = gear ? 1-smoothstep(Math.abs(z+58),13,44) : 0;
    weights.set([sink+(drop-sink)*belt,tuck*(1-belt),smoothstep(y,18,111),flank,belly,belt],i*6);
  }
  return (frame: Frame, motion: Matrix4, {fold,breath,stretch,tucked}: ReturnType<typeof loafMotion>, extended?: BufferGeometry) => {
    const bow = extended?.attributes.position;
    geometry.setAttribute('coatPosition',rest);
    let frontFloor = Infinity;
    for (let i=0; i<rest.count; i++) {
      const j = i*6;
      p.fromBufferAttribute(rest,i);
      if (target) {
        p.lerp(q.fromBufferAttribute(target,i),fold);
        p.x *= 1+weights[j+3]*(.05*fold+.017*breath);
        p.y += middle;
      } else {
        p.y += middle-weights[j]*fold;
        p.addScaledVector(tucked[foot[i]],weights[j+1]);
      }
      if (bow && stretch) {
        q.fromBufferAttribute(bow,i).sub(origin.fromBufferAttribute(rest,i));
        p.addScaledVector(q,stretch);
      }
      q.copy(p).applyMatrix4(motion);
      const upper = weights[j+2];
      p.lerp(q,target ? smoothstep(p.y,18,111) : upper+(1-upper)*weights[j+5]*fold);
      if (!gear) p.y += frame.bellyY * weights[j+4]*weights[j+2];
      if (stretch && !gear && foot[i]%2===0) frontFloor = Math.min(frontFloor,p.y);
      position.setXYZ(i,p.x,p.y-middle,p.z);
    }
    // The contact rolls from pad to toe as the paws turn forward. Remove
    // the small gap between those two contact points during interpolation.
    if (Number.isFinite(frontFloor)) for (let i=0;i<rest.count;i++) {
      if (foot[i]%2) continue;
      const y = position.getY(i);
      position.setY(i,y-frontFloor*(1-smoothstep(y+middle,10,52)));
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
