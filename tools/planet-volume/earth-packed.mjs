import { cubePoint } from '../../dist/triangular-engine/fesm2022/triangular-engine-lod-surface-core.mjs';
import { editedTerrainField } from '../../dist/triangular-engine/fesm2022/triangular-engine-terrain-core.mjs';
import { R, cells, layers, domain, profile } from './earth.mjs';

const side=cells+1, height=layers+1, count=side*side*height;
const {min,max,abs,sqrt,fround}=Math;

// All tiles with the same rim mask visit the same triangular prisms.
// Store sample offsets in reference order for byte-stable indexing.
function topology(mask) {
  const columns=new Set(), prisms=[];
  function column(x,y) {
    const id=(x+y*side)*height;
    columns.add(id);
    return id;
  }
  for (let x=0;x<cells;x+=2) for (let y=0;y<cells;y+=2) {
    const rim=[column(x,y)];
    if (!(y===0 && (mask&1))) rim.push(column(x+1,y));
    rim.push(column(x+2,y));
    if (!(x+2===cells && (mask&2))) rim.push(column(x+2,y+1));
    rim.push(column(x+2,y+2));
    if (!(y+2===cells && (mask&4))) rim.push(column(x+1,y+2));
    rim.push(column(x,y+2));
    if (!(x===0 && (mask&8))) rim.push(column(x,y+1));
    const mid=column(x+1,y+1);
    rim.forEach((a,n)=>prisms.push(mid,a,rim[(n+1)%rim.length]));
  }
  return {columns:[...columns],prisms};
}
const fans=Array.from({length:16},(_,mask)=>topology(mask));
const cases=Array.from({length:16},(_,bits)=>{
  const solid=[], air=[];
  for (let i=0;i<4;i++) (bits&(1<<i) ? solid : air).push(i);
  return {solid,air};
});

