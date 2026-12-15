import { Vector3 } from 'three';
import { domainPoint, type BakedHeights, type Vec3 } from 'triangular-engine/lod-surface/core';
import { clearance, localRiver, localSample, span, type District } from './crossings';
import { miniatureScale as unit, randomStream, type Feature } from './valley-layout';
import { RADIUS } from './inlet';

export interface Region extends District {
  origin:Vector3;
  east:Vector3;
  south:Vector3;
  height:(x:number,z:number)=>number;
}

export const position = (r:Region,x:number,z:number) =>
  r.origin.clone().addScaledVector(r.east,x*unit).addScaledVector(r.south,z*unit)
    .normalize().multiplyScalar(RADIUS+r.height(x,z));

/** A crossing is useful only when both banks can sustain a street and a hall.
 * Distances are in miniature units projected from the centre of the river. */
export function settle(river:District['river'], height:Region['height'], seed:number):District|undefined {
  // Most candidates lie along a branch, near a mouth or at a bend. Reject those
  // before sampling every point across the deck and both plot boundaries.
  for (const side of [-15,15]) for (const j of [0,-4,4]) if (river(side,j)>=0.26) return;
  const bridge = span(river,'crossing',0,0,0);
  if (!bridge || bridge.width>32) return;
  const rand = randomStream(seed);
  const dry = (x:number,z:number,w:number,d:number) => {
    const h = height(x,z);
    if (h<65 || river(x,z)>0.32) return;
    for (let i=-Math.ceil(w/2);i<=Math.ceil(w/2);i++) for (let j=-Math.ceil(d/2);j<=Math.ceil(d/2);j++) {
      const y = height(x+i,z+j);
      if (y<65 || Math.abs(y-h)>540 || river(x+i,z+j)>0.32) return false;
    }
    return true;
  };
  const features:Feature[] = [bridge], roads:District['roads'] = [[]], fields:District['fields'] = [];
  for (const s of [-1,1]) {
    const end = bridge.x+s*bridge.width/2;
    if (!dry(end,0,2,8) || Math.abs(height(end,0)-height(bridge.x,0))>630) return;
    const street = s*(49+rand()*13), bend = rand()*18-9;
    const hallX = street+s*15;
    for (const j of [0,-14,14]) {
      if (height(hallX,bend+j)<65 || river(hallX,bend+j)>0.32) return;
    }
    const road:District['roads'][number] = [[end,0], [end+s*6,0],[(end+street)/2,bend*0.32],
      [street-s*9,bend],[street,bend]];
    for (let i=1;i<road.length;i++) {
      const [x,z] = road[i-1], dx = road[i][0]-x, dz = road[i][1]-z;
      const length = Math.ceil(Math.hypot(dx,dz));
      for (let j=0;j<=length;j++) {
        const u = x+dx*j/length, v = z+dz*j/length;
        for (let k=-4;k<=4;k++) {
          const a = u-dz*k/Math.hypot(dx,dz), b = v+dx*k/Math.hypot(dx,dz);
          if (river(a,b)>0.32 || height(a,b)<65) return;
        }
      }
    }
    roads[0].push(...(s<0?road.reverse():road));
    const style = (['market','spire','keep'] as const)[Math.floor(rand()*3)];
    const lot = (front:number,x:number,z:number,k:number,hall=false) => {
      const width = (hall?12:7.2)*k, depth = (hall?(style==='market'?18:21):8.4)*k;
      if (features.some(f=>Math.abs(x-f.x)<(width+f.width)/2+1.7 && Math.abs(z-f.z)<(depth+f.depth)/2+1.7)) return false;
      if (!dry(x,z,width+2,depth+2) || !dry((front+x)/2,z,Math.abs(front-x),3)) return false;
      features.push({ id:'lot-'+features.length,kind:hall?'hall':'house',x,z,width,depth,modelScale:k,
        landmark:hall?style:undefined,streetX:front,tone:hall?(s+1)/2:rand(),
        height:(hall?(style==='market'?5.4:7.3):3.9+rand()*2.4)*k,band:hall?5:3 });
      return true;
    };
    if (!lot(street,hallX,bend,1.28+rand()*0.33,true)) return;
    const lane:District['roads'][number] = [[street,bend]];
    const before = features.length;
    const busy = rand()<0.48;
    for (const dir of [-1,1]) {
      // Each arm grows independently. A failed lot can leave a gap in the frontage.
      const length = 1+Number(busy || rand()<0.62)+Number(busy && rand()<0.65);
      const drift = rand()*6-3;
      let offset = 0, last = street, prev = bend;
      for (let i=0;i<length;i++) {
        offset += 13+rand()*3;
        const z = bend+dir*offset, x = street+drift*i+(rand()-0.5)*2;
        if (!dry((last+x)/2,(prev+z)/2,6+Math.abs(x-last),Math.abs(z-prev)+6)) break;
        const inner = lot(x,x-s*(9.5+rand()*3),z,0.94+rand()*0.39);
        const outer = i>0 && (busy || rand()<0.57) && lot(x,x+s*(10+rand()*3),z,1+rand()*0.29);
        if (!inner && !outer) break;
        lane[dir<0?'unshift':'push']([x,z]);
        last=x;
        prev=z;
      }
    }
    if (features.length-before<2) return;
    roads.push(lane);
    for (const dir of [-1,1]) {
      if (rand()<0.21) continue;
      const row = 21+rand()*6;
      for (const i of [0,1]) for (let j=0;j<(busy?2:3);j++) {
        const x = street-s*(27+13*i), z = bend+dir*(row+13*j);
        if (rand()<0.18 || height(x,z)>1150 || !dry(x,z,13,13)) continue;
        if (features.some(f=>Math.abs(x-f.x)<f.width/2+7 && Math.abs(z-f.z)<f.depth/2+7)) continue;
        fields.push([x,z,12,12]);
      }
    }
  }
  return {river,features,roads,fields};
}

