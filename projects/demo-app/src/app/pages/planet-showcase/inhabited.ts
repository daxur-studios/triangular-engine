import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, Group, IcosahedronGeometry, InstancedMesh,
  Matrix4, SRGBColorSpace, Vector3, type PerspectiveCamera,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraPosition, dot, length, normalize, output, vec4, positionWorld, screenCoordinate, smoothstep, uniform, vec2 } from 'three/tsl';
import type { BakedHeights, Vec3 } from 'triangular-engine/lod-surface/core';
import { partsOf, pitchedRoof, type Part, type Shape } from './valley';
import { miniatureScale as unit, type Feature } from './valley-layout';
import { paintPlot, pigment, tile } from './valley-floor';
import { approaches, type Highway } from './highways';
import { develop, networkStats, type SettlementMap, type Tree } from './settled-world';
import { position, type Region } from './settlements';
import type { WorldSun } from './world-sun';
import { RADIUS } from './inlet';

const size = 1536;
const axes = [
  [1,0,0, 0,0,-1, 0,1,0], [-1,0,0, 0,0,1, 0,1,0],
  [0,1,0, 1,0,0, 0,0,-1], [0,-1,0, 1,0,0, 0,0,1],
  [0,0,1, 1,0,0, 0,1,0], [0,0,-1, -1,0,0, 0,1,0],
].map((v,i)=>({n:new Vector3(...v.slice(0,3)),u:new Vector3(...v.slice(3,6)),v:new Vector3(...v.slice(6)),
  x:(i>>1)*size,y:(i&1)*size}));

/** A single mip chain for the whole planet, regardless of settlement count. */
export class LandUse {
  readonly side = size;
  readonly close = tile(1536);
  readonly centre = uniform(new Vector3());
  readonly east = uniform(new Vector3());
  readonly south = uniform(new Vector3());
  private plots:Feature[][] = [];
  private highways:Highway[] = [];

  private upcoming?:{site:Region;canvas:HTMLCanvasElement};

