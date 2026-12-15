import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { color, mx_noise_float, dot, float, length, mix, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { extent, lane, miniatureScale, randomStream, sizes, type Feature } from './valley-layout';
import type { District } from './crossings';

export function tile(pixels: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(pixels / 2, pixels / 2);
  ctx.scale(pixels / extent, pixels / extent);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 4;
  return { map, ctx, strength: uniform(0) };
}

export function pigment(f: Feature) {
  const options = {
    house: ['#ad4931','#d17a41','#964931','#6e6360','#ca5a32'],
    hall: ['#167e80','#a73828'],
    bridge: ['#b87b46'],
    pine: ['#16574b','#236052','#164838'],
    tree: ['#5f8e3d','#839f37','#367645','#a7a638','#66923c'],
    rock: ['#81786b','#b3a793','#8b8978'],
  }[f.kind];
  if (f.landmark==='keep') return f.tone<0.5?'#365a71':'#694151';
  if (f.landmark==='market') return f.tone<0.5?'#37846a':'#ce632b';
  return options[Math.min(options.length-1,Math.floor(f.tone * options.length))];
}

function oval(c: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x,z,w/2,d/2,0,0,2*Math.PI);
  c.fill();
}

function farmland(c:CanvasRenderingContext2D, district:District) {
  district.fields.forEach(([x,z,w,d],i)=>{
    c.save();
    c.translate(x,z);
    if (i%3===0) c.rotate(Math.PI/2);
    c.fillStyle = '#58411968';
    c.fillRect(-w/2-0.45,-d/2-0.45,w+0.9,d+0.9);
    c.fillStyle = ['#cb8c29','#a79839','#d6ae48','#8c9739','#e4b949'][i%5];
    c.fillRect(-w/2,-d/2,w,d);
    for (let k=0;k<12;k++) {
      c.fillStyle = '#613f2752';
      c.fillRect(-w/2+k*w/12,-d/2,0.33,d);
      c.fillStyle = '#fff1a44d';
      c.fillRect(-w/2+k*w/12+0.36,-d/2,0.22,d);
    }
    c.restore();
  });
  c.save();
  c.lineJoin = c.lineCap = 'round';
  for (const [width,ink] of [[7.5,'#72532888'],[6,'#946335'],[5,'#d19d60'],[3,'#b88753'],[2,'#e0b477']] as const) {
    c.strokeStyle = ink;
    district.roads.forEach((road,i)=>{
      c.lineWidth = width*(i===0?1:0.72);
      c.beginPath();
      for (const [x,z] of road) c.lineTo(x,z);
      c.stroke();
    });
  }
  c.restore();
}

// Clear the meadow along the same banks used to site the buildings. The mask is
// temporary. Both cast shadows and fine surface streaks share the existing base tile.
function banks(c:CanvasRenderingContext2D, {river}:District, seed:number) {
  const mask = document.createElement('canvas');
  mask.width = mask.height = extent;
  const ctx = mask.getContext('2d')!;
  const img = ctx.createImageData(extent,extent);
  for (let j=0;j<extent;j++) for (let i=0;i<extent;i++) {
    const level = river(i+0.5-extent/2,j+0.5-extent/2);
    img.data[4*(j*extent+i)+3] = (level-0.02)*900;
  }
  ctx.putImageData(img,0,0);
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(mask,-extent/2,-extent/2);
  c.restore();
  const rand = randomStream(seed+677);
  c.save();
  c.lineCap = 'round';
  for (let i=0;i<9200;i++) {
    const x = 220*rand()-110, z = 220*rand()-110;
    if (river(x,z)<0.59) continue;
    // Follow contours, including bends and branches.
    const a = Math.atan2(river(x+1,z)-river(x-1,z),river(x,z-1)-river(x,z+1));
    const size = 0.18+rand()*1.1;
    const dx = Math.cos(a)*size, dz = Math.sin(a)*size;
    c.strokeStyle = rand()<0.25?'#b2fcea71':'#61dcca3a';
    c.lineWidth = 0.09+rand()*0.17;
    c.beginPath();
    c.moveTo(x-dx,z-dz);
    c.lineTo(x+dx,z+dz);
    c.stroke();
  }
  c.restore();
}

