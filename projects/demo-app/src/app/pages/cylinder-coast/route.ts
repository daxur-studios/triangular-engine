import { CommandBatch } from '@daxur-studios/ribcage';
import { Address, dx, dz, halfWrap, height, nx, nz, radius } from './habitat';
import { depth, roof, width, wrap } from './dock';

const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const smooth = (x: number) => x * x * (3 - 2 * x);
const row = (j: number) => ((j % nz) + nz) % nz;
export const shoulder = 380;
export const lane = 90;
export const ring = 2 * halfWrap;

/** The route is earthwork on the fine coast grid. The same vertices drive
 * rendering and contact. Grid coordinates here are relative to the channel. */
export class Route {
  readonly axis: number;
  private readonly grade = new Float64Array(nz);
  private readonly cache = new Map<number, number>();
  constructor(readonly site: Address) {
    this.axis = radius - site.h - roof;
    // Low-pass the centreline to give the suspension a continuous grade.
    // Fill the two water crossings and ease each end into the roof plane.
    for (let j = 0; j < nz; j++)
      this.grade[j] = Math.max(9, height(site.x, j * dz));
    const edge = radius * Math.atan2(depth / 2, this.axis) + 55;
    const drop = this.axis / Math.cos(edge / radius);
    const slope = (drop * Math.tan(edge / radius)) / radius;
    for (let pass = 0; pass < 4; pass++) {
      const prev = this.grade.slice();
      for (let j = 0; j < nz; j++) {
        let sum = 0;
        for (let k = -9; k <= 9; k++) sum += prev[row(j + k)];
        this.grade[j] = sum / 19;
      }
    }
    for (let j = 0; j < nz; j++) {
      const d = Math.abs(wrap(j * dz - site.s));
      const span = 2700;
      const t = clamp((d - edge) / span);
      const h =
        d <= edge
          ? radius - this.axis / Math.cos(d / radius)
          : radius - drop - (slope * span * t) / (1 + t);
      this.grade[j] = h + (this.grade[j] - h) * smooth(t);
    }
  }

  elevation(i: number, j: number, base: number) {
    const t = clamp(
      (Math.abs(i * dx - this.site.x) - lane) / (shoulder - lane),
    );
    return base + (this.grade[row(j)] - base) * (1 - smooth(t));
  }

  vertex(i: number, j: number) {
    j = row(j);
    const key = j * (nx + 1) + i;
    let h = this.cache.get(key);
    if (h === undefined) {
      h = this.elevation(i, j, Math.max(0, height(i * dx, j * dz)));
      this.cache.set(key, h);
    }
    return h;
  }
}

// Only the neighbourhood of the tyres needs fine contact. Use a fixed lattice
// so shifting the window copies exactly the same heights under the wheels.
const cell = 2,
  half = 22,
  side = 2 * half + 1;
const sector = ring / 48;

/** A succession of overlapping tangent frames, fixed to the spinning wall.
 * Changing basis rotates the entire live vessel, including velocities, around
 * the cylinder axis. No changes of basis at the display cut. */
export class GroundWindow {
  station = 0;
  private x = NaN;
  private z = NaN;
  private readonly samples = new Float64Array(side * side);

  reset() {
    this.station = 0;
    this.x = this.z = NaN;
  }
  invalidate() {
    this.z = NaN;
  }

  // The world save already contains the terrain heights. Preserve the window
  // centre so the next patch is requested on the same tick after loading.
  save() {
    return {
      station: this.station,
      x: Number.isNaN(this.x) ? null : this.x,
      z: Number.isNaN(this.z) ? null : this.z,
    };
  }

  restore(state: ReturnType<GroundWindow['save']>) {
    this.station = state.station;
    this.x = state.x ?? NaN;
    this.z = state.z ?? NaN;
  }

  prepare(
    cmd: CommandBatch,
    route: Route,
    scale: number,
    x: number,
    y: number,
    z: number,
  ) {
    const { axis, site } = route;
    const radial = axis - y;
    const s = this.station + radius * Math.atan2(z, radial);
    // Keep one tangent basis over the entire apron.
    const next =
      (Math.abs(wrap(s)) < radius * Math.atan2(depth / 2 + 90, axis)
        ? Math.round(s / ring) * 48
        : Math.round(s / sector)) * sector;
    if (next !== this.station) {
      const angle = (next - this.station) / radius;
      cmd.sendMove(
        [0, 0, 0],
        [angle, 0, 0],
        [{ node: 0, pivot: [0, axis * scale, 0] }],
      );
      z = z * Math.cos(angle) - radial * Math.sin(angle);
      this.station = next;
      this.z = NaN;
    }
    if (
      Number.isNaN(this.x) &&
      next === 0 &&
      Math.abs(z) < depth / 2 - 45 &&
      Math.abs(x) < width / 2 - 45
    )
      return;
    if (Math.abs(x - this.x) < 24 && Math.abs(z - this.z) < 24) return;
    this.x = Math.round(x / cell) * cell;
    this.z = Math.round(z / cell) * cell;
    const x0 = this.x - half * cell,
      z0 = this.z - half * cell;
    // Intersect each column with the actual two fine triangles per coast
    // quad. The diagonal runs from (i+1,j) to (i,j+1). Transform its ends
    // before interpolating so curvature and elevation both affect contact.
    const middle = Math.round((site.s + s) / dz);
    for (let col = 0; col < side; col++) {
      const u = x0 + col * cell;
      const grid = Math.max(
        -nx / 2,
        Math.min(nx / 2 - 1e-8, (site.x + u) / dx),
      );
      const i = Math.floor(grid),
        f = grid - i;
      let index = 0,
        lastZ = 0,
        lastY = 0;
      const segment = (endZ: number, endY: number) => {
        while (index < side && z0 + index * cell <= endZ) {
          const v = z0 + index * cell;
          let h = lastY + ((endY - lastY) * (v - lastZ)) / (endZ - lastZ);
          if (
            Math.abs(u) <= width / 2 &&
            Math.abs(v) <= depth / 2 &&
            Math.abs(wrap(next)) < 0.01
          )
            h = 0;
          // Keep the last bits of platform trig out of terrain contacts.
          // Snap once in reference metres, before scaling either fixture.
          this.samples[index * side + col] = (Math.round(h * 1e6) / 1e6) * scale;
          index++;
        }
        lastZ = endZ;
        lastY = endY;
      };
      let prevZ = 0,
        prevY = 0;
      const rows = Math.abs(z) > 350 ? 16 : 8;
      for (let j = middle - rows; j <= middle + rows && index < side; j++) {
        const a = (j * dz - site.s - next) / radius;
        const c = Math.cos(a),
          sn = Math.sin(a);
        const r0 = radius - route.vertex(i, j),
          r1 = radius - route.vertex(i + 1, j);
        const r = r0 + (r1 - r0) * f;
        if (j === middle - rows) {
          lastY = axis - r * c;
          lastZ = r * sn;
        } else {
          if (f > 1e-8 && f < 1 - 1e-8)
            segment(
              prevZ * f + r0 * sn * (1 - f),
              prevY * f + (axis - r0 * c) * (1 - f),
            );
          segment(r * sn, axis - r * c);
        }
        prevY = axis - r1 * c;
        prevZ = r1 * sn;
      }
      if (index !== side) throw Error('Terrain window outside tangent patch');
    }
    cmd.setTerrain(side, side, x0 * scale, z0 * scale, cell * scale, 1.35);
    cmd.allTerrainHeights(this.samples);
  }
}
