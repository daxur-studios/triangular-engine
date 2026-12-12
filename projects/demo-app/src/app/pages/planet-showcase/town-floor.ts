import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, type Vector3 } from 'three';
import { uniform } from 'three/tsl';
import { RADIUS } from './inlet';

const width = 2048, height = 1024, pitch = 32;
export const townBounds = { west: -36864, south: 0, width: width * pitch, height: height * pitch };

/** One local atlas in projected metres. Red stores paving coverage, green stores contact shade. */
export class TownFloor {
  readonly enabled = uniform(1);
  readonly data = new Uint8Array(width * height * 2);
  readonly map = new DataTexture(this.data, width, height, RGFormat);

  constructor() {
    this.map.generateMipmaps = true;
    this.map.minFilter = LinearMipmapLinearFilter;
    this.map.magFilter = LinearFilter;
    this.map.needsUpdate = true;
  }

  stamp(base: Vector3, w: number, d: number, angle: number, paving: number, feather: number, shadow = false, round = false): void {
    const scale = RADIUS / base.length();
    const x = base.x * scale - townBounds.west, y = base.y * scale - townBounds.south;
    const radius = Math.hypot(w, d) / 2 + feather;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let j = Math.max(0, Math.floor((y-radius)/pitch)); j < Math.min(height, (y+radius)/pitch); j++) {
      for (let i = Math.max(0, Math.floor((x-radius)/pitch)); i < Math.min(width, (x+radius)/pitch); i++) {
        const dx = (i+0.5)*pitch-x, dy = (j+0.5)*pitch-y;
        const u = Math.abs(dx*c + dy*s), v = Math.abs(dy*c - dx*s);
        const edge = round ? Math.hypot(u,v)-w/2 : Math.hypot(Math.max(0,u-w/2), Math.max(0,v-d/2));
        const index = 2 * (j*width+i);
        const fade = Math.max(0, 1-Math.max(0,edge)/feather);
        this.data[index] = Math.max(this.data[index], paving * fade);
        if (shadow) this.data[index+1] = Math.max(this.data[index+1], 235 * fade * fade);
      }
    }
  }
}