function meadow(c: CanvasRenderingContext2D, seed: number, miniature: boolean, district?:District, preserveBiome=false) {
  const rand = randomStream(seed);
  const fade = c.createRadialGradient(0,0,56,0,0,112);
  fade.addColorStop(0,'#788939');
  fade.addColorStop(1,'#75883b00');
  if (!preserveBiome) {
    c.fillStyle = fade;
    c.fillRect(-128,-128,256,256);
  }
  for (let i=0; i<4500; i++) {
    const x = rand()*220-110, z = rand()*220-110;
    if (Math.hypot(x,z) < 103) oval(c,x,z,rand()*13,rand()*7,rand()<0.5?'#f4db6c19':'#2456301c');
  }
  if (district) farmland(c,district);
  else singleStreet(c,miniature);
  for (let i=0; i<38000; i++) {
    const x = rand()*200-100, z = rand()*200-100;
    if (Math.hypot(x,z)>100) continue;
    c.fillStyle = rand()<0.5?'#3c2a1560':'#ffe9b346';
    c.fillRect(x,z,rand()*0.45,rand()*0.3);
  }
}

function singleStreet(c:CanvasRenderingContext2D, miniature:boolean) {
  // Small strips of grain beside the houses.
  for (let i=0; i<4; i++) for (let j=0; j<2; j++) {
    const x = (miniature ? 29 : 23)+j*21, z = -36+i*20;
    c.fillStyle = ['#cea04e','#bea34e','#6c8139','#dac06a'][(i+3*j)%4];
    c.fillRect(x,z,19,18);
    c.fillStyle = '#613f272e';
    for (let k=0; k<18; k++) c.fillRect(x+k+0.5,z,0.35,18);
  }
  for (const [width, offset, color] of [
    [7,0,'#90723866'],[5.6,0,'#ac8857'],[4.6,0,'#d0ad74'],[0.39,-1,'#af8b5e'],[0.39,1,'#af8b5e'],
  ] as const) {
    c.beginPath();
    for (let z=-114; z<=114; z++) c.lineTo(lane(z)+offset,z);
    c.lineWidth = width * (miniature ? 1.55 : 1);
    const paint = c.createLinearGradient(0,-114,0,114);
    paint.addColorStop(0,'#92753f00');
    paint.addColorStop(0.09,color);
    paint.addColorStop(0.91,color);
    paint.addColorStop(1,'#92753f00');
    c.strokeStyle = paint;
    c.stroke();
  }
}

type RGB = import('three/webgpu').Node<'vec3'>;

/** One bounded tangent tile. Its colour and fixed sun shade survive mesh retirement. */
export class ValleyFloor {
  constructor(readonly miniature = false, readonly connected = false) {}

  readonly origin = uniform(new Vector3());
  readonly east = uniform(new Vector3());
  readonly south = uniform(new Vector3());
  readonly base = tile(2048);
  readonly marks = sizes.map(() => tile(512));
  readonly tiles = [this.base, ...this.marks];
  readonly bytes = this.tiles.reduce((n,t) => n + (4 * t.ctx.canvas.width ** 2 - 1) / 3 * 4, 0);

  paint(features: Feature[], seed: number, sun: Vector3, district?:District) {
    for (const t of this.tiles) {
      t.ctx.clearRect(-128,-128,256,256);
      t.map.needsUpdate = true;
    }
    paintPlot(this.base.ctx,features,seed,sun,this.miniature,district,this.marks);
  }

  dispose() { for (const t of this.tiles) t.map.dispose(); }

  apply(p: RGB, below: RGB, river: import('three/webgpu').Node<'float'>) {
    const delta = p.sub(this.origin).div(this.miniature ? miniatureScale : 1);
    const uv = vec2(dot(delta,this.east),dot(delta,this.south)).div(extent).add(0.5);
    const active = float(1).sub(smoothstep(120,128,length(delta)));
    // Layer a meadow at valley scale so the plot joins the coarser biome.
    const slope = mx_noise_float(delta.mul(0.0035));
    const patch = mx_noise_float(delta.mul(0.017));
    const grain = mx_noise_float(delta.mul(0.114));
    const local = slope.add(patch.mul(0.56)).add(grain.mul(0.18));
    const cover = mix(color('#416536'),color('#ad9c4e'),smoothstep(-0.75,0.84,local));
    const edge = float(1).sub(this.miniature
      ? smoothstep(85,145,length(delta).add(patch.mul(14)))
      : smoothstep(340,1650,length(delta).add(slope.mul(500))));
    let result = mix(below,cover.mul(grain.mul(0.24).add(0.94)),edge.mul(this.base.strength));
    if (this.connected) result = mix(result,below,smoothstep(0.025,0.42,river));
    for (const t of this.tiles) {
      const ink = texture(t.map,uv);
      result = mix(result,ink.rgb,ink.a.mul(t.strength).mul(active));
    }
    return result;
  }
}