  prepare(site:Region,index:number,seed:number,light:Vec3) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d')!;
    ctx.setTransform(this.close.ctx.getTransform());
    this.draw(ctx,site,index,seed,light);
    this.upcoming={site,canvas};
  }

  private draw(ctx:CanvasRenderingContext2D,site:Region,index:number,seed:number,light:Vec3) {
    const sun = new Vector3(...light);
    const local = new Vector3(sun.dot(site.east),Math.max(0.45,sun.dot(site.origin)/RADIUS),sun.dot(site.south));
    paintPlot(ctx,this.plots[index],seed+index,local,true,{...site,
      roads:[...site.roads,...approaches(site,this.highways)]});
  }

  focus(site:Region,index:number,seed:number,light:Vec3) {
    this.centre.value.copy(site.origin);
    this.east.value.copy(site.east);
    this.south.value.copy(site.south);
    const {ctx,map}=this.close;
    ctx.clearRect(-128,-128,256,256);
    if (this.upcoming?.site===site) ctx.drawImage(this.upcoming.canvas,-128,-128,256,256);
    else this.draw(ctx,site,index,seed,light);
    this.upcoming=undefined;
    map.needsUpdate=true;
  }
  readonly ctx = document.createElement('canvas').getContext('2d')!;
  readonly map = new CanvasTexture(this.ctx.canvas);
  constructor() {
    this.ctx.canvas.width = size*3;
    this.ctx.canvas.height = size*2;
    this.map.colorSpace = SRGBColorSpace;
    this.map.flipY = false;
    this.map.anisotropy = 4;
  }

  // Draw all features in a face-local clip. A road near a seam is projected onto both faces.
  paint({sites,trees,roads}:SettlementMap, sun:Vector3) {
    this.highways=roads;
    this.plots = sites.map(r=>{
      const features = r.features.slice();
      for (const {p,tree} of trees) {
        if (r.origin.distanceToSquared(p)>(121*unit)**2) continue;
        const factor = RADIUS*RADIUS/p.dot(r.origin)/unit;
        features.push({...tree,x:p.dot(r.east)*factor,z:p.dot(r.south)*factor});
      }
      return features;
    });
    const c = this.ctx;
    c.clearRect(0,0,size*3,size*2);
    const scale = (size-1)*2/Math.PI;
    for (const {n,u,v,x,y} of axes) {
      c.save();
      c.beginPath();
      c.rect(x,y,size,size);
      c.clip();
      c.translate(x+size/2,y+size/2);
      const project = (p:Vector3):[number,number] =>
        [scale*Math.atan2(p.dot(u),p.dot(n)),scale*Math.atan2(p.dot(v),p.dot(n))];
      for (const {p,tree} of trees) {
        const d = p.dot(n);
        if (d<0.55*RADIUS || Math.max(Math.abs(p.dot(u)),Math.abs(p.dot(v)))>d+15000) continue;
        const [a,b] = project(p);
        const radius = tree.width*0.51*scale*unit/RADIUS*Math.sqrt(RADIUS/d);
        const [sx,sy] = project(p.clone().addScaledVector(sun,-tree.height*unit*0.56));
        c.fillStyle = '#10351e99';
        c.beginPath();
        c.arc(a,b,radius*1.18,0,Math.PI*2);
        c.fill();
        c.fillStyle = '#0b1b2096';
        c.beginPath();
        c.arc(sx,sy,radius*1.08,0,Math.PI*2);
        c.fill();
        c.globalAlpha = 0.79;
        c.fillStyle = pigment(tree);
        c.beginPath();
        c.arc(a,b,radius*0.92,0,Math.PI*2);
        c.fill();
        c.globalAlpha = 1;
        c.fillStyle = '#e7e64533';
        c.beginPath();
        c.arc(a+(a-sx)*0.23,b+(b-sy)*0.23,radius*0.53,0,Math.PI*2);
        c.fill();
      }
      c.lineCap = c.lineJoin = 'round';
      for (const [width,ink] of [[6.4,'#76432a'],[4.7,'#ffd387'],[1.6,'#bf854e']] as const) {
        c.strokeStyle=ink;
        for (const {line} of roads) {
          // Only project nearby arcs. Avoid painting through the back of a cube face.
          const d=Math.max(...line.map(p=>p.dot(n)));
          if (d<0.52*RADIUS) continue;
          c.lineWidth=width*scale*unit/RADIUS*Math.sqrt(RADIUS/d);
          c.beginPath();
          for (const p of line) c.lineTo(...project(p));
          c.stroke();
        }
      }
      for (const r of sites) {
        const d = r.origin.dot(n);
        if (d<0.45*RADIUS || Math.max(Math.abs(r.origin.dot(u)),Math.abs(r.origin.dot(v)))>d+95000) continue;
        const at = (a:number,b:number)=>project(r.origin.clone().addScaledVector(r.east,a*unit).addScaledVector(r.south,b*unit));
        const box = (a:number,b:number,w:number,h:number,fill:string) => {
          c.fillStyle = fill;
          c.beginPath();
          for (const [i,j] of [[-1,-1],[-1,1],[1,1],[1,-1]]) c.lineTo(...at(a+i*w/2,b+j*h/2));
          c.fill();
        };
        r.fields.forEach(([a,b,w,h],i)=>{
          box(a,b,w,h,['#d6a33f','#c2b444','#c98334','#96a53c'][i%4]);
          for (let k=-5;k<=5;k+=2) box(a+k,b,0.75,h,'#85572a88');
        });
        c.lineCap = c.lineJoin = 'round';
        const road = (line:number[][],w:number,ink:string) => {
          c.beginPath();
          c.lineWidth = w*scale*unit/RADIUS*Math.sqrt(RADIUS/d);
          c.strokeStyle = ink;
          for (const [a,b] of line) c.lineTo(...at(a,b));
          c.stroke();
        };
        r.roads.forEach((line,i)=>{
          road(line,i?5.8:7.6,'#80502b');
          road(line,i?4:5.6,'#e3b676');
          road(line,1.5,'#b9874d');
        });
        for (const f of r.features) {
          if (f.kind==='bridge') continue;
          const {x:a,z:b,width:w,depth:h} = f;
          road([[a,b],[f.streetX!,b]],3,'#edbe81');
          box(a,b,w+3,h+3,'#b69362');
          box(a-sun.dot(r.east)*f.height,b-sun.dot(r.south)*f.height,w,h,'#241b208a');
          box(a,b,w,h,pigment(f));
        }
      }
      c.restore();
    }
    this.map.needsUpdate = true;
  }
}


const shapes = () => ({box:new BoxGeometry(),roof:pitchedRoof(),cone:new ConeGeometry(0.5,1,8),
  crown:new IcosahedronGeometry(0.54,0),stone:new IcosahedronGeometry(0.59,0)});

export class Inhabited extends Group {
  readonly sites:Region[];
  readonly layout:SettlementMap;
  readonly costs:Record<string,number>;
  readonly batches:InstancedMesh[] = [];
  readonly forest:InstancedMesh[] = [];
  private readonly geometry = shapes();
  private readonly walls = new MeshStandardNodeMaterial();
  private readonly leaves = new MeshStandardNodeMaterial();
  private readonly reach = uniform(1);
  instances = 0;

