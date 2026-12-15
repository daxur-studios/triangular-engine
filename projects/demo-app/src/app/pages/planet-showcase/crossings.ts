import { latticeOfPosition, MAX_LATTICE_STEPS, type BakedHeights } from 'triangular-engine/lod-surface/core';
import { Vector3 } from 'three';
import { miniatureScale, randomStream, type Feature } from './valley-layout';

type Point = [number, number];
type River = (x: number, z: number) => number;
export interface District {
  river: River;
  features: Feature[];
  roads: Point[][];
  fields: [number, number, number, number][];
}

/** Sample the same bilinear drainage footprint as ShelfWater on the tangent plot. */
export function localRiver({ layout, side }: BakedHeights, rivers: Uint8Array,
  origin: Vector3, east: Vector3, south: Vector3): River {
  const sample = localSample({layout,side},rivers,origin,east,south);
  return (x,z) => sample(x,z)/255;
}

export function localSample({layout,side}: Pick<BakedHeights,'layout'|'side'>, values:ArrayLike<number>,
  origin:Vector3, east:Vector3, south:Vector3): River {
  const p = new Vector3(), uv = { face:0, u:0, v:0 };
  const scale = (side-1)/MAX_LATTICE_STEPS;
  return (x,z) => {
    p.copy(origin).addScaledVector(east,x*miniatureScale).addScaledVector(south,z*miniatureScale);
    latticeOfPosition(layout,p.x,p.y,p.z,uv);
    const u = uv.u*scale, v = uv.v*scale;
    const i = Math.min(side-2,Math.floor(u)), j = Math.min(side-2,Math.floor(v));
    const k = (uv.face*side+j)*side+i;
    const row = (a:number) => values[a]+(values[a+1]-values[a])*(u-i);
    return row(k)*(1-v+j)+row(k+side)*(v-j);
  };
}

export function clearance(x:number,z:number,road:Point[]) {
  let distance = Infinity;
  for (let i=1;i<road.length;i++) {
    const [a,b] = road[i-1], dx = road[i][0]-a, dz = road[i][1]-b;
    const t = Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    distance = Math.min(distance,Math.hypot(x-a-t*dx,z-b-t*dz));
  }
  return distance;
}

export function deckPoint(f:Feature, along:number, across=0): Point {
  const a = f.bearing!, c = Math.cos(a), s = Math.sin(a);
  return [f.x+c*along-s*across, f.z+s*along+c*across];
}

// Fit the entire deck width. An abutment on a gravel bar in midstream is not a bank.
export function span(river:River, id:string, x:number,z:number,bearing:number): Feature | undefined {
  const deck:Feature = {id,kind:'bridge',x,z,bearing,width:0,depth:8,height:3.2,band:4,tone:0};
  if (river(x,z)<0.52) return;
  let low = 0, high = 0;
  for (let i=-15;i<=15;i+=0.5) for (let j=-4;j<=4;j++) {
    if (river(...deckPoint(deck,i,j))<0.26) continue;
    low = Math.min(low,i);
    high = Math.max(high,i);
  }
  if (low<=-15 || high>=15) return;
  [deck.x,deck.z] = deckPoint(deck,(low+high)/2);
  deck.width = high-low+9;
  return deck;
}

/** Seed 3 art direction. Specify the two streets and crossing bearings here, letting
 * drainage dictate the deck lengths, dry lots, clearings and woodland margins. */
