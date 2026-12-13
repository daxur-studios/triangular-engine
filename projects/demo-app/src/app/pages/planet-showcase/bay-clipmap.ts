import {
  domainPoint,
  FACE_FRAMES,
  faceOfDirection,
  neighbourCell,
  LodSelector,
  unwarpCoordinate,
  type SelectorView,
  type Vec3,
} from 'triangular-engine/lod-surface/core';

const BASE = 3;
const SIDE = 24;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
interface Rect {
  left: number;
  bottom: number;
  right: number;
  top: number;
}
const rectangles = () =>
  FACE_FRAMES.map(() => ({ left: 0, bottom: 0, right: 0, top: 0 }));
const contains = (r: Rect, i: number, j: number) =>
  i >= r.left && j >= r.bottom && i < r.right && j < r.top;

/**
 * Bay experiment. Use the engine's instance layout and edge folding, but fill it from
 * nested squares instead of walking a quadtree. Each level has a circular tile cache.
 * Never pass this selector to a tree query or to the projection metric.
 */
export class BayClipmap extends LodSelector {
  // Separate toroidal bounds caches keep both faces warm while crossing an edge.
  private readonly keys = new Float64Array(
    6 * (this.maxLevel - BASE + 1) * SIDE * SIDE,
  );
  private readonly spheres = new Float64Array(this.keys.length * 4);
  private readonly outer = rectangles();
  private readonly hole = rectangles();
  private readonly neighbour = { root: 0, i: 0, j: 0 };
  private readonly cubeCentre: Vec3 = [0, 0, 0];
  private readonly centreM: Vec3 = [0, 0, 0];
  private readonly axis: Vec3 = [0, 0, 0];
  private readonly heights: [number, number] = [0, 0];
  private depth = BASE;
  private readonly hiddenTiles = new Int32Array(this.settings.leafCap);
  private readonly hiddenEdges = new Uint8Array(this.settings.leafCap);
  private readonly lastCamera = new Float64Array(3);
  private readonly lastPlanes = new Float64Array(12);
  private lastGround = NaN;
  private lastAngle = -1;
  groundHeight?: (x: number, y: number, z: number) => number;

  override select(view: SelectorView): void {
    const { domain, patchCells, cellPixels, leafCap } = this.settings;
    const [x, y, z] = view.camera;
    const distance = Math.hypot(x, y, z);
    const scale = domain.sizeM / distance;
    const ground = this.groundHeight?.(scale * x, scale * y, scale * z) ?? 0;
    this.stats.geometryMeasured = 0;
    if (
      ground === this.lastGround &&
      view.pixelAngle === this.lastAngle &&
      x === this.lastCamera[0] &&
      y === this.lastCamera[1] &&
      z === this.lastCamera[2]
    ) {
      let same = true;
      for (let h = 0; h < 12; h++)
        if (view.frustum[h] !== this.lastPlanes[h]) same = false;
      if (same) return;
    }
    this.lastGround = ground;
    this.lastAngle = view.pixelAngle;
    this.lastCamera.set(view.camera);
    this.lastPlanes.set(view.frustum);
    const hit = faceOfDirection(x, y, z);
    const focus = FACE_FRAMES[hit.face];
    const u = unwarpCoordinate(hit.s, domain.warp);
    const v = unwarpCoordinate(hit.t, domain.warp);
    const altitude = Math.max(1, distance - domain.sizeM - Math.max(0, ground));
    const ideal = Math.log2(
      (domain.sizeM * Math.PI) /
        (2 * altitude * patchCells * cellPixels * view.pixelAngle),
    );
    // Hysteresis prevents alternating between two innermost meshes at a threshold.
    if (ideal > this.depth || ideal < this.depth - 1.15) {
      this.depth = Math.min(this.maxLevel, Math.max(BASE, Math.ceil(ideal)));
    }
    this.version++;
    this.stats.drawn = this.stats.leaves = 0;
    this.stats.capHit = false;

    // Each split replaces one patch with four. Unfolding omits the missing
    // quadrant at a cube corner, so a full square bounds the total cost.
    const radius = Math.min(
      SIDE / 4,
      Math.floor(
        Math.sqrt((leafCap - 384) / (12 * Math.max(1, this.depth - BASE))),
      ),
    );
    for (const r of this.outer) {
      r.left = r.bottom = 0;
      r.right = r.top = 1 << BASE;
    }
    for (let level = BASE; level <= this.depth; level++) {
      const n = 1 << level;
      const x0 = Math.round(u * n) - n / 2,
        y0 = Math.round(v * n) - n / 2;
      const p = this.cubeCentre;
      for (let k = 0; k < 3; k++)
        p[k] = (focus.n[k] * n) / 2 + focus.u[k] * x0 + focus.v[k] * y0;
      for (let face = 0; face < 6; face++) {
        const frame = FACE_FRAMES[face],
          r = this.outer[face],
          h = this.hole[face];
        if (r.left >= r.right || r.bottom >= r.top) {
          h.left = h.bottom = h.right = h.top = 0;
          continue;
        }
        // Rotate the strip beyond a shared edge into its neighbour's axes.
        const gap = n / 2 - dot(p, frame.n);
        const cx = n / 2 + dot(p, frame.u) + gap * dot(focus.n, frame.u);
        const cy = n / 2 + dot(p, frame.v) + gap * dot(focus.n, frame.v);
        if (level === this.depth || dot(frame.n, focus.n) < 0) {
          h.left = h.right = h.top = h.bottom = 0;
        } else {
          h.left = Math.max(0, cx - radius);
          h.right = Math.min(n, cx + radius);
          h.bottom = Math.max(0, cy - radius);
          h.top = Math.min(n, cy + radius);
        }
        for (let j = r.bottom; j < r.top; j++)
          for (let i = r.left; i < r.right; i++) {
            if (contains(h, i, j)) continue;
            let mask = 0;
            if (level > BASE) {
              if (
                j === r.bottom &&
                (j > 0 || this.coarse(face, level, i, j, 0))
              )
                mask |= 1;
              if (
                i === r.right - 1 &&
                (i < n - 1 || this.coarse(face, level, i, j, 1))
              )
                mask |= 2;
              if (
                j === r.top - 1 &&
                (j < n - 1 || this.coarse(face, level, i, j, 2))
              )
                mask |= 4;
              if (i === r.left && (i > 0 || this.coarse(face, level, i, j, 3)))
                mask |= 8;
            }
            this.tile(view, this.stats.leaves, face, level, i, j, mask);
          }
      }
      this.stats.deepestLevel = level;
      for (let f = 0; f < 6; f++) {
        const r = this.outer[f],
          h = this.hole[f];
        r.left = h.left * 2;
        r.right = h.right * 2;
        r.bottom = h.bottom * 2;
        r.top = h.top * 2;
      }
    }
    const { drawn, leaves } = this.stats;
    for (let k = drawn; k < leaves; k++) {
      this.leaves[k] = this.hiddenTiles[k - drawn];
      this.masks[k] = this.hiddenEdges[k - drawn];
    }
  }

