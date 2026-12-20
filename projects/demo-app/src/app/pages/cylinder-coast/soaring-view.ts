import { BufferGeometry, Color, Float32BufferAttribute, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import { airfield } from './airspace';
import { wrap } from './dock';
import { halfWrap, project } from './habitat';

/** Optional map overlay showing the thermal's rising core and sinking rim. */
export class SoaringView {
  private readonly segments: [number[], number[], Color][] = [];
  private readonly geometry = new BufferGeometry();
  private readonly material = new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.65, depthWrite: false });
  readonly mesh = new LineSegments(this.geometry, this.material);
  private readonly positions: Float32BufferAttribute;
  private readonly colours: Float32BufferAttribute;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private last = '';

  constructor() {
    const rise = new Color('#74f5d3'), sink = new Color('#f6ba73');
    const point = (x: number, s: number, h: number) => [x, s, h];
    for (const h of [120, 400, 800, 1200]) {
      for (const r of [250, 600]) {
        const at = (t: number) => point(900 + r * Math.cos(t), r * Math.sin(t), h);
        for (let i = 0; i < 48; i++)
          this.segments.push([at(i * Math.PI / 24), at((i + 1) * Math.PI / 24), r === 250 ? rise : sink]);
      }
      // Short arrows indicate rising air in the centre and sinking air outside it.
      for (const [dx, ds, sign] of [[0, 0, 1], [480, 0, -1], [-480, 0, -1], [0, 480, -1], [0, -480, -1]]) {
        const p = (x: number, s: number, y: number) => point(900 + dx + x, ds + s, h + y * sign);
        const colour = sign > 0 ? rise : sink;
        this.segments.push([p(0, 0, -45), p(0, 0, 45), colour],
          [p(0, 0, 45), p(-20, 0, 15), colour], [p(0, 0, 45), p(20, 0, 15), colour]);
      }
    }
    this.positions = new Float32BufferAttribute(this.segments.length * 6, 3);
    this.colours = new Float32BufferAttribute(this.segments.length * 6, 3);
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', this.colours);
    this.mesh.frustumCulled = false;
  }

  update(flat: number, shift: number, scale: number) {
    const key = `${flat}/${shift}/${scale}`;
    if (key === this.last) return;
    this.last = key;
    let n = 0;
    const map = (p: number[]) => ({
      x: airfield.x + p[0] / scale,
      s: wrap(airfield.s + p[1] / scale - shift),
      h: airfield.h + p[2] / scale,
    });
    for (const [start, end, c] of this.segments) {
      const a = map(start), b = map(end);
      if (Math.abs(a.s - b.s) > halfWrap) continue;
      project(a, flat, this.a); project(b, flat, this.b);
      this.positions.setXYZ(n, this.a.x, this.a.y, this.a.z);
      this.colours.setXYZ(n++, c.r, c.g, c.b);
      this.positions.setXYZ(n, this.b.x, this.b.y, this.b.z);
      this.colours.setXYZ(n++, c.r, c.g, c.b);
    }
    this.geometry.setDrawRange(0, n);
    this.positions.needsUpdate = this.colours.needsUpdate = true;
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
