import {
  BoxGeometry, Color, ConeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4,
  Vector3, type PerspectiveCamera,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { dot, screenCoordinate, uniform, vec2 } from 'three/tsl';
import { localRiver, crossings } from './crossings';
import type { BakedHeights, LocalGrade, Vec3 } from 'triangular-engine/lod-surface/core';
import { coverage, miniatureScale, miniatureSizes, sizes, village, type DetailMode, type Feature } from './valley-layout';
import { pigment, ValleyFloor } from './valley-floor';
import { RADIUS } from './inlet';

export function pitchedRoof() {
  const shape = new BoxGeometry();
  const p = shape.attributes['position'];
  for (let i=0; i<p.count; i++) if (p.getY(i)>0) p.setX(i, p.getX(i)*0.025);
  shape.computeVertexNormals();
  return shape;
}

export type Shape = 'box' | 'roof' | 'crown' | 'cone' | 'stone';
export interface Part { matrix: Matrix4; color: Color }

export function partsOf(f: Feature, parts: Map<Shape,Part[]>) {
  const { x,z,modelScale:k=1 } = f;
  const w=f.width/k, d=f.depth/k, h=f.height/k;
  const paint = pigment(f);
  const part = (shape: Shape, dx: number, y: number, dz: number, a: number, b: number, c: number,
    tint: string, brightness = 1) => {
    if (!parts.has(shape)) parts.set(shape,[]);
    parts.get(shape)!.push({ matrix: new Matrix4().makeScale(a*k,b*k,c*k).setPosition(x+dx*k,(y+b/2)*k,z+dz*k),
      color: new Color(tint).multiplyScalar(brightness) });
  };
  if (f.kind === 'bridge') {
    // A gently crowned timber deck with stone footings and paired rails.
    const deck = (dx:number,y:number,dz:number,a:number,b:number,c:number,tint:string) => {
      const transform = new Matrix4().makeRotationY(-f.bearing!);
      const center = new Vector3(dx,y+b/2,dz).applyMatrix4(transform);
      if (!parts.has('box')) parts.set('box',[]);
      parts.get('box')!.push({matrix:transform.scale(new Vector3(a,b,c)).setPosition(center.x+x,center.y,center.z+z),
        color:new Color(tint)});
    };
    const count = Math.ceil(w/1.1);
    const rise = (s:number) => 0.16+2.12*(1-4*s*s);
    for (let i=0;i<count;i++) {
      const t = (i+0.5)/count-0.5;
      deck(w*t,rise(t)-0.67,0,w/count+0.025,0.67,d,i%3?'#bc783e':'#da9750');
    }
    for (const side of [-1,1]) {
      const edge = side*(d/2-0.5);
      for (let i=-3;i<=3;i++) {
        const s = i/6;
        deck(w*s,-0.2,edge,0.66,rise(s)+1.98,0.66,'#663d29');
        deck(w*s,rise(s)+1.78,edge,0.79,0.31,0.79,'#efb652');
        if (i<3) deck(w*(s+1/12),rise(s+1/12)+1.08,edge,w/6+0.13,0.44,0.42,'#985029');
      }
      deck(side*(w/2-2.3),-0.36,0,3.6,1.02,d+0.6,'#786655');
      for (const end of [-1,1]) {
        deck(end*(w/2-3),-0.3,edge,1.84,1.98,1.75,'#988368');
        deck(end*(w/2-3),1.68,edge,2.1,0.42,1.96,'#d0bc8c');
      }
    }
  } else if (f.kind === 'rock') {
    part('stone',0,-h*0.23,0,w,h,d,paint);
  } else if (f.kind === 'tree' || f.kind === 'pine') {
    part('box',0,-0.3,0,w*0.1,h*0.64,w*0.1,'#604330');
    if (f.kind === 'pine') {
      for (let i=0; i<3; i++) {
        const a = w * (1-i*0.19);
        part('cone',0,h*(0.17+i*0.19),0,a,h*0.46,a,paint,0.74+i*0.25);
      }
    } else {
      part('crown',-w*0.19,h*0.32,0,w*0.7,h*0.53,d*0.86,paint);
      part('crown',w*0.18,h*0.25,d*(f.tone-0.5)*0.53,w*0.7,h*0.56,d*0.76,paint,0.8);
      part('crown',0,h*0.56,0,w*0.76,h*0.46,d*0.74,paint,1.24);
    }
  } else {
    const hall = f.kind === 'hall';
    const front = Math.sign((f.streetX ?? 0)-x);
    const eave = w*0.39;
    part('box',0,-0.3,0,w,h+0.3,d,hall?'#eac58c':f.tone>0.45?'#ffdfaa':'#edc287');
    part('box',0,-0.3,0,w+0.32,0.98,d+0.32,'#756353');
    part('box',0,h-0.35,0,w+0.8,0.32,d+0.8,'#653f30');
    part('roof',0,h-0.05,0,w+1.15,eave,d+1.15,paint);
    part('box',0,h+eave-0.14,0,0.46,0.31,d+1.25,hall?'#efa645':'#813e2c');
    part('box',front*w/2,0,0,0.4,hall?4:2.4,hall?3:1.55,'#492b20');
    for (const s of [-1,1]) {
      for (let i=0; i<(hall?4:1); i++) {
        part('box',front*w/2,h*0.39,s*(d*0.3+i*0.94),0.23,h*0.34,0.79,'#304143');
      }
      part('box',s*w*0.23,h*0.37,0.5*d,1.08,h*0.36,0.22,'#3c4242');
      for (const j of [-1,1]) part('box',s*w*0.48,0,j*d*0.48,0.47,h,0.51,'#764931');
    }
    // Standing seams and a projecting lintel catch the light on the street.
    part('box',front*(w/2+0.19),hall?4:2.35,0,0.74,0.23,hall?3.8:1.96,'#9d5a32');
    for (let n=1; n<=4; n++) {
      const t = n/5;
      part('box',0,h+eave*t-0.08,0,(w+1.15)*(1-0.97*t)+0.22,0.12,d+1.17,paint,0.77);
    }
    if (hall) {
      for (let i=-3; i<=3; i++) {
        if (i) part('box',front*(w/2+0.44),0,i*3,0.79,h,0.72,'#f7dca6');
      }
      if (f.landmark==='market') {
        // A low, open arcade under a striped canopy.
        for (let i=-4;i<=4;i++) {
          part('box',front*(w/2+1.2),4.4,2*i,3,0.55,2,i%2?'#ffdf95':paint);
          if (i%2===0) part('box',front*(w/2+2.5),0,2*i,0.31,4.4,0.31,'#653f30');
        }
        return;
      }
      if (f.landmark==='keep') {
        for (const end of [-1,1]) {
          const z = end*(d/2-3.4);
          part('box',0,h-1,z,7,9,7,'#d8b184');
          part('box',0,h+7,z,7.8,1.6,7.8,'#fbd297');
          part('roof',0,h+8.6,z,8,4,8,paint);
          for (const side of [-1,1]) part('box',side*3.5,h+4,z,0.3,2,1,'#392c2c');
        }
        return;
      }
      part('box',0,h+1,-5,5.7,6,5.7,'#efd19c');
      part('box',0,h+5,-5,6.1,1.45,6.1,'#354545');
      for (const s of [-1,1]) for (const j of [-1,1]) {
        part('box',s*2.89,h+4.9,-5+j*2.89,0.48,1.7,0.48,'#dbab65');
      }
      part('box',0,h+6.36,-5,6.42,0.24,6.42,'#efa645');
      part('cone',0,h+6.45,-5,9,6,9,paint);
      part('cone',0,h+12,-5,1.05,2.1,1.05,'#f8b544');
    } else {
      part('box',w*0.23,h,d*0.25,1,eave+0.4,1,'#93614a');
    }
  }
}

export class Valley extends Group {
  readonly bands;
  readonly unit;
  readonly costs: Record<string,number> = {};
  readonly batches: InstancedMesh[] = [];
  readonly shapes = { box: new BoxGeometry(), roof: pitchedRoof(), crown: new IcosahedronGeometry(0.55,1),
    cone: new ConeGeometry(0.5,1,8), stone: new IcosahedronGeometry(0.59,0) };
  readonly materials: MeshStandardNodeMaterial[] = [];
  instances = 0;

  constructor(readonly grade: LocalGrade, seed: number, sun: Vec3, readonly floor?: ValleyFloor, miniature = false,
    drainage?: { baked:BakedHeights; rivers:Uint8Array }) {
    super();
    this.unit = miniature ? miniatureScale : 1;
    this.scale.setScalar(this.unit);
    this.bands = (miniature ? miniatureSizes : sizes).map(size =>
      ({ size, opacity: uniform(0), group: new Group(), instances: 0 }));
    const up = new Vector3(...grade.direction);
    const east = new Vector3(...sun).projectOnPlane(up).normalize().negate().applyAxisAngle(up,-0.52);
    const south = east.clone().cross(up);
    this.position.copy(up).multiplyScalar(RADIUS + grade.heightM);
    this.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(east,up,south));
    if (!floor) return;
    floor.origin.value.copy(this.position);
    floor.east.value.copy(east);
    floor.south.value.copy(south);
    const start = performance.now();
    const district = drainage && crossings(seed,localRiver(drainage.baked,drainage.rivers,this.position,east,south));
    const features = district?.features ?? village(seed,miniature);
    if (district) {
      for (const kind of ['bridge','hall','house','pine','tree','rock']) {
        this.costs[kind] = features.filter(f=>f.kind===kind).length;
      }
      this.costs['fields'] = district.fields.length;
    }
    this.costs['features'] = features.length;
    const placed = performance.now();
    floor.paint(features,seed,new Vector3(...sun).applyQuaternion(this.quaternion.clone().invert()),district);
    const painted = performance.now();
    this.bands.forEach((band,i) => {
      const parts = new Map<Shape,Part[]>();
      for (const f of features) if (f.band === i) partsOf(f,parts);
      const mat = new MeshStandardNodeMaterial();
      // Complementary screen-door coverage keeps depth writes on during a handover.
      const noise = dot(screenCoordinate.xy.floor(),vec2(0.06711056,0.00583715)).fract().mul(52.982).fract();
      mat.maskNode = noise.lessThan(band.opacity);
      this.materials.push(mat);
      for (const [shape, list] of parts) {
        const batch = new InstancedMesh(this.shapes[shape],mat,list.length);
        list.forEach(({matrix,color},index) => {
          batch.setMatrixAt(index,matrix);
          batch.setColorAt(index,color);
        });
        band.instances += list.length;
        this.batches.push(batch);
        band.group.add(batch);
      }
      this.add(band.group);
    });
    Object.assign(this.costs,{ layoutMs: placed-start, tileMs: painted-placed, batchesMs: performance.now()-painted,
      textureBytes: floor.bytes, instanceBytes: this.batches.reduce((n,b) => n+b.count*76,0) });
  }

  update(camera: PerspectiveCamera, pixels: number, mode: DetailMode) {
    if (!this.floor) return;
    const distance = camera.position.distanceTo(this.position) / this.unit;
    const focal = pixels * camera.projectionMatrix.elements[5] / 2;
    this.floor.base.strength.value = Number(mode !== 'Terrain');
    this.instances = 0;
    this.bands.forEach((b,i) => {
      const size = b.size;
      const amount = mode === 'Auto' ? coverage(size,distance,focal) : Number(mode === 'Meshes');
      b.opacity.value = amount;
      b.group.visible = amount > 0;
      if (amount) this.instances += b.instances;
      const fade = Math.min(1,Math.max(0,(size*focal/distance-0.5)/1.5));
      this.floor!.marks[i].strength.value = mode === 'Paint' ? 1 : mode === 'Auto' ? (1-amount)*fade : 0;
    });
  }

  release() {
    this.removeFromParent();
    for (const batch of this.batches) batch.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const geo of Object.values(this.shapes)) geo.dispose();
  }
}