  private coarse(
    face: number,
    level: number,
    i: number,
    j: number,
    edge: number,
  ): boolean {
    const q = this.neighbour;
    neighbourCell(this.settings.domain, face, level, i, j, edge, q);
    return !contains(this.outer[q.root], q.i, q.j);
  }

  private tile(
    view: SelectorView,
    slot: number,
    face: number,
    level: number,
    i: number,
    j: number,
    mask: number,
  ): void {
    this.i[slot] = i;
    this.j[slot] = j;
    this.root[slot] = face;
    this.level[slot] = level;
    const index =
      ((level - BASE) * 6 + face) * SIDE * SIDE +
      (j % SIDE) * SIDE +
      (i % SIDE);
    const key = j * (1 << level) + i + 1;
    const s = this.spheres,
      k = 4 * index;
    if (this.keys[index] !== key) {
      this.stats.geometryMeasured++;
      this.keys[index] = key;
      const { domain, heightRanges, heightBoundM } = this.settings;
      const n = 1 << level;
      domainPoint(
        domain,
        face,
        (i + 0.5) / n,
        (j + 0.5) / n,
        this.centreM,
        this.axis,
      );
      this.heights[0] = -heightBoundM;
      this.heights[1] = heightBoundM;
      heightRanges?.nodeRange(face, level, i, j, this.heights);
      const mid = (this.heights[0] + this.heights[1]) / 2;
      for (let h = 0; h < 3; h++)
        s[k + h] = this.centreM[h] + mid * this.axis[h];
      // Each equal-angle coordinate sweeps <= pi/4n radians from the centre.
      s[k + 3] =
        ((domain.sizeM + heightBoundM) * (Math.PI / 2)) / n +
        this.heights[1] -
        mid;
    }
    const x = s[k] - view.camera[0],
      y = s[k + 1] - view.camera[1],
      z = s[k + 2] - view.camera[2];
    const f = view.frustum;
    let visible = true;
    for (let h = 0; h < 12; h += 3) {
      if (x * f[h] + y * f[h + 1] + z * f[h + 2] < -s[k + 3]) {
        visible = false;
        break;
      }
    }
    if (visible) {
      this.leaves[this.stats.drawn] = slot;
      this.masks[this.stats.drawn++] = mask;
    } else {
      const k = this.stats.leaves - this.stats.drawn;
      this.hiddenTiles[k] = slot;
      this.hiddenEdges[k] = mask;
    }
    this.stats.leaves++;
  }
}