  constructor(baked:BakedHeights,rivers:Uint8Array,seed:number,light:Vec3,landUse:LandUse,
    count:number,density:number,restored?:SettlementMap,air?:WorldSun) {
    super();
    if (air) {
      for (const material of [this.walls,this.leaves]) {
        material.outputNode=vec4(air.aerial(output.rgb,normalize(positionWorld),positionWorld.sub(cameraPosition)),output.a);
      }
    }
    const start = performance.now(), sun = new Vector3(...light).normalize();
    const plan = restored ? {...restored,searchMs:0,forestMs:0,routeMs:0}
      : develop(baked,rivers,seed,sun,count,density);
    this.layout=plan;
    this.sites=plan.sites;
    const {trees,searchMs,forestMs,routeMs}=plan;
    const grown = performance.now();
    landUse.paint(plan,sun);
    if (this.sites.length) landUse.focus(this.sites[0],0,seed,light);
    const painted = performance.now();
    const architecture = new Map<Shape,Part[]>();
    for (const r of this.sites) for (const f of r.features) {
      const p = position(r,f.x,f.z), up = p.clone().normalize();
      const x = r.east.clone().projectOnPlane(up).normalize();
      const basis = new Matrix4().makeBasis(x,up,x.clone().cross(up)).scale(new Vector3(unit,unit,unit));
      // Slightly bury the foundation, allowing for the curved ground across a lot.
      basis.setPosition(p.addScaledVector(up,f.kind==='bridge'?90:-80));
      const sets = new Map<Shape,Part[]>();
      partsOf({...f,x:0,z:0,streetX:(f.streetX??0)-f.x},sets);
      for (const [shape,list] of sets) {
        if (!architecture.has(shape)) architecture.set(shape,[]);
        for (const part of list) {
          part.matrix.premultiply(basis);
          architecture.get(shape)!.push(part);
        }
      }
    }
    this.pack(architecture,false);
    const noise = dot(screenCoordinate.xy.floor(),vec2(0.06711056,0.00583715)).fract().mul(52.982).fract();
    this.leaves.maskNode = noise.add(0.00001).greaterThan(smoothstep(this.reach.mul(0.53),this.reach,length(positionWorld.sub(cameraPosition))));
    const chunks = new Map<number,Map<Shape,Part[]>>();
    for (const {p,tree} of trees) {
      const cell = (v:number)=>Math.floor((v+RADIUS)/240000);
      const id = cell(p.x)+cell(p.y)*8+cell(p.z)*64;
      if (!chunks.has(id)) chunks.set(id,new Map());
      const parts = chunks.get(id)!;
      const up = p.clone().normalize(), x = new Vector3(0,1,0).cross(up).normalize();
      const basis = new Matrix4().makeBasis(x,up,x.clone().cross(up)).setPosition(p);
      const stem = (shape:Shape,w:number,h:number,y:number,ink:string,brightness=1) => {
        if (!parts.has(shape)) parts.set(shape,[]);
        const matrix = new Matrix4().makeScale(w*unit,h*unit,w*unit).setPosition(0,y*unit,0).premultiply(basis);
        parts.get(shape)!.push({matrix,color:new Color(ink).multiplyScalar(brightness)});
      };
      const h=tree.height,w=tree.width,ink=pigment(tree);
      stem('box',w*0.14,h*0.7,h*0.26,'#543920');
      if (tree.kind==='pine') {
        stem('cone',w,h*0.58,h*0.47,ink,0.88);
        stem('cone',w*0.81,h*0.61,h*0.71,ink,1.26);
      } else {
        stem('crown',w,h*0.74,h*0.61,ink);
        stem('crown',w*0.76,h*0.48,h*0.81,ink,1.32);
      }
    }
    for (const parts of chunks.values()) this.pack(parts,true);
    this.costs = { pairs:this.sites.length, trees:trees.length, houses:this.sites.reduce((n,r)=>n+r.features.length-3,0),
      day:this.sites.filter(r=>r.origin.dot(sun)>0).length,
      ...networkStats(plan), searchMs, routeMs, forestMs, paintMs:painted-grown, batchesMs:performance.now()-painted,
      totalMs:performance.now()-start, textureBytes:size*size*7*4*4/3,
      instanceBytes:this.batches.reduce((n,b)=>n+b.count*76,0) };
  }

  private pack(parts:Map<Shape,Part[]>,trees:boolean) {
    for (const [shape,list] of parts) {
      const batch = new InstancedMesh(this.geometry[shape],trees?this.leaves:this.walls,list.length);
      list.forEach(({matrix,color},i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color);});
      batch.computeBoundingSphere();
      if (trees) this.forest.push(batch);
      this.batches.push(batch);
      this.add(batch);
    }
  }

  update(camera:PerspectiveCamera,pixels:number) {
    const reach = this.reach.value = pixels*camera.projectionMatrix.elements[5]*unit*0.61;
    for (const b of this.forest) {
      const bounds = b.boundingSphere!;
      b.visible = bounds.center.distanceToSquared(camera.position)<(reach+bounds.radius)**2;
    }
    this.instances = this.batches.reduce((n,b)=>n+(b.visible?b.count:0),0);
  }

  release() {
    this.removeFromParent();
    for (const b of this.batches) b.dispose();
    this.walls.dispose();
    this.leaves.dispose();
    for (const g of Object.values(this.geometry)) g.dispose();
  }
}
