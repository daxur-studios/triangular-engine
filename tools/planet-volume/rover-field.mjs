import { createPlanetVolumeStream, rebasePlanetVolume } from '../../dist/triangular-engine/fesm2022/triangular-engine-lod-surface-core.mjs';

export const R=6371000, half=2**19, span=R*Math.PI/(4*half);
const anchor=[0,R,0];
const unit=x=>Math.max(0,Math.min(1,x));
function profile([dx,dy,dz],detail) {
  const x=R*dx, z=R*dz, n=Math.floor(x/(2*span)), u=x-(2*n+1)*span;
  const width=2.4+0.43*Math.cos(3*n);
  const rock=7.4+Math.sin(2.2*n+1)+0.37*Math.sin(1.8*z+u);
  const ridge=Math.min(rock,10.8-1.66*Math.abs(u+z*0.18),15-2.1*Math.abs(z));
  // Raised causeway with level joins on the underlying sphere. The bore
  // crosses two x and two z tiles. The roof is part of the same field.
  const floor=0.32*unit((span-Math.abs(u))*0.32)*unit(6-Math.abs(z));
  const arch=4.8-0.31*z*z;
  const outside=Math.max(Math.abs(z)-width,-arch);
  const buttes=Math.min(11,Math.abs(z)-11,6+4*Math.sin(x*0.23+z*0.12)+2*Math.cos(z*0.49));
  const relief=dy>0 && detail ? detail*unit((90-Math.abs(x))/12)*unit((45-Math.abs(z))/15) : 0;
  const low=relief*Math.max(floor,buttes);
  return {base:0,value:h=>Math.min(h-low,Math.max(h-relief*ridge,Math.min(-outside,relief*arch-h)))};
}

export function generator() {
  const stream=createPlanetVolumeStream({radiusM:R,layerM:0.5,baseLevel:14},profile);
  let cache=new Map();
  return ({index,resident})=>{
    const start=performance.now(), camera=[index*2*span,R+2,0];
    const keys=[], batch=[], tiles=[], pinned=[], next=new Map(), have=new Set(resident);
    for (const t of stream.select(camera,0.00136)) {
      const {key}=t;
      keys.push(key);
      const mesh=cache.get(key)??stream.generate(t);
      next.set(key,mesh);
      if (!have.has(key)) batch.push({key,...mesh});
      if (t.root===2 && t.level===20 && Math.abs(t.i-half+0.5-index*2)<2 && Math.abs(t.j-half+0.5)<1) {
        if (t.mask) throw Error('Coarse rim in collision footprint');
        tiles.push(mesh);
        pinned.push(key);
      }
    }
    cache=next;
    if (tiles.length!==8) throw Error('Incomplete collision footprint');
    const mesh=rebasePlanetVolume(tiles,anchor);
    // Only valid on this short polar track. Require flat, rectangular rims
    // in the actual Float32 data before handing the box to the solver.
    const edge=i=>Math.fround(R*Math.sin(i*span/R));
    const minM=[edge(index*2-2),-1,-edge(1)], maxM=[edge(index*2+2),12,edge(1)];
    const {positions:p}=mesh;
    for (const x of [minM[0],maxM[0]]) for (const z of [minM[2],maxM[2]]) {
      if (!p.some((v,i)=>i%3===0 && v===x && p[i+2]===z)) throw Error('Open corner');
    }
    if (p.some((v,i)=>v<minM[i%3] || v>maxM[i%3])) throw Error('Relief exceeds footprint');
    return {index,keys,batch,camera,pinned,mesh:{...mesh,minM,maxM},worker:performance.now()-start};
  };
}
