import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector4 } from 'three';

export type Pattern = 'plain' | 'tabby' | 'calico';
export interface Coat {
  features?: 'classic' | 'salem' | 'felix' | 'mezi';
  pattern?: Pattern;
  seed?: number;
  scale?: number;
  hairs?: number;
  mane?: number;
  plume?: number;
  tufts?: number;
  length?: number;
}

// Ordered by local X, from left to right as seen facing the cat.
export const irises = {
  salem: ['#bbbd75','#bbbd75'],
  felix: ['#eaba4d','#eaba4d'],
  mezi: ['#bc804c','#97d6f5'],
} as const;

export const hasBib = (features: Coat['features']) => features === 'felix' || features === 'mezi';
const short = { plume: 0, tufts: 0, length: 0, features: 'classic' } as const;
export const coats = {
  salem: { label: 'Salem', features: 'salem', fur: '#1e1719', pattern: 'plain', mane: .95, hairs: 12, size: 80, plume: .7, tufts: .55, length: .55 },
  felix: { ...short, label: 'Felix', features: 'felix', fur: '#211e22', pattern: 'plain', mane: 0, hairs: 0, size: 100 },
  mezi: { ...short, label: 'Mezi', features: 'mezi', fur: '#22202a', pattern: 'plain', mane: 0, hairs: 0, size: 95 },
  longhair: { label: 'Longhair', features: 'classic', fur: '#24232b', pattern: 'plain', mane: .85, hairs: 6, size: 80, plume: .95, tufts: .85, length: .8 },
  lion: { ...short, label: 'Little lion', fur: '#24232b', pattern: 'plain', mane: .9, hairs: 6, size: 80 },
  tabby: { ...short, label: 'Tabby', fur: '#f4ab65', pattern: 'tabby', mane: 0, hairs: 0, size: 100 },
  calico: { ...short, label: 'Calico', fur: '#fff2dc', pattern: 'calico', mane: 0, hairs: 0, size: 100 },
  peach: { ...short, label: 'Peach', fur: '#f0b589', pattern: 'plain', mane: 0, hairs: 0, size: 100 },
} as const;

// Stable locations in a loose fan above the tail. Adding a hair never
// moves the earlier ones. Each vector stores x, z, length and lateral sweep.
export function backHairs(seed: number, wispy = false) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({length: 16}, (_, i) => {
    const angle = i*2.4 + random()*.38;
    const radius = Math.sqrt(i)*Math.min(12, 13.5-i*.2);
    const x = radius*Math.cos(angle) + 8;
    if (wispy) return new Vector4(x*.85, -78 + radius*.65*Math.sin(angle), 23 + random()*23, x*.29 + random()*8 - 4);
    return new Vector4(x, -111 + radius*.83*Math.sin(angle), 8 + random()*7, x*.18 + random()*6 - 3);
  });
}

// One mesh of curved, tapering locks. Start inside the cheeks, fan out
// along the face and sweep back towards the shoulders at the tips.
export function ruff(fullness: number, helmet: boolean, swept = false) {
  const amount = MathUtils.clamp(fullness, 0, 1);
  const vertices: number[] = [], indices: number[] = [];
  const rings = 18, sides = 16;
  function lock(angle: number, reach: number, width: number, sweep: number, depth: number) {
    const start = vertices.length/3;
    const a = angle*Math.PI/180;
    const sin = Math.sin(a), cos = Math.cos(a);
    for (let i=0; i<=rings; i++) {
      const t = (1-Math.cos(Math.PI*i/rings))*.5;
      const radius = 70 + (reach-70)*t + 8*amount*Math.sin(Math.PI*t);
      const round = Math.sin(Math.PI*i/rings)*(1.23-.73*t);
      for (let j=0; j<sides; j++) {
        const theta = 2*Math.PI*j/sides;
        const tangent = sweep*t*t*t + width*round*Math.cos(theta);
        const x = radius*sin + tangent*cos;
        const y = radius*cos - tangent*sin;
        const z = depth + 9*Math.sin(t*Math.PI) - 36*t*t + 30*round*Math.sin(theta);
        // Tuck the ruff inside the glass without moving the eyes or ears.
        const scale = (helmet ? .865 : 1)*(.88+.12*amount);
        vertices.push(x*scale, y*scale, z + (helmet ? 18+28*t*t : 0));
        if (!i) continue;
        const b = start + i*sides + j, c = start + i*sides + (j+1)%sides;
        indices.push(b-sides,b,c, b-sides,c,c-sides);
      }
    }
  }
  if (swept && !helmet) {
    // Sweep down from the temples and overlap under the chin like a bib.
    for (const s of [-1,1]) {
      for (const [i,angle] of [62,76,90,104,118,132,146,161].entries()) {
        const reach = [10,21,30,24,31,24,29,34][i];
        lock(s*angle, 99+amount*(reach+s*3*Math.sin(i*2)), 30, s*(47-i*2)*amount, 12+(i%2)*6);
      }
      for (const [i,angle] of [76,92,110,126,148].entries())
        lock(s*angle, 96+amount*(16+2*i), 27, s*43*amount, 31);
    }
    lock(174, 98+amount*37, 32, 15*amount, 32);
    lock(-166, 98+amount*30, 25, -40*amount, 37);
    lock(158, 98+amount*23, 27, 34*amount, 39);
  } else {
    for (const s of [-1,1]) {
      for (const [i,angle] of [53,69,85,100,116,130,146,162,177].entries()) {
        const length = [26,36,43,33,40,31,26,23,23][i];
        lock(s*angle, 99+amount*(length+s*3*Math.sin(i*2)), 34, s*(i<7?42:17)*amount, 4 + (i%2)*9);
      }
      for (const [i,angle] of [67,93,120,145].entries())
        lock(s*angle, 98+amount*(i%2?21:18), 31, s*39*amount, 34);
    }
    lock(-11, 99+amount*15, 28, -34*amount, 11);
    lock(5, 99+amount*25, 27, -40*amount, 19);
    lock(18, 99+amount*10, 23, -26*amount, 22);
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(vertices,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