export function crossings(seed:number, river:River): District {
  const west = span(river,'west-span',-15,7.5,-0.72);
  const east = span(river,'east-span',56,2,-0.13);
  if (!west || !east) throw Error('Crossings require two bank-to-bank spans on the seed 3 river');
  const features:Feature[] = [west,east];
  const roads:Point[][] = [
    [[-68,11],[-55,11],[-46,12],[-39,15],[-34,17.5],[-30,18],[-26,16.8],
      deckPoint(west,-west.width/2),deckPoint(west,west.width/2),
      [-3,-3],[2,-6],[7,-7],[13,-6],[21,-2],[29,2],[36,4],[42,4],
      deckPoint(east,-east.width/2),deckPoint(east,east.width/2),[69,2],[76,4]],
    [[-68,1],[-68,22]], [[-48.5,3],[-48.5,23]], [[76,-25],[76,31]],
  ];
  const fields:District['fields'] = [];
  const dry = (x:number,z:number,w:number,d:number) => {
    for (let i=-Math.ceil(w/2);i<=w/2;i++) for (let j=-Math.ceil(d/2);j<=d/2;j++) {
      if (river(x+i,z+j)>0.31) return false;
    }
    return true;
  };
  const lot = (streetX:number,x:number,z:number,k:number,tone:number,hall=false) => {
    const width = k*(hall?12:7.2), depth = k*(hall?21:8.4);
    if (!dry(x,z,width+2,depth+2)) return;
    features.push({id:'lot-'+x+'-'+z,kind:hall?'hall':'house',streetX,x,z,tone,width,depth,
      height:k*(hall?7.3:tone>0.54?5.6:3.9),band:hall?5:3,modelScale:k});
  };
  lot(-68,-82,11,1.48,0,true);
  lot(-68,-57,2,1.12,0.45);
  lot(-68,-57,22,1.29,0.74);
  lot(-48.5,-41,3,1.05,0.24);
  lot(-48.5,-41,23,1,0.98);
  lot(76,91,4,1.65,1,true);
  lot(76,66,-23,1.22,0.42);
  lot(76,66,-9,1.25,0.14);
  lot(76,67,14,1.18,0.81);
  lot(76,67,29,1.24,0.32);
  lot(76,88,-24,1.32,0.52);
  lot(76,87,32,1.34,0.97);

  for (const [cx,cz] of [[-12,-38], [36,21], [-40,57], [12,-62]]) {
    for (const i of [-1,1]) for (const j of [-1,1]) {
      const x = cx+i*7.5, z = cz+j*7;
      if (dry(x,z,15,14)) fields.push([x,z,13.6,12.6]);
    }
  }
  const clear = (x:number,z:number,r:number) =>
    roads.every(road=>clearance(x,z,road)>r+3.5) &&
    fields.every(([a,b,w,d])=>Math.abs(x-a)>w/2+r || Math.abs(z-b)>d/2+r) &&
    features.every(f=>Math.abs(x-f.x)>f.width/2+r || Math.abs(z-f.z)>f.depth/2+r ||
      (!f.modelScale && f.kind!=='bridge' && Math.hypot(x-f.x,z-f.z)>(r+f.width/2)*0.74));

  // Sample irregular copses, with small saplings at their edges and conifers on the upland side.
  const woods = [[-61,-54,35],[-14,-87,24],[38,-70,35],[88,-42,19],
    [10,31,18],[42,72,34],[-6,68,24],[-78,54,28],[-97,6,17],[16,-20,17],[-34,-15,15],[-68,36,24],[-8,48,17],[24,-40,18],[83,48,19]];
  for (let i=0;i<2200;i++) {
    const rand = randomStream(seed ^ Math.imul(i+1,2654435761));
    const [a,b,r] = woods[i%woods.length];
    const t = Math.sqrt(rand()), angle = rand()*Math.PI*2;
    const x = a+Math.cos(angle)*t*r*1.24, z = b+Math.sin(angle)*t*r;
    const w = 5+rand()*7+3.4*(0.5-t);
    if (Math.hypot(x,z)+w>115 || !clear(x,z,w/2) || !dry(x,z,w*0.68,w*0.68)) continue;
    const pine = rand()<(z<0?0.67:0.18);
    features.push({id:'wood-'+i,kind:pine?'pine':'tree',x,z,width:w,depth:w,
      height:w*(pine?1.8:1.17),band:w<9?2:4,tone:rand()});
  }
  const rng = randomStream(seed+503);
  for (let i=0;i<650;i++) {
    const x = rng()*220-110, z = rng()*210-105;
    const w = i<380 ? 1.2+rng()*2.7 : 0.25+rng()*0.37;
    if (Math.hypot(x,z)>106 || !clear(x,z,w/2) || river(x,z)>0.48) continue;
    if (w>1 && river(x,z)<0.04 && rng()>0.18) continue;
    features.push({id:'stone-'+i,kind:'rock',x,z,width:w,depth:w*0.85,height:w*0.68,
      band:w>1?1:0,tone:rng()});
  }
  return {river,features,roads,fields};
}
