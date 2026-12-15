import { Vector3 } from 'three';
import { RADIUS } from './inlet';
import { miniatureScale as unit } from './valley-layout';
import type { Region } from './settlements';

type Point = [number,number];
export interface Highway { a:number; b:number; line:Vector3[] }
const distance = (a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const world = (r:Region,[x,z]:Point)=>r.origin.clone().addScaledVector(r.east,x*unit)
  .addScaledVector(r.south,z*unit).normalize().multiplyScalar(RADIUS);
function local(r:Region,p:Vector3):Point {
  const scale = RADIUS*RADIUS/p.dot(r.origin)/unit;
  return [p.dot(r.east)*scale,p.dot(r.south)*scale];
}

// Multi-source search between street ends on a common tangent grid. Reproject onto
// the sphere only after routing so a cube seam isn't an obstacle or a shortcut.
function connect(sites:Region[],a:number,b:number):Highway|undefined {
  const base = sites[a];
  const gates = (r:Region)=>{
    const ends=r.roads.slice(1).flatMap(lane=>[lane[0],lane[lane.length-1]]);
    // Allow a T junction on either approach. Otherwise a hall can force a
    // detour around an entire block just to reach the end of a side street.
    const spine=r.roads[0];
    if (spine.length===10) ends.push(spine[2],spine[7]);
    return ends.map(p=>local(base,world(r,p)));
  };
  const sources = gates(base), targets = gates(sites[b]);
  const lots = sites.filter(r=>r.origin.distanceTo(base.origin)<710*unit).flatMap(r=>
    r.features.slice(1).map(f=>({
      p:local(base,world(r,[f.x,f.z])), radius:Math.hypot(f.width,f.depth)*0.5+3
    })));
  const sample = (x:number,z:number)=>{
    const h = base.height(x,z);
    if (h<48 || h>2200 || base.river(x,z)>0.27) return -1;
    for (const {p,radius} of lots) if ((p[0]-x)**2+(p[1]-z)**2<radius*radius) return -1;
    return h;
  };
  // Check both shoulders as well as the centre. Farms may give way to a road.
  function clear(p:Point,q:Point) {
    const n = Math.ceil(distance(p,q)/1.45);
    if (!n) return true;
    const dx=(q[0]-p[0])/n, dz=(q[1]-p[1])/n, w=3/Math.hypot(dx,dz);
    let prev = base.height(...p);
    for (let i=0;i<=n;i++) {
      const x=p[0]+i*dx, z=p[1]+i*dz, h=sample(x,z);
      if (h<0 || Math.abs(h-prev)>225) return false;
      for (const d of [-w,w]) {
        const u=x+dz*d, v=z-dx*d;
        if (base.height(u,v)<45 || base.river(u,v)>0.31) return false;
      }
      prev=h;
    }
    return true;
  }
  const step=9;
  interface Node { p:Point; h:number; cost:number; rank:number; prev?:Node; closed?:boolean }
  const nodes=new Map<number,Node>(), open:Node[]=[];
  function offer(node:Node,cost:number,prev?:Node) {
    if (node.closed || node.cost<=cost) return;
    if (!isFinite(node.cost)) open.push(node);
    node.cost=cost;
    node.prev=prev;
    node.rank=cost+1.24*Math.min(...targets.map(q=>distance(q,node.p)));
  }
  for (const p of sources) offer({p,h:base.height(...p),cost:Infinity,rank:0},0);
  for (let budget=1100;open.length && budget>0;budget--) {
    let best=0;
    for (let i=1;i<open.length;i++) if (open[i].rank<open[best].rank) best=i;
    const cur=open[best];
    open[best]=open[open.length-1];
    open.pop();
    cur.closed=true;
    for (const q of targets) {
      if (distance(cur.p,q)>17 || !clear(cur.p,q)) continue;
      const raw=[q];
      for (let n:Node|undefined=cur;n;n=n.prev) raw.unshift(n.p);
      // Pull the path taut over short stretches, then round corners only on dry ground.
      const path=[raw[0]];
      for (let i=0;i<raw.length-1;) {
        let j=Math.min(i+5,raw.length-1);
        while (j>i+1 && !clear(raw[i],raw[j])) j--;
        path.push(raw[j]);
        i=j;
      }
      for (let i=1;i<path.length-1;i++) {
        const p=path[i-1], m=path[i], t=path[i+1];
        const smooth:Point=[(p[0]+2*m[0]+t[0])/4,(p[1]+2*m[1]+t[1])/4];
        if (clear(p,smooth) && clear(smooth,t)) path[i]=smooth;
      }
      const line=[path[0]];
      for (let i=1;i<path.length-1;i++) {
        const p=path[i],cut=(q:Point):Point=>[0.79*p[0]+0.21*q[0],0.79*p[1]+0.21*q[1]];
        const enter=cut(path[i-1]), exit=cut(path[i+1]);
        if (clear(enter,exit)) line.push(enter,exit);
        else line.push(p);
      }
      line.push(q);
      return {a,b,line:line.map(p=>world(base,p))};
    }
    const [x,z]=cur.p;
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
      const u=Math.round(x/step)+i, v=Math.round(z/step)+j, id=u*4096+v;
      let next=nodes.get(id);
      if (!next) {
        const p:Point=[u*step,v*step];
        next={p,h:sample(...p),rank:0,cost:Infinity};
        nodes.set(id,next);
      }
      if (next.closed || next.h<0) continue;
      const cost=cur.cost+distance(cur.p,next.p)*(1+next.h/4000)+Math.abs(cur.h-next.h)/48;
      if (cost<next.cost && clear(cur.p,next.p)) offer(next,cost,cur);
    }
  }
  return undefined;
}

