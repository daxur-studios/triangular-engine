import { expressionAt, reactBody, type Reaction } from './reaction.ts';
import { bindLoaf, loafMotion } from './loaf.ts';
import { bow, stretchPoint } from './stretch.ts';
import { bindSeat, sitMotion } from './sit.ts';
import { bindSkin, expression, fitPaws, idleFrame, gaze, jumpFrame, runFrame, walkFrame, type Frame, type Gait } from './walk.ts';
import { skin } from './skin.ts';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { layout, seatedPoint, seatAngle, type Point } from './layout.ts';
import { studio } from './studio.ts';
import { hasBib, irises, ruff, type Coat } from './coat.ts';
import { bodyFur, earTufts, furContact, tailPlume } from './fluff.ts';

export type Parts = Record<string, T.BufferGeometry>;
export interface Options {
  girth: number;
  size: number;
  fur: string;
  tux?: boolean;
  muzzle: boolean;
  running: boolean;
  gear: boolean;
  coat?: Coat;
}
const vector = (p: Point) => new T.Vector3(...p);

export function kitty(parts: Parts, { girth, size, fur, muzzle, running, gear, coat: style = {}, tux = hasBib(style.features) }: Options) {
  const root = new T.Group();
  const { width, height, middle, faceOrigin, legs } = layout(girth, running);
  const { paint, block, glass, blockers, toCat, vary } = studio(size, tux, girth, style);
  const coat = paint(fur, 6, .028);
  const salem = style.features === 'salem';
  const felix = style.features === 'felix';
  const mezi = style.features === 'mezi';
  const eyes = style.features && style.features !== 'classic' ? irises[style.features] : undefined;
  const darkFace = new T.Color(fur).getHSL({h:0,s:0,l:0}).l < .08 && !tux;
  const ivory = paint('#fff5e6');
  const ink = paint('#181519', 0, .035);
  const wire = paint(salem ? '#73605c' : tux || darkFace ? '#eee2ce' : '#62483d');
  const mouthInk = felix ? paint('#77605c') : darkFace ? paint(salem ? '#977770' : '#b79086') : ink;
  const orange = paint('#f68635', 0, .08);
  const metal = paint('#92877e', 0, .11);
  const dark = paint('#615852');
  const ball = new T.SphereGeometry(1, 56, 36);
  function put(g: T.BufferGeometry, m: T.Material, pos: Point, parent = root) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(...pos);
    parent.add(mesh);
    return mesh;
  }
  function oval(m: T.Material, pos: Point, radii: Point, parent = root) {
    const mesh = put(ball, m, pos, parent);
    mesh.scale.set(...radii);
    return mesh;
  }
  function box(m: T.Material, pos: Point, dimensions: Point, round: number, parent = root) {
    return put(new RoundedBoxGeometry(...dimensions, 5, round), m, pos, parent);
  }
  function curve(m: T.Material, radius: number, path: Point[], parent = root) {
    const line = new T.CatmullRomCurve3(path.map(vector));
    const tube = put(new T.TubeGeometry(line, 48, radius, 28), m, [0, 0, 0], parent);
    oval(m, path[0], [radius, radius, radius], parent);
    const tip = oval(m, path[path.length-1], [radius, radius, radius], parent);
    return { tube, tip };
  }

  const body = parts['body' + Math.round(10 * girth)];
  const surface = put(skin(body, girth, running, gear), paint(fur, 1, .028), [0, middle, 0]);
  const deform = bindSkin(surface.geometry, middle, gear, legs);
  let loafSkin: ReturnType<typeof bindLoaf> | undefined;
  let extended: T.BufferGeometry | undefined;
  let seatSkin: ReturnType<typeof bindSeat> | undefined;
  const seated = layout(girth,false,true);
  const faceTravel = vector(seated.faceOrigin).sub(vector(faceOrigin));
  const travel = new Map<T.Object3D | T.Vector4,T.Vector3>();
  let helmet: T.Group | undefined;
  let strap: T.Mesh | undefined;
  const packParts = new Set<T.Object3D | T.Vector4>();
  const beltCentre = new T.Vector3(0,middle,-58);
  const seatBelt = seatedPoint(new T.Vector3(0,middle,-29),middle);
  const boots: T.Group[] = [];
  const legShadows = new Map<T.Vector4, { index: number; weight: number }>();
  for (const z of [-96, -18, 46]) {
    const p = new T.Vector3(0, middle, z);
    travel.set(block(p.x,p.y,p.z,Math.min(width,height)*.92), seatedPoint(p.clone(),middle).sub(p));
  }
  for (const [index, { bend, paw, front, side }] of legs.entries()) {
    const knee = block(...bend, 23);
    legShadows.set(knee, { index, weight: .5 });
    travel.set(knee,vector(seated.legs[index].root).sub(vector(legs[index].root)));
    legShadows.set(block(...paw, 24), { index, weight: 1 });
    if (!gear) continue;
    const boot = new T.Group();
    root.add(boot);
    boots.push(boot);
    const foot = put(parts.paw, ivory, paw, boot);
    foot.scale.set(.88, 1, .88);
    if (running) foot.rotation.x = side === 1 ? (front ? .48 : .92) : (front ? -.38 : .08);
    // The soft sole covers the loft pole and gives a flat contact patch.
    const sole = oval(dark, paw, [31, 7, 30], boot);
    sole.rotation.copy(foot.rotation);
    sole.translateY(-23);
  }
  const tucked: Point[] = [
    [0, 57, -160], [39, 40, -210], [133, 58, -224],
    [166, 146, -231], [210, 186, -228], [245, 175, -213],
  ];
  const tail: Point[] = [[0, middle + 16, -169], [0, middle + 40, -229],
    [-3, middle + 119, -259], [0, middle + 162, -291], [5, middle + 172, -327], [8, middle + 164, -352]];
  const tailPivot = new T.Group();
  root.add(tailPivot);
  tailPivot.position.set(...tail[0]);
  travel.set(tailPivot,vector(tucked[0]).sub(vector(tail[0])));
  const path = tail.map(p => vector(p).sub(vector(tail[0])));
  const curled = tucked.map(p => vector(p).sub(vector(tucked[0])));
  const side = width + 24;
  const wrapped = [
    new T.Vector3(0,0,0), new T.Vector3(0,50,-227), new T.Vector3(side*.53,30,-223),
    new T.Vector3(side*.94,25,-164), new T.Vector3(side,25,-86), new T.Vector3(side+8,31,-26),
  ];
  const {tube,tip} = curve(coat, 19, path.map(p => p.toArray()), tailPivot);
  // The tube runs root to tip in U. The round cap has its own spherical UVs.
  if (style.pattern === 'tabby' || style.pattern === 'calico') {
    tip.material = paint(style.pattern === 'tabby'
      ? '#'+new T.Color(fur).multiply(new T.Color(.49,.31,.24)).getHexString() : '#373239');
  }
  let tailShape = tube.geometry as T.TubeGeometry;
  let plume: ReturnType<typeof tailPlume> | undefined;
  let plumeMesh: T.Mesh | undefined;
  let plumeSize = 0;
  let lastCurl = 0;
  function curlTail(fold: number, loaf: number, sink: number) {
    const key = fold-loaf;
    if (lastCurl === key) return;
    const base = tail[0][1]-sink;
    const points = path.map((p,i) => {
      const q = p.clone().lerp(curled[i],fold);
      // Swing the tip out behind the rump while the base turns.
      q.z -= 55 * 4*fold*(1-fold) * i/(path.length-1);
      if (loaf && i) {
        const target = wrapped[i];
        q.lerp(new T.Vector3(target.x,target.y-base,target.z-tail[0][2]),loaf);
        // Sweep around the rump before bringing the tip forward.
        q.x += side*.52*4*loaf*(1-loaf)*i/(path.length-1);
      }
      return q;
    });
    const shape = new T.TubeGeometry(new T.CatmullRomCurve3(points),48,19,28);
    for (const key of ['position','normal']) {
      const attribute = tube.geometry.getAttribute(key);
      attribute.array.set(shape.getAttribute(key).array);
      attribute.needsUpdate = true;
    }
    tip.position.copy(points[points.length-1]);
    tube.geometry.computeBoundingSphere();
    tailShape = shape;
    if (plumeSize) plume!.fit(shape,plumeSize);
    lastCurl = key;
  }
  const pupils: { pivot: T.Group; eye: T.Group; ear: T.Mesh; iris: T.Mesh; glint: T.Mesh; fleck: T.Mesh; side: number; lids: T.ShaderMaterial[] }[] = [];
  const forward = new T.Vector3(0, 0, 1);
  travel.set(block(...tail[1],20), vector(tucked[1]).sub(vector(tail[1])));

  const face = new T.Group();
  root.add(face);
  travel.set(face,faceTravel);
  face.position.set(...faceOrigin);
  face.rotation.set(-.15, .19, 0, 'YXZ');
  let mane: T.Mesh | undefined;
  let chest: ReturnType<typeof furContact> | undefined;
  let chinLow = false;
  let fullness = 0;
  let tuftSize = 0, length = 0;
  let tuftPaint: T.Material | undefined;
  let fluff: ReturnType<typeof bodyFur> | undefined;
  let furMesh: T.Mesh | undefined;
  const clamp = (n: number) => T.MathUtils.clamp(n,0,1);
  function adjustCoat(next: Omit<Coat,'pattern'|'features'>) {
    vary(next);
    if (next.tufts !== undefined && next.tufts !== tuftSize) {
      tuftSize = clamp(next.tufts);
      for (const {ear} of pupils) {
        const previous = ear.getObjectByName('Ear tufts') as T.Mesh | undefined;
        if (previous) {
          previous.geometry.dispose();
          ear.remove(previous);
        }
        if (tuftSize) {
          const tuft = new T.Mesh(earTufts(tuftSize,gear),tuftPaint ??= paint(fur,0,.045));
          tuft.name = 'Ear tufts';
          ear.add(tuft);
        }
      }
    }
    if (next.plume !== undefined && next.plume !== plumeSize) {
      plumeSize = clamp(next.plume);
      if (!plume) {
        plume = tailPlume();
        plumeMesh = put(plume.geometry,coat,[0,0,0],tailPivot);
        plumeMesh.name = 'Plume';
      }
      plumeMesh!.visible = plumeSize>0;
      if (plumeSize) {
        plume.fit(tailShape,plumeSize);
        plume.settle(tailPivot,lastCurl!==0);
      }
    }
    if (!gear && next.length !== undefined && next.length !== length) {
      length = clamp(next.length);
      if (!fluff) {
        fluff = bodyFur(surface.geometry,width,height);
        furMesh = new T.Mesh(fluff.geometry,surface.material);
        furMesh.name = 'Body fur';
        surface.add(furMesh);
      }
      furMesh!.visible = length>0;
      if (length) {
        fluff.fit(length,true);
        fluff.fit(length);
      }
    }
    if (next.mane === undefined || next.mane === fullness) return;
    fullness = clamp(next.mane);
    if (!mane) {
      mane = put(ruff(fullness, gear, salem), paint(fur, 0, salem ? .026 : .054), [0,0,0], face);
      mane.name = 'Mane';
    } else {
      mane.visible = fullness > 0;
      if (mane.visible) {
        mane.geometry.dispose();
        mane.geometry = ruff(fullness, gear, salem);
      }
    }
    if (salem && !gear && fullness) {
      chest = furContact(mane.geometry);
      chest.settle(face,chinLow);
    }
  }
  const smile = new T.Group();
  face.add(smile);
  const cheeks: T.Mesh[] = [];
  // A shallow central groove on the rounded tip, fading into the root.
  const tongueShape = ball.clone();
  const points = tongueShape.attributes.position;
  for (let i=0;i<points.count;i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    points.setZ(i,z-.13*Math.exp(-32*x*x)*Math.max(0,z)*T.MathUtils.smoothstep(y,-.55,.55));
  }
  tongueShape.computeVertexNormals();
  const tongue = put(tongueShape,paint('#ff8498',0,.095),[0,0,0],face);
  tongue.name = 'tongue';
  tongue.visible = false;
  // A bead clinging to the outside of the right eye, with its own catchlight.
  const tear = new T.Group();
  tear.name = 'tear';
  tear.visible = false;
  face.add(tear);
  oval(paint('#83cef1',0,.35),[0,-4,0],[7,10,6],tear);
  oval(ivory,[-2,-3,5],[1.6,2.5,1.3],tear);
  const faceBlock = (point: Point, r: number) => {
    const p = vector(point).applyQuaternion(face.quaternion).add(face.position);
    travel.set(block(p.x, p.y, p.z, r),faceTravel);
  };
  travel.set(block(...faceOrigin, 96),faceTravel);
  for (const s of [-1, 1]) {
    const ear = put(parts.ear, paint(fur, 3, .023), [57*s, 56, 10], face);
    // Leave room inside the glass as the sleepy ears turn outward.
    ear.scale.set(s * (salem && !gear ? 1 : .84), gear ? .76 : salem ? 1.13 : felix ? .98 : .85, .81);
    ear.rotation.y = s * .13;
    faceBlock([59*s, 89, 1], 25);
    const eye: Point = [56*s, 13, 90];
    const globe = new T.Group();
    globe.position.set(...eye);
    face.add(globe);
    const lids = [paint(eyes?.[s < 0 ? 0 : 1] ?? '#fffaf1',4,.12),paint('#181519',5,.035),paint('#fffaf1',5,.12)];
    lids[0].uniforms.fur.value.set(fur);
    oval(lids[0], [0,0,0], [33, 34, 33], globe);
    faceBlock(eye, 33);
    const pivot = new T.Group();
    pivot.quaternion.setFromUnitVectors(forward, gaze(0, s, 0));
    globe.add(pivot);
    const iris = oval(lids[1], [0, 0, 32], [10.2, 10.4, 4.3], pivot);
    const glint = oval(lids[2], [0, 3, 35.7], [1.25, 1.25, 1.25], pivot);
    const fleck = oval(lids[2], [0,0,0], [1,1,1], pivot);
    fleck.visible = false;
    pupils.push({ pivot, eye: globe, ear, iris, glint, fleck, side: s, lids });
    if (muzzle) {
      const cheek = oval(ivory, [13*s, -26, 99], [18, 19, 13], face);
      cheek.rotation.z = s*.36;
      cheeks.push(cheek);
      faceBlock([13*s, -24, 99], 16);
    } else {
      curve(mouthInk, 2.1, [[0, -18, 105], [0, -27, 103], [9*s, -33, 100], [17*s, -30, 100]], smile);
    }
    for (const j of felix || mezi ? [0, 1, 2] : [0, 1]) {
      if (felix || mezi) {
        curve(wire,1.25,[[32*s,-24-6*j,87],[65*s,-22-11*j,106],[(gear ? 93 : 117-3*j)*s,-16-22*j,gear ? 91 : 100]],face);
        if (j < 2) curve(wire,1,[[32*s,54,77],[(43+12*j)*s,80-12*j,91],[(66+15*j)*s,97-20*j,84]],face);
        continue;
      }
      if (salem) {
        curve(wire,1.25,[[31*s,-26-7*j,86],[60*s,-26-10*j,107],[(gear ? 90 : 108)*s,-31-22*j,101]],face);
      } else {
        curve(wire, muzzle ? 1.55 : 2.35, [[36*s, -25-8*j, 85], [54*s, -25-13*j, 100], [84*s, -27-22*j, 109]], face);
      }
      if (muzzle) curve(wire, 1.25, [[(29+j*10)*s, 56, 90-6*j], [(40+15*j)*s, 80-12*j, 100], [(60+15*j)*s, 97-19*j, 98]], face);
    }
  }
  adjustCoat(style);
  const nose = new T.Shape();
  nose.moveTo(-12, 4);
  nose.bezierCurveTo(-12, 12, 12, 12, 12, 4);
  nose.bezierCurveTo(12, 1, 4, -8, 0, -8);
  nose.bezierCurveTo(-4, -8, -12, 1, -12, 4);
  const snout = put(new T.ExtrudeGeometry(nose, { depth: 3, bevelSegments: 6, bevelThickness: 4, bevelSize: 1 }),
    felix ? paint('#231d21',0,.18) : mezi ? paint('#f19198') :
    salem ? paint('#36282a',0,.17) : muzzle || darkFace ? paint('#ed91a1') : ink, [0, -15, muzzle ? 109 : 103], face);
  snout.scale.setScalar(.9);
  faceBlock([0, -15, 105], 10);

  function expressionPose(open: number, tip: number, mood: ReturnType<typeof expressionAt>) {
    const uniforms = (surface.material as T.ShaderMaterial).uniforms;
    uniforms.yawn.value = open;
    const {grin,round,scowl,blep,alarm,smirk,pout,fang} = mood;
    uniforms.mouth.value.set(grin,round,scowl,muzzle ? 1 : 0);
    uniforms.corners.value.set(alarm,smirk,pout,fang);
    tear.visible = mood.tear>0;
    tear.position.set(77,-4-5*mood.tear,105);
    tear.scale.setScalar(mood.tear);
    const lift = Math.max(open,grin,round,scowl,alarm,smirk,pout,fang);
    if (lift) uniforms.toFace.value.compose(face.position,face.quaternion,face.scale).invert();
    snout.position.y = -15+4*lift;
    for (const cheek of cheeks) {
      cheek.position.y = -26+6*lift;
      cheek.scale.y = 19-4*lift;
    }
    smile.position.y = 4*lift;
    smile.visible = !(scowl || alarm || smirk || pout || fang);
    tongue.visible = tip > 0 || blep > 0;
    tongue.rotation.z = .28*blep;
    if (blep) {
      tongue.position.set(6+5*blep,-32-13*blep,95);
      tongue.rotation.x = .24;
      tongue.scale.set(8*blep,15*blep,9*blep);
    } else if (tip) {
      // Keep the root inside even the slim, stretched chin.
      tongue.position.set(0,-44-16*tip,76+8*tip);
      tongue.rotation.x = .35-.38*tip;
      tongue.scale.set(12*tip,15*tip,11*tip);
    }
  }

  if (gear) {
    helmet = new T.Group();
    helmet.position.copy(face.position);
    helmet.position.y += 16;
    helmet.position.z += 29;
    helmet.rotation.x = -.42;
    const helmetTravel = faceTravel.clone().add(new T.Vector3(0,13,-17));
    travel.set(helmet,helmetTravel);
    helmet.scale.setScalar(.92 + Math.max(0, girth-1)*.27);
    root.add(helmet);
    put(parts.visor, glass, [0, 0, 0], helmet);
    // Gasket occupies the gap between the glass rim and the coat.
    put(new T.RingGeometry(87, 123, 128), dark, [0, 0, -111], helmet);
    put(new T.RingGeometry(87, 119, 128), dark, [0, 0, -119], helmet).rotation.y = Math.PI;
    for (const s of [-1, 1]) {
      const contact = new T.Vector3(s*103, 0, -110).applyQuaternion(helmet.quaternion).add(helmet.position);
      const folded = new T.Vector3(s*103,0,-110).applyAxisAngle(new T.Vector3(1,0,0),-.71);
      travel.set(block(contact.x,contact.y,contact.z,26), folded.add(helmet.position).add(helmetTravel).sub(contact));
    }
    for (const [z, r, t, m] of [[-108, 124, 12, metal], [-118, 117, 10, dark], [-101, 131, 4, dark]] as const) {
      put(new T.TorusGeometry(r, t, 36, 128), m, [0, 0, z], helmet);
    }
    const packStart = root.children.length;
    const shadowStart = blockers().length;
    const belt = put(new T.TorusGeometry(1, .055, 24, 128), orange, [0, middle, -58]);
    strap = belt;
    belt.scale.set(width+2, height+2, 228);
    const pack = middle + height + 42;
    for (const s of [-1, 1]) {
      const side = width+8;
      block(s*width*.9, middle+height*.41, -58, 23);
      const tank: Point = [s*42, pack, -82];
      put(parts.tank, orange, tank).rotation.x = Math.PI / 2;
      oval(orange, [s*42, pack, -12], [38, 38, 14]);
      block(...tank, 43);
      for (const [z, r, len, m] of [[-171, 34, 23, metal], [-187, 30, 11, dark], [-197, 32, 12, metal]] as const) {
        const nozzle = new T.CylinderGeometry(r, r, len, 64);
        put(nozzle, m, [s*42, pack, z]).rotation.x = Math.PI/2;
        put(new T.TorusGeometry(r-3, 3, 12, 64), m, [s*42, pack, z-len/2+1]);
      }
      box(metal, [s*83, pack, -89], [8, 32, 51], 4);
      for (const dz of [-81, -97]) box(dark, [s*87, pack, dz], [5, 17, 9], 2);
      for (const offset of [-1, 1]) {
        curve(metal, 7, [[s*49, pack-28, -58+offset*46], [s*width*.79, middle+height*.74, -58+offset*42],
          [s*width*.96, middle+height*.49, -58+offset*23], [s*side, middle+height*.41, -58]]);
      }
      box(orange, [s*side, middle+height*.3, -58], [16, 38, 23], 6);
      box(metal, [s*(side+6), middle+8, -58], [13, 30, 34], 5);
      box(dark, [s*(side+13), middle+8, -58], [3, 15, 18], 1.5);
      box(orange, [s*(side+15), middle+8, -58], [2, 10, 14], 1);
    }
    for (const o of root.children.slice(packStart)) packParts.add(o);
    for (const b of blockers().slice(shadowStart)) packParts.add(b);
  }
  root.scale.setScalar(size);
  // Keep the rigid fittings in the same moving frame as the upper skin.
  const fittings = root.children.filter(o => o !== surface && !boots.includes(o as T.Group))
    .map(o => ({ o, position: o.position.clone(), rotation: o.quaternion.clone() }));
  const lights = blockers().map(b => ({ b, rest: new T.Vector3(b.x, b.y, b.z), leg: legShadows.get(b) }));
  const pivot = new T.Vector3(0, middle, 0);
  const motion = new T.Matrix4();
  const rotation = new T.Quaternion();
  const point = new T.Vector3();
  const axis = new T.Vector3(1,0,0);
  const belt = new T.Vector3();
  const extendedPoint = new T.Vector3();
  function fit(o: T.Object3D | T.Vector4, rest: T.Vector3, fold: number, sink: number, stretch: number) {
    point.copy(rest);
    if (stretch) {
      point.lerp(stretchPoint(extendedPoint.copy(rest),middle,gear),stretch);
      point.y -= sink;
      return point;
    }
    if (packParts.has(o)) return point.sub(beltCentre).applyAxisAngle(axis,-seatAngle*fold).add(belt);
    point.y -= sink;
    const delta = travel.get(o);
    if (delta) point.addScaledVector(delta,fold);
    // The smallest helmet rim passes close to the sleeve at half tuck.
    if (o === helmet) point.y += 16 * fold * (1-fold) * Math.max(0,(1-girth)*5);
    return point;
  }
  function prepareSeat() {
    return seatSkin ??= bindSeat(surface.geometry, skin(body,girth,false,gear,'sit'), middle,gear);
  }
  function pose(phase: number | null, wobble = 1, eyes = .75, gait: Gait = 'walk', seat = 0, wake = false,
    reaction: Reaction = { emotion: 'neutral', seconds: 0 },
    paws?: readonly { y: number; z: number; flexion?: number; toe?: number; support?: number }[],
    floor?: (x: number, z: number) => number) {
    const sample = { walk: walkFrame, run: runFrame, jump: jumpFrame, idle: idleFrame }[gait];
    root.updateWorldMatrix(true, false);
    toCat.copy(root.matrixWorld).invert();
    const frame: Frame | null = phase === null || running ? null : sample(phase, girth, wobble, gear);
    if (seat < 0) reaction = {emotion:'neutral',seconds:0};
    if (frame && gait === 'idle') reactBody(frame,seat ? {emotion:reaction.emotion, seconds:reaction.seconds} : reaction);
    // External paw offsets in rest units, ordered +X fore/hind then -X fore/hind.
    if (frame && paws && !seat) {
      paws.forEach(({y,z}, i) => frame.offsets[i].set(0,y,z));
      if (paws.some(p => p.flexion !== undefined)) {
        // Equal upper and lower links. Soften extreme bends where a thick
        // foreleg or haunch would otherwise fold through the belly.
        frame.bends = legs.map(({root, paw}, i) => {
          const span = Math.max(0, root[1] - paw[1] - frame.offsets[i].y);
          const angle = T.MathUtils.clamp(paws[i]?.flexion ?? 0, -1.6, 1.6);
          return 24 * Math.tanh(span * Math.tan(angle / 2) / 48);
        });
      }
      frame.ankle = legs.map((_, i) => T.MathUtils.clamp(paws[i]?.toe ?? 0, -.45, .45));
      if (!gear && paws.some(p => p.toe !== undefined)) {
        // Measure lift before adding terrain height. Release around the ankle
        // in swing, even if a rising bank is immediately below the toes.
        frame.padLoad = paws.map(({y, support = 1}) => support * (1 - T.MathUtils.smoothstep(y, 0, 20)));
      }
    }
    if (floor && frame && !seat) fitPaws(frame, legs, floor, gear);
    const sitting = frame && gait === 'idle' && seat > 0 ? sitMotion(seat,girth,wobble,frame) : null;
    const loaf = frame && gait === 'idle' && seat < 0 ? loafMotion(-seat,phase!,girth,gear,wobble,frame,wake) : null;
    const stretch = loaf?.stretch ?? 0;
    const sink = loaf?.sink ?? 0;
    const fold = sitting?.fold ?? 0;
    belt.lerpVectors(beltCentre,seatBelt,fold);
    belt.y -= sink;
    if (strap) strap.scale.y = (height+2) * (1-.28*fold*(1-fold));
    motion.identity();
    rotation.identity();
    if (frame) {
      rotation.setFromEuler(new T.Euler(frame.pitch, frame.yaw, frame.roll, 'YXZ'));
      motion.makeRotationFromQuaternion(rotation);
      motion.setPosition(point.copy(pivot).applyQuaternion(rotation).negate().add(pivot).add(frame.shift));
    }
    if (frame && loaf) {
      loafSkin ??= bindLoaf(surface.geometry,middle,gear ? null : skin(body,girth,false,false,'loaf'));
      if (wake) extended ??= skin(body,girth,false,gear,'stretch');
      loafSkin(frame,motion,loaf,extended);
    } else if (frame && sitting) {
      prepareSeat()(frame,motion,sitting);
    } else {
      surface.geometry.setAttribute('coatPosition',surface.geometry.getAttribute('rest'));
      deform(frame, motion, gait);
    }
    curlTail(fold,loaf?.fold ?? 0,sink);
    if (length) fluff!.fit(length);
    for (const { o, position, rotation: rest } of fittings) {
      o.position.copy(fit(o,position,fold,sink,stretch)).applyMatrix4(motion);
      o.quaternion.copy(rest);
      if (stretch) o.rotateOnWorldAxis(axis,bow(gear)*stretch);
      if (packParts.has(o)) o.rotateOnWorldAxis(axis,-seatAngle*fold);
      if (o === helmet) o.rotateX(-.29*fold);
      o.quaternion.premultiply(rotation);
    }
    if (frame) {
      tailPivot.rotateY(frame.tailYaw * (1-.55*fold));
      tailPivot.rotateX(frame.tailPitch);
    }
    if (plumeSize) plume!.settle(tailPivot,lastCurl!==0);
    chinLow = !!loaf;
    if (fullness) chest?.settle(face,chinLow);
    expressionPose(loaf?.yawn ?? 0,loaf?.tongue ?? 0,expressionAt(reaction,1));
    for (const { pivot, side, ear, eye, iris, glint, fleck, lids } of pupils) {
      const mood = expressionAt(reaction,side);
      const active = reaction.emotion !== 'neutral';
      const idle = frame && gait === 'idle' ? expression(phase!,side) : null;
      const sleepy = Math.max(loaf?.sleepy ?? 0,loaf?.yawn ?? 0);
      const earTurn = active ? mood.ear : (idle?.ear ?? 0)*(1-.77*sleepy)+.43*sleepy;
      // A flattened ear sweeps across the narrowest part of the dome.
      if (gear) ear.scale.y = .76-.04*T.MathUtils.smoothstep(earTurn,.6,1.4);
      ear.rotation.set(-.12*earTurn, side*.13, -side*(.32*earTurn + (mezi && !gear ? .22 : 0)));
      const up = new T.Vector3(0,1,0).applyQuaternion(face.quaternion);
      const outward = new T.Vector3(side,0,0).applyQuaternion(face.quaternion);
      const centre = point.copy(eye.position).applyQuaternion(face.quaternion).add(face.position);
      for (const m of lids) {
        m.uniforms.blink.value = Math.max(active ? mood.joy : idle?.blink ?? 0,loaf?.blink ?? 0);
        m.uniforms.expression.value.set(mood.joy,mood.scowl,mood.upper,mood.lower);
        m.uniforms.slope.value = mood.slope;
        m.uniforms.outward.value.set(outward.x,outward.y,outward.z,-outward.dot(centre));
        m.uniforms.sleepy.value = sleepy;
        m.uniforms.lid.value.set(up.x,up.y,up.z,-up.dot(centre));
      }
      const direction = gaze(phase ?? 0, side, frame ? eyes*(1-(loaf?.fold ?? 0)) : 0, gait);
      if (active) {
        const jitter = reaction.emotion === 'excited' ? .45 : .08;
        direction.set(mood.x+jitter*(direction.x-.52*side),mood.y+jitter*(direction.y-.08),.85).normalize();
      }
      if (lids[0].uniforms.gaze) {
        // Bring the resting gaze forward while preserving deliberate looks.
        if (!active) direction.setX(direction.x-.36*side).normalize();
        lids[0].uniforms.gaze.value.copy(direction);
      }
      pivot.quaternion.setFromUnitVectors(forward,direction);
      // Sink the larger pupil into the globe, keeping both catchlights on its cap.
      const r = mood.pupil, shine = mood.sparkle;
      const depth = Math.max(1.9,4.3+7*(r-1));
      iris.scale.set(10.2*r*(1-.45*mood.scowl),10.4*r,depth);
      if (lids[0].uniforms.gaze) {
        iris.scale.x *= .95+.05*T.MathUtils.smoothstep(r,1,1.7);
        iris.scale.y = Math.min(26,15.8*r);
      }
      iris.position.z = 36.3-depth;
      glint.position.set(-4*r*shine,3*r-5*mood.scowl-.14*mood.upper,35.7-.14*depth*shine);
      glint.scale.setScalar(1.25+4*shine);
      if (lids[0].uniforms.gaze) glint.scale.setScalar(2.45+3*shine);
      fleck.visible = shine > 0;
      fleck.position.set(4*r,-3*r,36-.13*depth);
      fleck.scale.setScalar(2.5*shine);
    }
    for (const [i, boot] of boots.entries()) {
      boot.rotation.set(frame?.ankle[i] ?? 0, 0, Math.atan(frame?.pads?.[i].dx ?? 0));
      point.set(...legs[i].paw);
      boot.position.copy(point).applyQuaternion(boot.quaternion).negate().add(point);
      if (frame) boot.position.add(frame.offsets[i]);
    }
    for (const { b, rest, leg } of lights) {
      fit(b,rest,fold,sink,stretch).applyMatrix4(motion);
      if (leg && frame) point.lerp(rest, leg.weight).addScaledVector(frame.offsets[leg.index], leg.weight);
      b.set(point.x, point.y, point.z, b.w);
    }
    return frame;
  }
  return Object.assign(root, { pose, prepareSeat, adjustCoat });
}