// Private scratch for one serial worker. Only the populated prefixes leave it.
// Each prism emits at most 3 tetrahedra with 4 crossings and 6 indices each.
export function packedGenerator() {
  const maxTetra=2*cells*cells*layers*3;
  const vertices=new Float32Array(maxTetra*4*9), indices=new Uint32Array(maxTetra*6);
  const points=new Float64Array(count*3), values=new Float64Array(count);
  const residual=new Float64Array(maxTetra*4*3);
  const firstAir=new Uint8Array(count), lastSolid=new Uint8Array(count);
  const tetraIds=new Uint16Array(4);
  // An edge spans at most two rows and one radial step. Bucket by the
  // lower sample, column distance and radial delta (-1, 0, 1).
  const slots=(2*side+1)*3, cache=new Uint32Array(count*slots);
  const used=new Uint32Array(maxTetra*4);
  let n=0, length, level, minX,minY,minZ,maxX,maxY,maxZ;
  function cross(a,b) {
    const first=min(a,b), delta=abs(b-a);
    const cols=Math.floor((delta+1)/height);
    const key=first*slots+cols*3+(delta-cols*height+1);
    if (cache[key]) return cache[key]-1;
    const id=n++, v=id*9, t=values[a]/(values[a]-values[b]);
    used[id]=key;
    cache[key]=id+1;
    for (let axis=0;axis<3;axis++) {
      const start=points[a*3+axis];
      const x=start+(points[b*3+axis]-start)*t;
      vertices[v+axis]=fround(x);
      vertices[v+3+axis]=residual[id*3+axis]=x-fround(x);
    }
    vertices[v+6]=level;
    minX=min(minX,vertices[v]); maxX=max(maxX,vertices[v]);
    minY=min(minY,vertices[v+1]); maxY=max(maxY,vertices[v+1]);
    minZ=min(minZ,vertices[v+2]); maxZ=max(maxZ,vertices[v+2]);
    return id;
  }
  function diff(i,j,k) {
    return vertices[i*9+k]-vertices[j*9+k]+(residual[i*3+k]-residual[j*3+k]);
  }
  function tetra(a,b,c,d) {
    const bits=(values[a]<0)|((values[b]<0)<<1)|((values[c]<0)<<2)|((values[d]<0)<<3);
    if (!bits || bits===15) return;
    tetraIds[0]=a; tetraIds[1]=b; tetraIds[2]=c; tetraIds[3]=d;
    const {solid,air}=cases[bits];
    const s=tetraIds[solid[0]], p=tetraIds[air[0]];
    const x=cross(s,p);
    const y=air.length===1 ? cross(tetraIds[solid[1]],p) : cross(s,tetraIds[air[1]]);
    const z=air.length===3 ? cross(s,tetraIds[air[2]]) : solid.length===3 ?
      cross(tetraIds[solid[2]],p) : cross(tetraIds[solid[1]],tetraIds[air[1]]);
    const ax=diff(y,x,0), ay=diff(y,x,1), az=diff(y,x,2);
    const bx=diff(z,x,0), by=diff(z,x,1), bz=diff(z,x,2);
    const flip=(ay*bz-az*by)*(points[p*3]-points[s*3])+(az*bx-ax*bz)*(points[p*3+1]-points[s*3+1])
      +(ax*by-ay*bx)*(points[p*3+2]-points[s*3+2])<0;
    indices[length++]=x; indices[length++]=flip?z:y; indices[length++]=flip?y:z;
    if (solid.length===2) {
      const w=cross(tetraIds[solid[1]],p);
      indices[length++]=x; indices[length++]=flip?w:z; indices[length++]=flip?z:w;
    }
  }
  function compare(a,b) {
    return points[a]-points[b] || points[a+1]-points[b+1] || points[a+2]-points[b+2];
  }
  function prism(a,b,c,order) {
    if (compare(a*3+order,b*3+order)>0) [a,b]=[b,a];
    if (compare(b*3+order,c*3+order)>0) [b,c]=[c,b];
    if (compare(a*3+order,b*3+order)>0) [a,b]=[b,a];
    // Only skip completely solid or empty tails. Keep internal passages.
    const start=min(firstAir[a],firstAir[b],firstAir[c])-1;
    const stop=max(lastSolid[a],lastSolid[b],lastSolid[c]);
    for (let k=start;k<=stop;k++) {
      tetra(a+k,b+k,c+k,c+k+1);
      tetra(a+k,b+k,b+k+1,c+k+1);
      tetra(a+k,a+k+1,b+k+1,c+k+1);
    }
  }
  return (tile,edits=[])=>{
    for (let id=0;id<n;id++) cache[used[id]]=0;
    n=length=0;
    minX=minY=minZ=Infinity;
    maxX=maxY=maxZ=-Infinity;
    level=tile.level;
    const {root,i,j,mask}=tile, {columns,prisms}=fans[mask];
    const size=2**level, far=level<=14, top=far ? 1 : layers;
    let sample;
    const edit=edits.length && editedTerrainField(()=>sample,edits);
    for (const index of columns) {
      const x=index/height%side, y=Math.floor(index/height/side);
      const d=cubePoint(root,(i+x/cells)/size,(j+y/cells)/size,domain.warp);
      const scale=1/sqrt(d[0]*d[0]+d[1]*d[1]+d[2]*d[2]);
      d[0]*=scale; d[1]*=scale; d[2]*=scale;
      const edgeX=x===0?8:x===cells?2:0, edgeY=y===0?1:y===cells?4:0;
      const lod=edgeX && edgeY ? tile.levels[Number(x>0)+2*Number(y>0)] : level-Number(!!(mask&(edgeX|edgeY)));
      const detail=min(1,max(0,(lod-14)/2));
      const {base,value}=profile(d,detail);
      let first=height, last=-1;
      for (let k=0;k<=top;k++) {
        const h=-24.25+4*(far?k+6:k), r=R+base+h, p=(index+k)*3;
        points[p]=d[0]*r; points[p+1]=d[1]*r; points[p+2]=d[2]*r;
        sample=value(h);
        let v=edit && detail ? sample+detail*(edit(points[p],points[p+1],points[p+2])-sample) : sample;
        if (abs(v)<1e-6) v=1e-6;
        if (!Number.isFinite(v) || (!k && v>=0) || (k===top && v<0)) throw Error('Open shell');
        values[index+k]=v;
        if (v<0) last=k;
        else first=min(first,k);
      }
      firstAir[index]=first;
      lastSolid[index]=last;
    }
    for (let k=0;k<prisms.length;k+=3) prism(prisms[k],prisms[k+1],prisms[k+2],far?0:18);
    const centre=[(maxX+minX)*0.5,(maxY+minY)*0.5,(maxZ+minZ)*0.5];
    const dx=maxX-minX, dy=maxY-minY, dz=maxZ-minZ;
    return {vertices:vertices.slice(0,n*9),indices:indices.slice(0,length),centre,radius:sqrt(dx*dx+dy*dy+dz*dz)*0.5+1};
  };
}
