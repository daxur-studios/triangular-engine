import type { CommandBatch } from '@daxur-studios/ribcage';
import { Airspace, airfield, strip, stripWidth } from './airspace';
import { dx, dz, halfLength, radius } from './habitat';
import { wrap } from './dock';

const cell = 2, half = 24, side = half * 2 + 1;
const sector = Math.PI / 24;
export const lapStrip = 2000;
export const lapStripOffset = 400;

/** Tangent frames along a circumferential runway. The solver's +Z follows
 * the wall, and +X follows the cylinder axis. */
export class LapAirspace extends Airspace {
  private centreX = NaN;
  private centreZ = NaN;
  private readonly grid = new Float64Array(side * side);
  get circumference() { return 2 * Math.PI * this.pivot; }
  override get origin() {
    return { ...airfield, s: airfield.s + radius * this.angle };
  }
  private terrain(x: number, z: number) {
    const r = this.pivot;
    const angle = this.angle + Math.atan2(z, r);
    const station = this.origin.s + radius * Math.atan2(z, r);
    const relative = angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
    // Grade the earthwork around the raised runway so the contact grid has
    // continuous slopes at its ends and sides.
    let weight = 0, runway = 0;
    if (Math.abs(relative) < Math.atan(2600 / r) && Math.abs(x) < 600) {
      const c = Math.cos(this.angle), sn = Math.sin(this.angle);
      runway = r - (r + z * sn) / c;
      const along = r * Math.tan(this.angle) + z / c;
      const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t*t*(3-2*t); };
      weight = (1 - smooth((Math.abs(along - lapStripOffset) - lapStrip / 2) / 1000)) *
        (1 - smooth((Math.abs(x) - stripWidth / 2) / 500));
      if (weight === 1) return runway;
    }
    const u = Math.max(-halfLength, Math.min(halfLength - 1e-6, x / this.scale)) / dx;
    const i = Math.floor(u), f = u - i;
    let h = 0;
    for (let n = 0; n < 2; n++) {
      const jv = station / dz, j = Math.floor(jv), t = jv - j;
      const a = this.route.vertex(i, j), b = this.route.vertex(i + 1, j);
      const c = this.route.vertex(i, j + 1), d = this.route.vertex(i + 1, j + 1);
      h = f + t < 1 ? a + f * (b - a) + t * (c - a)
        : d + (1 - f) * (c - d) + (1 - t) * (b - d);
      const radial = (radius - h) * this.scale;
      const angle = Math.asin(Math.max(-1, Math.min(1, z / radial)));
      // Correct station for the terrain's actual radius.
      if (n === 0) {
        const adjusted = this.origin.s + radius * angle;
        const jv2 = adjusted / dz, j2 = Math.floor(jv2), t2 = jv2 - j2;
        const a2 = this.route.vertex(i, j2), b2 = this.route.vertex(i + 1, j2);
        const c2 = this.route.vertex(i, j2 + 1), d2 = this.route.vertex(i + 1, j2 + 1);
        h = f + t2 < 1 ? a2 + f * (b2 - a2) + t2 * (c2 - a2)
          : d2 + (1 - f) * (c2 - d2) + (1 - t2) * (b2 - d2);
        const ground = r - Math.sqrt(Math.max(0, ((radius - h) * this.scale) ** 2 - z * z));
        return ground + weight * (runway - ground);
      }
    }
    return r - Math.sqrt(Math.max(0, ((radius - h) * this.scale) ** 2 - z * z));
  }
  override prepare(b: CommandBatch, x: number, z: number) {
    if (Math.abs(x - this.centreX) < 22 && Math.abs(z - this.centreZ) < 22) return false;
    this.centreX = Math.round(x / cell) * cell;
    this.centreZ = Math.round(z / cell) * cell;
    const x0 = this.centreX - half * cell, z0 = this.centreZ - half * cell;
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++)
        this.grid[j * side + i] = Math.round(this.terrain(x0 + i * cell, z0 + j * cell) * 1e6) / 1e6;
    b.setTerrain(side, side, x0, z0, cell, 0.8);
    b.allTerrainHeights(this.grid);
    return true;
  }
  override reorient(b: CommandBatch, _x: number, y: number, z = 0) {
    const a = Math.atan2(z, this.pivot - y);
    const total = this.angle + a;
    const centre = 2 * Math.PI * Math.round(total / (2 * Math.PI));
    const onRunway = Math.abs(total - centre) < Math.atan((lapStrip / 2 + 45) / this.pivot);
    const delta = onRunway ? centre - this.angle : Math.round(a / sector) * sector;
    if (Math.abs(delta) < 1e-9 || (!onRunway && Math.abs(a) < sector * 0.8)) return 0;
    b.sendMove([0, 0, 0], [delta, 0, 0], [{ node: 0, pivot: [0, this.pivot, 0] }]);
    this.angle += delta;
    this.centreX = NaN;
    return delta;
  }
  override height(x: number, z: number) {
    const grid = (v: number) => Math.max(0, Math.min(side - 1, half + v / cell));
    const u = grid(x - this.centreX), v = grid(z - this.centreZ);
    const i = Math.min(side - 2, Math.floor(u)), j = Math.min(side - 2, Math.floor(v));
    const a = u - i, b = v - j, k = i + j * side, h = this.grid;
    return a >= b ? (1-a)*h[k]+(a-b)*h[k+1]+b*h[k+side+1]
      : (1-b)*h[k]+(b-a)*h[k+side]+a*h[k+side+1];
  }
}
