import { Vector3 } from 'three';
import type { BakedHeights } from 'triangular-engine/lod-surface/core';
import { clearance, localRiver, localSample } from './crossings';
import { approaches, highways, roadReserve, type Highway } from './highways';
import { settlements, woodland, type Region } from './settlements';
import type { Feature } from './valley-layout';

export interface Tree { p:Vector3; tree:Feature }
export interface SettlementMap {
  sites:Region[];
  trees:Tree[];
  roads:Highway[];
}

export function develop(baked:BakedHeights,rivers:Uint8Array,seed:number,sun:Vector3,count:number,density:number) {
  const start=performance.now();
  const sites=settlements(baked,rivers,seed,sun,count);
  const found=performance.now();
  const roads=highways(sites);
  const reserved=roadReserve(roads);
  for (const site of sites) {
    const paths=approaches(site,roads);
    site.fields=site.fields.filter(([x,z,w,d])=>!paths.some(line=>clearance(x,z,line)<Math.hypot(w,d)/2+3));
  }
  const routed=performance.now();
  const trees:Tree[]=[];
  woodland(baked,rivers,seed,sites,density,(p,tree)=>{
    if (!reserved(p)) trees.push({p:p.clone(),tree});
  });
  return {sites,trees,roads,searchMs:found-start,routeMs:routed-found,forestMs:performance.now()-routed};
}

// Store no closures, scene resources or Three prototypes. Trees dominate the object
// count, so pack them into one lossless array instead of cloning thousands of objects.
export function packMap({sites,roads,trees}:SettlementMap) {
  const forest=new Float64Array(trees.length*7);
  trees.forEach(({p,tree},i)=>forest.set([p.x,p.y,p.z,tree.width,tree.tone,
    tree.kind==='pine'?1:0,Number(tree.id.slice(5))],i*7));
  return {
    forest,
    sites:sites.map(({features,fields,roads,origin,east,south})=>({
      features,fields,roads,origin:origin.toArray(),east:east.toArray(),south:south.toArray()
    })),
    roads:roads.map(({a,b,line})=>({a,b,line:line.map(p=>p.toArray())}))
  };
}

export function unpackMap(baked:BakedHeights,rivers:Uint8Array,data:ReturnType<typeof packMap>):SettlementMap {
  const sites=data.sites.map(s=>{
    const origin=new Vector3(...s.origin), east=new Vector3(...s.east), south=new Vector3(...s.south);
    return {...s,origin,east,south,height:localSample(baked,baked.texels,origin,east,south),
      river:localRiver(baked,rivers,origin,east,south)};
  });
  const roads=data.roads.map(r=>({...r,line:r.line.map(p=>new Vector3(...p))}));
  const trees:Tree[]=[], f=data.forest;
  for (let k=0;k<f.length;k+=7) {
    const width=f[k+3], pine=f[k+5];
    trees.push({p:new Vector3(f[k],f[k+1],f[k+2]),tree:{id:'tree-'+f[k+6],kind:pine?'pine':'tree',
      x:0,z:0,width,depth:width,height:width*(pine?1.76:1.22),tone:f[k+4],band:2}});
  }
  return {sites,roads,trees};
}

export function networkStats({sites,roads}:Pick<SettlementMap,'sites'|'roads'>) {
  const groups=sites.map((_,i)=>i);
  for (const {a,b} of roads) {
    const old=groups[b];
    for (let i=0;i<groups.length;i++) if (groups[i]===old) groups[i]=groups[a];
  }
  const sizes=groups.map(g=>groups.filter(h=>g===h).length);
  return {links:roads.length,linkedTowns:2*sizes.filter(n=>n>1).length,largest:2*Math.max(0,...sizes)};
}
