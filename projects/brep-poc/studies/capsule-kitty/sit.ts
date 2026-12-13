import { BufferGeometry, MathUtils, Matrix4, Vector3 } from 'three';
import { layout } from './layout.ts';
import { idleFrame } from './walk.ts';

const { smoothstep } = MathUtils;

export const seatFold = (t: number) => smoothstep(t,.24,.74);

/** Reversible path through the idle poses. The stance changes while the
 * paws are in the air. Leave time at the end for the soft parts to settle. */
export function sitMotion(t: number, girth: number, wobble: number, frame: ReturnType<typeof idleFrame>) {
  const ramp = (a: number, b: number) => smoothstep(t,a,b);
  const pulse = (a: number, b: number, c: number) => ramp(a,b) - ramp(b,c);
  const fold = seatFold(t);
  const lean = pulse(0,.24,.65);
  const land = pulse(.56,.73,.84) - .44 * pulse(.78,.87,1);
  const weight = (girth-.8)/.6;
  const sway = (1 + weight) * wobble;
  frame.pitch += .043 * lean + .018 * land;
  frame.shift.z += 9 * lean;
  frame.shift.y += 4 * lean - (3 + weight * 2) * land;
  frame.bellyY += sway * (3 * lean - 7 * pulse(.62,.77,.87) + 3 * pulse(.82,.91,1));
  frame.tailPitch += .15 * wobble * (lean - land);
  const standing = layout(girth,false), seated = layout(girth,false,true);
  const corrections = standing.legs.map(({paw, front, side},i) => {
    const delay = side > 0 ? 0 : .02;
    const step = front ? ramp(.005+delay,.21+delay) : ramp(.23+delay,.73+delay);
    const delta = new Vector3(...seated.legs[i].paw).sub(new Vector3(...paw));
    const lift = 4 * step * (1-step);
    frame.offsets[i].copy(delta).multiplyScalar(step);
    frame.offsets[i].y += (front ? 6 : 8) * lift;
    // The endpoints already contain the linear part of each step.
    return frame.offsets[i].clone().addScaledVector(delta,-fold);
  });
  return { fold, corrections };
}

/** The standing and folded cages share indices, including the paw loops.
 * Interpolate the neutral coat with the surface so the socks and bib follow. */
export function bindSeat(geometry: BufferGeometry, target: BufferGeometry, middle: number, gear: boolean) {
  const { position, rest, limb } = geometry.attributes;
  const end = target.attributes.position;
  const neutral = target.attributes.coat;
  const coat = rest.clone();
  const foot = new Uint8Array(rest.count);
  const influence = new Float32Array(rest.count);
  const fullness = new Float32Array(rest.count);
  const belly = new Float32Array(rest.count);
  for (let i=0; i<rest.count; i++) {
    const x = rest.getX(i), z = rest.getZ(i);
    foot[i] = (x>0 ? 0 : 2) + (z>0 ? 0 : 1);
    influence[i] = z > 0 ? smoothstep(Math.abs(x),0,34) * smoothstep(z,0,42) * (1-smoothstep(rest.getY(i)+middle,22,105))
      : smoothstep(limb.getX(i),0,1);
    // A straight blend of two rotated cross sections narrows the back
    // halfway through the turn. Fill it out under the pack and belt.
    fullness[i] = Math.max(0,rest.getY(i)) * .085 * (1-smoothstep(z,-40,68)) * smoothstep(z,-193,-133)
      * (1-smoothstep(limb.getX(i),0,.8));
    belly[i] = gear ? 0 : (1-smoothstep(Math.abs(z+34),12,140))
      * (1-smoothstep(rest.getY(i),-42,24)) * (1-smoothstep(limb.getX(i),0,.85));
  }
  const p = new Vector3(), q = new Vector3();
  let last = 0;
  return (frame: ReturnType<typeof idleFrame>, motion: Matrix4, {fold,corrections}: ReturnType<typeof sitMotion>) => {
    geometry.setAttribute('coatPosition',coat);
    for (let i=0; i<rest.count; i++) {
      if (last !== fold) {
        p.fromBufferAttribute(rest,i).lerp(q.fromBufferAttribute(neutral,i),fold);
        coat.setXYZ(i,p.x,p.y,p.z);
      }
      p.fromBufferAttribute(rest,i).lerp(q.fromBufferAttribute(end,i),fold);
      p.y += middle + fullness[i] * 4*fold*(1-fold);
      const body = smoothstep(p.y,18,111);
      q.copy(p).applyMatrix4(motion);
      q.y += belly[i] * frame.bellyY;
      p.lerp(q,body).addScaledVector(corrections[foot[i]],influence[i]);
      position.setXYZ(i,p.x,p.y-middle,p.z);
    }
    if (last !== fold) coat.needsUpdate = true;
    last = fold;
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