export function paintPlot(c:CanvasRenderingContext2D,features:Feature[],seed:number,sun:Vector3,
  miniature:boolean,district?:District,marks?:ReturnType<typeof tile>[]) {
  meadow(c,seed,miniature,district,!marks);
  if (district) banks(c,district,seed);
  for (const f of features) {
    const { x,z,width:w,depth:d,height:h } = f;
    const m = marks?.[f.band].ctx;
    const dx = -sun.x / sun.y * h, dz = -sun.z / sun.y * h;
    if (f.kind === 'bridge') {
      c.save();
      c.translate(x+dx,z+dz);
      c.rotate(f.bearing!);
      c.fillStyle = '#091823a1';
      c.fillRect(-w/2,-d/2,w,d);
      c.restore();
      if (!m) continue;
      m.save();
      m.translate(x,z);
      m.rotate(f.bearing!);
      m.fillStyle = '#512e20';
      m.fillRect(-w/2,-d/2,w,d);
      m.fillStyle = '#de9b4f';
      m.fillRect(-w/2,1-d/2,w,d-2);
      m.fillStyle = '#774622';
      for (let i=1;i<w;i+=1.5) m.fillRect(i-w/2,1-d/2,0.4,d-2);
      m.restore();
    } else if (f.kind === 'house' || f.kind === 'hall') {
      c.fillStyle = '#bd9c64';
      const k = f.modelScale ?? 1;
      const end = f.streetX ?? lane(z)+(miniature?3.6:2.32)*Math.sign(x);
      c.fillRect(Math.min(x,end),z-1.1*k,Math.abs(x-end),2.2*k);
      c.fillStyle = '#a68c60';
      c.fillRect(x-w/2-1,z-d/2-1,w+2,d+2);
      c.fillStyle = '#1918238f';
      c.beginPath();
      c.moveTo(x-w/2,z-d/2);
      c.lineTo(x-w/2+dx,z-d/2+dz);
      c.lineTo(x+w/2+dx,z-d/2+dz);
      c.lineTo(x+w/2+dx,z+d/2+dz);
      c.lineTo(x+w/2,z+d/2);
      c.lineTo(x-w/2,z+d/2);
      c.fill();
      if (f.kind === 'hall') {
        c.fillStyle = '#39263160';
        c.fillRect(x+dx*2-3*k,z-8*k+dz*2,6*k,6*k);
      }
      if (!m) continue;
      m.fillStyle = pigment(f);
      m.fillRect(x-w/2-0.5,z-d/2-0.5,w+1,d+1);
      m.fillStyle = '#361c2466';
      m.fillRect(x,z-d/2-0.5,w/2+0.5,d+1);
      m.fillStyle = '#ffc47c';
      m.fillRect(x-0.28*k,z-d/2-0.5,0.56*k,d+1);
    } else {
      const tree = f.kind !== 'rock';
      if (tree) {
        if (district) {
          const shade = c.createRadialGradient(x,z,0,x,z,1.25*w);
          shade.addColorStop(0,'#123b22b8');
          shade.addColorStop(1,'#24532600');
          c.fillStyle = shade;
          c.fillRect(x-1.25*w,z-1.25*w,2.5*w,2.5*w);
        } else oval(c,x,z,1.65*w,1.5*d,'#13322258');
        c.beginPath();
        c.moveTo(x,z);
        c.lineTo(x+dx*0.73,z+dz*0.73);
        c.lineWidth = w*0.13;
        c.strokeStyle = '#18251ead';
        c.stroke();
      }
      oval(c,x+dx*0.64,z+dz*0.64,w*1.18,d,'#101e267a');
      oval(c,x,z,w*0.7,d*0.7,'#12192680');
      if (!m) continue;
      oval(m,x,z,w,d,pigment(f));
      oval(m,x-w*0.13,z+d*0.06,0.56*w,0.6*d,'#ffe56d35');
      if (tree) {
        oval(m,x-w*0.31,z-d*0.17,0.54*w,0.49*d,pigment(f));
        oval(m,x-w*0.27,z-d*0.14,0.43*w,0.3*d,'#c7db5666');
        oval(m,x+w*0.24,z-d*0.08,0.51*w,0.65*d,'#173b3059');
      }
    }
  }
}
