import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector4 } from 'three';

export type Pattern = 'plain' | 'tabby' | 'calico';
export interface Coat {
  pattern?: Pattern;
  seed?: number;
  scale?: number;
  hairs?: number;
  mane?: number;
  plume?: number;
  tufts?: number;
  length?: number;
}

const short = { plume: 0, tufts: 0, length: 0 };
export const coats = {
  longhair: { label: 'Longhair', fur: '#24232b', pattern: 'plain', mane: .85, hairs: 6, size: 80, plume: .95, tufts: .85, length: .8 },
  lion: { ...short, label: 'Little lion', fur: '#24232b', pattern: 'plain', mane: .9, hairs: 6, size: 80 },
  tabby: { ...short, label: 'Tabby', fur: '#f4ab65', pattern: 'tabby', mane: 0, hairs: 0, size: 100 },
  calico: { ...short, label: 'Calico', fur: '#fff2dc', pattern: 'calico', mane: 0, hairs: 0, size: 100 },
  peach: { ...short, label: 'Peach', fur: '#f0b589', pattern: 'plain', mane: 0, hairs: 0, size: 100 },
} as const;

// Stable locations in a loose fan above the tail. Adding a hair never
// moves the earlier ones. Each vector stores x, z, length and lateral sweep.
export function backHairs(seed: number) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({length: 16}, (_, i) => {
    const angle = i*2.4 + random()*.38;
    const radius = Math.sqrt(i)*Math.min(12, 13.5-i*.2);
    const x = radius*Math.cos(angle) + 8;
    return new Vector4(x, -111 + radius*.83*Math.sin(angle), 8 + random()*7, x*.18 + random()*6 - 3);
  });
}

// One mesh of curved, tapering locks. Start inside the cheeks, fan out
// along the face and sweep back towards the shoulders at the tips.
export function ruff(fullness: number, helmet: boolean) {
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
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(vertices,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
