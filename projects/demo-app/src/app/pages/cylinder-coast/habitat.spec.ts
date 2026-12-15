import { Ray, Vector3 } from 'three';
import { berth, corners, inertial, onShell, wrap } from './dock';
import { panels } from './dock-view';
import { fromFlight, halfWrap, height, project, radius, site } from './habitat';
import { Coast, indices } from './coast';

describe('cylindrical coast', () => {
  it('reads the same foundation elevation from cached patches across the cut', () => {
    const coast = new Coast();
    try {
      for (const x of [-12500, 0, 7100])
        for (const s of [-halfWrap, halfWrap - 80, 0, 4000])
          expect(berth(x, s, coast.ground).h).toBeCloseTo(berth(x, s).h, 3);
    } finally {
      coast.dispose();
    }
  });
  it('keeps a rigid frame across the cut at any elevation', () => {
    for (const s of [-halfWrap, halfWrap - 0.01, 0, 3456]) {
      const site = berth(16000, s);
      expect(site.x).toBe(15340);
      const p = corners(site).map((v) => inertial(v, 1.8, 1));
      expect(p[0].distanceTo(p[1])).toBeCloseTo(1320, 8);
      expect(p[0].distanceTo(p[2])).toBeCloseTo(960, 8);
      expect(p[0].distanceTo(p[4])).toBeCloseTo(220, 8);
    }
    expect(wrap(halfWrap * 2 - 7)).toBeCloseTo(-7, 8);
  });
  it('cuts panels at both map lips without drawing through the opening', () => {
    for (const offset of [-930, -510, -100, 0, 100, 510, 930]) {
      const site = berth(0, halfWrap + offset);
      let min = Infinity,
        max = -Infinity,
        span = 0;
      panels(site, (face) => {
        const s = face.map((p) => p.s);
        min = Math.min(min, ...s);
        max = Math.max(max, ...s);
        span = Math.max(span, Math.max(...s) - Math.min(...s));
      });
      // Upper and lower corners subtend different angles on steep sites.
      // Bound every face by the whole roof's angular footprint at that elevation.
      const fullWidth = 2 * radius * Math.atan2(480, radius - site.h - 240);
      expect(span).toBeLessThan(fullWidth);
      expect(max).toBeLessThanOrEqual(halfWrap + 1e-7);
      expect(min).toBeGreaterThanOrEqual(-halfWrap - 1e-7);
      if (Math.abs(offset) < 200) {
        expect(min).toBeCloseTo(-halfWrap, 7);
        expect(max).toBeCloseTo(halfWrap, 7);
      } else if (Math.abs(offset) > 800) expect(max - min).toBeLessThan(1500);
    }
  });
  it('inverts the grabbed arc even near the flat limit and rejects the gap', () => {
    for (const flat of [0, 0.001, 0.5, 0.999999999, 1])
      for (const s of [-halfWrap + 12, halfWrap - 12, 42]) {
        const site = { x: 450, s, h: 280 },
          p = project(site, flat);
        const origin = project({ ...site, h: 1700 }, flat);
        origin.x += 300;
        const hit = onShell(
          new Ray(origin, p.clone().sub(origin).normalize()),
          flat,
          site.h,
          1500,
        )!;
        expect(hit.s).toBeCloseTo(s, 6);
        expect(hit.x).toBeCloseTo(site.x, 6);
      }
    expect(
      onShell(
        new Ray(new Vector3(0, 1200, halfWrap + 100), new Vector3(0, -1, 0)),
        1,
        0,
        1200,
      ),
    ).toBeUndefined();
  });
  it('joins both shores on the cylinder and opens them to the full circumference', () => {
    for (let x = -16000; x <= 16000; x += 125) {
      const a = { x, s: -halfWrap, h: height(x, -halfWrap) },
        b = { x, s: halfWrap, h: height(x, halfWrap) };
      expect(a.h).toBeCloseTo(b.h, 8);
      expect(project(a, 0).distanceTo(project(b, 0))).toBeLessThan(1e-8);
      expect(project(a, 1).distanceTo(project(b, 1))).toBeCloseTo(
        2 * halfWrap,
        7,
      );
    }
  });

  it('preserves height, tangent scale and orthogonality, including the flat limit', () => {
    for (const flat of [0, 0.1, 0.5, 0.9, 0.99999999, 1])
      for (let j = 0; j <= 480; j += 17) {
        const p = site(391, j);
        const up = project({ ...p, h: p.h + 450 }, flat).sub(project(p, flat));
        const tangent = project({ ...p, s: p.s + 0.5, h: 0 }, flat).sub(
          project({ ...p, s: p.s - 0.5, h: 0 }, flat),
        );
        expect(tangent.length()).toBeCloseTo(1, 7);
        expect(up.length()).toBeCloseTo(450, 7);
        expect(tangent.dot(up)).toBeCloseTo(0, 6);
        if (!flat)
          expect(
            up
              .clone()
              .normalize()
              .dot(
                new Vector3(p.x, radius, 0).sub(project(p, flat)).normalize(),
              ),
          ).toBeCloseTo(1);
      }
  });

  it('undoes rotation across a turn without moving a fixed site', () => {
    for (const scale of [1, 10])
      for (const a of [0, Math.PI, 19]) {
        const angle = a - 0.45;
        const p = fromFlight(
          scale * 24,
          -scale * 3100 * Math.cos(angle),
          scale * 3100 * Math.sin(angle),
          a,
          scale,
        );
        expect(p.x).toBe(24);
        expect(p.s).toBeCloseTo(-0.45 * radius, 8);
        expect(p.h).toBeCloseTo(100, 8);
      }
  });

  it('keeps all boundary edges and no internal open edge at either detail', () => {
    const heights = Float32Array.from(
      { length: 49 * 49 },
      (_, i) => 50 * Math.sin(i * 0.025),
    );
    for (const fine of [true, false]) {
      const list = indices(heights, fine);
      const open = new Set<string>();
      let area = 0;
      for (let i = 0; i < list.length; i += 3) {
        const [a, b, c] = list.slice(i, i + 3);
        const y = (v: number) => Math.floor(v / 49);
        area +=
          ((y(b) - y(a)) * ((c % 49) - (a % 49)) -
            (y(c) - y(a)) * ((b % 49) - (a % 49))) /
          2;
        for (const [u, v] of [
          [a, b],
          [b, c],
          [c, a],
        ])
          if (!open.delete(v + '-' + u)) open.add(u + '-' + v);
      }
      expect(area).toBe(48 * 48);
      expect(open.size).toBe(4 * 48);
      for (const edge of open) {
        const [u, v] = edge.split('-').map(Number);
        expect([1, 49]).toContain(Math.abs(u - v));
      }
    }
  });
});