export function settlements(baked:BakedHeights, rivers:Uint8Array, seed:number, sun:Vector3, count:number) {
  const {side,layout,texels} = baked, rand = randomStream(seed+871);
  const sites:Region[] = [], point:Vec3 = [0,0,0], normal:Vec3 = [0,0,0];
  const candidates:number[] = [];
  for (let k=0;k<rivers.length;k+=3) {
    if (rivers[k]<195 || texels[k]<55 || texels[k]>1450) continue;
    const j = Math.floor(rand()*(candidates.length+1));
    candidates.push(k);
    candidates[candidates.length-1] = candidates[j];
    candidates[j] = k;
  }
  for (const k of candidates) {
    if (sites.length>=count) break;
    domainPoint(layout,Math.floor(k/side/side),k%side/(side-1),Math.floor(k/side)%side/(side-1),point,normal);
    const up = new Vector3(...normal);
    if (Math.abs(up.y)>0.82 || (!sites.length && up.dot(sun)<0.68)) continue;
    const origin = up.clone().multiplyScalar(RADIUS);
    if (sites.some(r=>r.origin.distanceToSquared(origin)<(194*unit)**2)) continue;
    const east = new Vector3(0,1,0).cross(up).normalize(), south = east.clone().cross(up);
    const sample = localRiver(baked,rivers,origin,east,south);
    // Estimate the river tangent from the wettest diameter, then try two alternate bearings.
    let angle = 0, best = -1;
    for (let n=0;n<12;n++) {
      const a = Math.PI*n/12;
      let wet = 0;
      for (const t of [-9,-5,-3,3,5,9]) wet += sample(-t*Math.sin(a),t*Math.cos(a));
      if (wet>best) { best=wet; angle=a; }
    }
    for (const offset of [0,0.39,-0.39]) {
      const x = east.clone().applyAxisAngle(up,-angle-offset), z = x.clone().cross(up);
      const river = localRiver(baked,rivers,origin,x,z), height = localSample(baked,texels,origin,x,z);
      const plan = settle(river,height,seed^k);
      if (plan) {
        sites.push({...plan,origin,east:x,south:z,height});
        break;
      }
    }
  }
  return sites;
}

function cleared(r:Region,p:Vector3) {
  const q = p.clone().sub(r.origin);
  const x = q.dot(r.east)/unit, z = q.dot(r.south)/unit;
  return r.roads.some(road=>clearance(x,z,road)<9) ||
    r.fields.some(([a,b])=>Math.abs(x-a)<12 && Math.abs(z-b)<12) ||
    r.features.some(f=>Math.abs(x-f.x)<f.width/2+7 && Math.abs(z-f.z)<f.depth/2+7);
}

/** Jitter an equal-area spiral, then carve out waterways, steep uplands and town lots.
 * The low-density sample is nested inside the high-density one. */
export function woodland(baked:BakedHeights, rivers:Uint8Array, seed:number, sites:Region[], density:number,
  add:(p:Vector3,tree:Feature)=>void) {
  if (!density) return;
  const up = new Vector3(), zero = new Vector3();
  const height = localSample(baked,baked.texels,up,zero,zero), river = localRiver(baked,rivers,up,zero,zero);
  const n = 242000, rand = randomStream(seed+791);
  for (let i=0;i<n;i++) {
    const y = (i+0.5)*2/n-1, radius = Math.sqrt(1-y*y);
    const a = i*2.399963229728653+seed;
    up.set(radius*Math.cos(a)+(rand()-0.5)*0.005,y+(rand()-0.5)*0.005,radius*Math.sin(a)+(rand()-0.5)*0.005).normalize();
    const take = rand(), edge = rand(), size = rand(), tone = rand(), species = rand();
    if (take>=density || Math.abs(y)>0.87) continue;
    const h = height(0,0);
    if (h<100 || h>3200 || river(0,0)>0.14) continue;
    const x = up.x*38, z = up.z*38;
    const band = Math.sin(x+y*64+Math.sin(z*2))+Math.cos(z-y*42+Math.cos(x*1.5));
    const patch = band+Math.sin(x*2.7-z*1.7+y*98)*0.65+Math.cos(x*5+y*183)*0.34;
    if (patch < edge*1.3-0.38+(h/3200)**2) continue;
    up.multiplyScalar(RADIUS+h);
    if (sites.some(r=>r.origin.distanceToSquared(up)<(108*unit)**2 && cleared(r,up))) continue;
    const pine = species<Math.abs(y)*0.86+h/6200, width = 6.4+5*size;
    add(up,{id:'tree-'+i,kind:pine?'pine':'tree',x:0,z:0,width,depth:width,height:width*(pine?1.76:1.22),tone,band:2});
  }
}