/** Link close neighbours first, keeping a few short alternate routes. */
export function highways(sites:Region[]) {
  const pairs:{a:number;b:number;d:number}[]=[];
  const groups=sites.map((_,i)=>i), degree=sites.map(()=>0);
  for (let a=0;a<sites.length;a++) for (let b=0;b<a;b++) {
    const d=sites[a].origin.distanceTo(sites[b].origin)/unit;
    if (d<=460) pairs.push({a,b,d});
  }
  const roads:Highway[]=[];
  for (const {a,b,d} of pairs.sort((x,y)=>x.d-y.d)) {
    if (groups[a]===groups[b] && (d>300 || degree[a]>=2 || degree[b]>=2)) continue;
    const road=connect(sites,a,b);
    if (!road) continue;
    roads.push(road);
    const old=groups[b];
    for (let i=0;i<groups.length;i++) if (groups[i]===old) groups[i]=groups[a];
    degree[a]++;
    degree[b]++;
  }
  return roads;
}

// The high-resolution plot must match the global atlas, including through traffic.
export function approaches(site:Region,roads:Highway[]) {
  return roads.filter(r=>r.line.some(p=>p.distanceToSquared(site.origin)<(158*unit)**2))
    .map(r=>r.line.map(p=>local(site,p)));
}

/** Bucket samples in world space, including across face boundaries. */
export function roadReserve(roads:Highway[]) {
  const cells=new Map<number,Vector3[]>(), span=16*unit;
  const key=(p:Vector3)=>Math.floor(p.x/span)*65536+Math.floor(p.y/span)*256+Math.floor(p.z/span);
  for (const {line} of roads) for (let i=1;i<line.length;i++) {
    const n=Math.max(1,Math.ceil(line[i-1].distanceTo(line[i])/(3*unit)));
    for (let j=0;j<=n;j++) {
      const p=line[i-1].clone().lerp(line[i],j/n).normalize().multiplyScalar(RADIUS);
      const k=key(p);
      if (!cells.has(k)) cells.set(k,[]);
      cells.get(k)!.push(p);
    }
  }
  const normal=new Vector3();
  return (p:Vector3)=>{
    normal.copy(p).normalize().multiplyScalar(RADIUS);
    const k=key(normal);
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) for (let l=-1;l<=1;l++) {
      if (cells.get(k+65536*i+256*j+l)?.some(q=>normal.distanceToSquared(q)<(9*unit)**2)) return true;
    }
    return false;
  };
}
