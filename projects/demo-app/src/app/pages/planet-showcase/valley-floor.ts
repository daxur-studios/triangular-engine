import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { color, mx_noise_float, dot, float, length, mix, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { extent, lane, randomStream, sizes, type Feature } from './valley-layout';

function tile(pixels: number) {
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
    hall: ['#25716e'],
    pine: ['#16574b','#236052','#164838'],
    tree: ['#5f8e3d','#839f37','#367645','#a7a638','#66923c'],
    rock: ['#81786b','#b3a793','#8b8978'],
  }[f.kind];
  return options[Math.floor(f.tone * options.length)];
}

function oval(c: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x,z,w/2,d/2,0,0,2*Math.PI);
  c.fill();
}

function meadow(c: CanvasRenderingContext2D, seed: number) {
  const rand = randomStream(seed);
  const fade = c.createRadialGradient(0,0,56,0,0,112);
  fade.addColorStop(0,'#788939');
  fade.addColorStop(1,'#75883b00');
  c.fillStyle = fade;
  c.fillRect(-128,-128,256,256);
  for (let i=0; i<4500; i++) {
    const x = rand()*220-110, z = rand()*220-110;
    if (Math.hypot(x,z) < 103) oval(c,x,z,rand()*13,rand()*7,rand()<0.5?'#f4db6c19':'#2456301c');
  }
  // Small strips of grain beside the houses.
  for (let i=0; i<4; i++) for (let j=0; j<2; j++) {
    const x = 23+j*21, z = -36+i*20;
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
    c.lineWidth = width;
    const paint = c.createLinearGradient(0,-114,0,114);
    paint.addColorStop(0,'#92753f00');
    paint.addColorStop(0.09,color);
    paint.addColorStop(0.91,color);
    paint.addColorStop(1,'#92753f00');
    c.strokeStyle = paint;
    c.stroke();
  }
  for (let i=0; i<38000; i++) {
    const x = rand()*200-100, z = rand()*200-100;
    if (Math.hypot(x,z)>100) continue;
    c.fillStyle = rand()<0.5?'#3c2a1560':'#ffe9b346';
    c.fillRect(x,z,rand()*0.45,rand()*0.3);
  }
}

type RGB = import('three/webgpu').Node<'vec3'>;

/** One bounded tangent tile. Its colour and fixed sun shade survive mesh retirement. */
export class ValleyFloor {
  readonly origin = uniform(new Vector3());
  readonly east = uniform(new Vector3());
  readonly south = uniform(new Vector3());
  readonly base = tile(2048);
  readonly marks = sizes.map(() => tile(512));
  readonly tiles = [this.base, ...this.marks];
  readonly bytes = this.tiles.reduce((n,t) => n + (4 * t.ctx.canvas.width ** 2 - 1) / 3 * 4, 0);

  paint(features: Feature[], seed: number, sun: Vector3) {
    for (const t of this.tiles) {
      t.ctx.clearRect(-128,-128,256,256);
      t.map.needsUpdate = true;
    }
    const c = this.base.ctx;
    meadow(c,seed);
    for (const f of features) {
      const { x,z,width:w,depth:d,height:h } = f;
      const m = this.marks[f.band].ctx;
      const dx = -sun.x / sun.y * h, dz = -sun.z / sun.y * h;
      if (f.kind === 'house' || f.kind === 'hall') {
        c.fillStyle = '#bd9c64';
        const end = lane(z)+2.32*Math.sign(x);
        c.fillRect(Math.min(x,end),z-1.1,Math.abs(x-end),2.2);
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
          c.fillRect(x+dx*2-3,z-5+dz*2-3,6,6);
        }
        m.fillStyle = pigment(f);
        m.fillRect(x-w/2-0.5,z-d/2-0.5,w+1,d+1);
        m.fillStyle = '#361c2466';
        m.fillRect(x,z-d/2-0.5,w/2+0.5,d+1);
        m.fillStyle = '#ffc47c';
        m.fillRect(x-0.28,z-d/2-0.5,0.56,d+1);
      } else {
        const tree = f.kind !== 'rock';
        if (tree) {
          oval(c,x,z,1.65*w,1.5*d,'#13322258');
          c.beginPath();
          c.moveTo(x,z);
          c.lineTo(x+dx*0.73,z+dz*0.73);
          c.lineWidth = w*0.13;
          c.strokeStyle = '#18251ead';
          c.stroke();
        }
        oval(c,x+dx*0.64,z+dz*0.64,w*1.18,d,'#101e267a');
        oval(c,x,z,w*0.7,d*0.7,'#12192680');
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

  apply(p: RGB, below: RGB) {
    const delta = p.sub(this.origin);
    const uv = vec2(dot(delta,this.east),dot(delta,this.south)).div(extent).add(0.5);
    const active = float(1).sub(smoothstep(120,128,length(delta)));
    // Layer a meadow at valley scale so the plot joins the coarser biome.
    const slope = mx_noise_float(delta.mul(0.0035));
    const patch = mx_noise_float(delta.mul(0.017));
    const grain = mx_noise_float(delta.mul(0.114));
    const local = slope.add(patch.mul(0.56)).add(grain.mul(0.18));
    const cover = mix(color('#416536'),color('#ad9c4e'),smoothstep(-0.75,0.84,local));
    const edge = float(1).sub(smoothstep(340,1650,length(delta).add(slope.mul(500))));
    let result = mix(below,cover.mul(grain.mul(0.24).add(0.94)),edge.mul(this.base.strength));
    for (const t of this.tiles) {
      const ink = texture(t.map,uv);
      result = mix(result,ink.rgb,ink.a.mul(t.strength).mul(active));
    }
    return result;
  }

  dispose() { for (const t of this.tiles) t.map.dispose(); }
}
