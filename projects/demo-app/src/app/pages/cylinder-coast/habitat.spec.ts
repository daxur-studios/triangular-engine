import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { DemoCameraFrame } from 'triangular-engine/demo-kit';
import { berth, corners, inertial, onShell, wrap } from './dock';
import { apron, carriage, panels } from './dock-view';
import { Shuttle } from './shuttle';
import {
  dx,
  dz,
  wallCameraFrame,
  fromFlight,
  halfWrap,
  height,
  nz,
  project,
  radius,
  site,
} from './habitat';
import { hoopMPa, sizes, shells, Hull } from './hull';
import { launches, Shore } from './waterway';
import { actorSite } from './actor-view';
import { Airplane, airfield, assistedPower, strip, stripWidth } from './airfield';
import { Airspace } from './airspace';
import { flightFrame } from './soaring-weather';
import { CommandBatch } from '@daxur-studios/ribcage';
import { local } from './dock';
import { Coast, indices } from './coast';
import { HabitatAirVolume } from 'triangular-engine/atmosphere';
import { halfLength as extent } from './habitat';
import { weatherCell, cloudBounds, profiles } from './weather';
import { soil } from './woodland';
import { GroundWindow, Route, ring } from './route';

describe('cylindrical coast', () => {
  it('keeps the shot level against the projected wall through a moving cut and a full lap', () => {
    const frame = new DemoCameraFrame();
    const camera = new PerspectiveCamera(52, 1600 / 960, 0.1, 160000);
    camera.setViewOffset(1600, 960, 0, -0.065 * 960, 1600, 960);
    for (let i = 0; i <= 120; i++) {
      const s = wrap(2 * halfWrap * i / 120 - 500 * Math.sin(i / 7));
      const f = Math.sin(i * Math.PI / 120) ** 2;
      const p = (h: number) => project({ x: 30, s, h }, f);
      const normal = p(1).sub(p(0)).normalize();
      const { back, up } = wallCameraFrame(frame, s, f).orbit(1.2, 0.17);
      expect(back.dot(normal)).toBeCloseTo(Math.sin(0.17), 9);
      expect(up.dot(normal)).toBeCloseTo(Math.cos(0.17), 9);
      expect(up.clone().cross(back).dot(normal)).toBeCloseTo(0, 9);
      camera.position.copy(p(0)).addScaledVector(back, 52);
      camera.up.copy(up);
      camera.lookAt(p(0));
      camera.updateMatrixWorld();
      // A ray parallel to the water should hit the same screen row even with a lens shift.
      const level = back.projectOnPlane(normal).negate().add(camera.position);
      expect((1 - level.project(camera).y) / 2).toBeCloseTo(0.389, 3);
    }
  });
  it('tracks the wall bearing with opposite signs in the two runway bases', () => {
    for (const { scale } of sizes) {
      const pivot = (radius - airfield.h) * scale;
      const angle = Math.PI / 24;
      const axial = flightFrame(pivot, angle, 0.1, false, true);
      const lap = flightFrame(pivot, angle, 0.1, true, true);
      expect(axial.cylinder).toEqual({ axis: 'z', radius: pivot, bearing: angle });
      expect(lap.cylinder).toEqual({ axis: 'x', radius: pivot, bearing: -angle });
      expect(flightFrame(pivot, angle, 0.1, false, false).cylinder).toBeUndefined();
    }
  });
  it('keeps the steel scenarios below the example hoop allowance and flags the future case', () => {
    expect(sizes.map((s) => s.scale * radius)).toEqual([
      800, 1600, 3200, 32000,
    ]);
    for (const { scale } of sizes.slice(0, 3))
      expect(hoopMPa(scale)).toBeLessThan(345);
    expect(hoopMPa(10)).toBeGreaterThan(690);
  });
  it('closes both ends, changes shell recipes and clips only in section view', () => {
    const hull = new Hull();
    const counts = new Set<number>();
    for (const [i] of shells.entries()) {
      hull.update('Exterior', i, 0, 0.25);
      expect(hull.mesh.rotation.x).toBe(-0.25);
      expect(hull.section.enabled).toBeFalse();
      const geometry = hull.mesh.geometry;
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.min.x).toBeLessThan(-extent);
      expect(geometry.boundingBox!.max.x).toBeGreaterThan(extent);
      counts.add(geometry.getAttribute('position').count);
      hull.update('Section', i, halfWrap, 0.25);
      expect(hull.section.enabled).toBeTrue();
      expect(hull.mesh.rotation.x).toBeCloseTo(Math.PI);
      expect(
        hull.section.clippingPlanes[0].distanceToPoint(
          project({ x: 0, s: 0, h: 0 }, 0),
        ),
      ).toBeGreaterThan(0);
    }
    expect(counts.size).toBe(shells.length);
    hull.update('End', 0, 0, 0);
    expect(hull.mesh.visible).toBeFalse();
    hull.dispose();
  });
  it('allows full takeoff power and trims the engine without overriding a lower request', () => {
    expect(assistedPower(1, 35)).toBe(1);
    expect(assistedPower(1, 39)).toBeCloseTo(0.41);
    expect(assistedPower(1, 40)).toBeCloseTo(0.18);
    expect(assistedPower(0.1, 40)).toBe(0.1);
    expect(assistedPower(0, 25)).toBe(0);
    expect(assistedPower(1, 45)).toBe(0);
  });
  it('keeps the runway axial, the right wing against spin and the airframe in metres', () => {
    for (const { scale } of sizes) {
      const plane = Object.assign(Object.create(Airplane.prototype), {
        scale,
        ground: new Airspace(new Route(berth()), scale),
      });
      const centre = actorSite(plane, 0, 0, strip / 2);
      expect(centre).toEqual(airfield);
      const wing = actorSite(plane, 14, 0, strip / 2);
      expect(wing.s).toBeLessThan(centre.s);
      expect(
        project(wing, 0).distanceTo(project(centre, 0)) * scale,
      ).toBeCloseTo(14, 6);
      expect(actorSite(plane, 0, 0, 0)).toEqual(
        local(airfield, -strip / 2 / scale, 0, 0),
      );
    }
  });
  it('ends the elevated runway at both thresholds and both shoulders', () => {
    for (const { scale } of sizes) {
      const air = new Airspace(new Route(berth()), scale);
      for (const z of [0, strip])
        for (const sign of [-1, 1]) {
          const edge = (sign * stripWidth) / 2;
          air.prepare(new CommandBatch(), edge, z);
          expect(air.height(edge, z)).toBe(0);
          expect(air.height(edge + sign * 4, z)).toBeLessThan(-1);
          expect(air.height(edge, z + (z ? 4 : -4))).toBeLessThan(-1);
        }
    }
  });
  it('samples graded coast vertices at the seam and after a full rotation', () => {
    const route = new Route(berth());
    for (const { scale } of sizes)
      for (const j of [-240, 0, 59, 240, 480]) {
        const air = new Airspace(route, scale);
        air.angle = (airfield.s - j * dz) / radius;
        air.prepare(new CommandBatch(), 0, strip / 2);
        expect(air.height(0, strip / 2)).toBeCloseTo(
          (route.vertex(0, j) - airfield.h) * scale,
          5,
        );
      }
  });
  it('keeps physical positions unchanged across an airborne change of basis', () => {
    for (const { scale } of sizes) {
      const ground = new Airspace(new Route(berth()), scale);
      const plane = Object.assign(Object.create(Airplane.prototype), {
        scale,
        ground,
      });
      const r = ground.pivot - 45,
        x = -0.16 * r;
      const before = actorSite(plane, x, 45, 550);
      const t = ground.reorient(new CommandBatch(), x, 45);
      expect(t).toBeLessThan(0);
      const after = actorSite(
        plane,
        x * Math.cos(t) - r * Math.sin(t),
        ground.pivot - r * Math.cos(t) - x * Math.sin(t),
        550,
      );
      expect(after.x).toEqual(before.x);
      expect(after.h).toBeCloseTo(before.h, 7);
      expect(after.s).toBeCloseTo(before.s, 7);
    }
  });
  it('keeps the full cloud ellipsoid inside the tighter proxy while bending', () => {
    let largest = 0;
    for (const { size } of profiles)
      for (const f of [0, 0.1, 0.4, 0.75, 0.99, 1]) {
        const bounds = cloudBounds(size, (1 - f) / radius);
        const centre = 650 + size.y / 2;
        for (let i = 0; i <= 30; i++)
          for (let j = 0; j < 60; j++) {
            const a = (Math.PI * i) / 30,
              b = (Math.PI * j) / 30;
            const p = project(
              {
                x: (Math.cos(b) * Math.sin(a) * size.x) / 2,
                h: centre + (Math.cos(a) * size.y) / 3,
                s: (Math.sin(b) * Math.sin(a) * size.z) / 2,
              },
              f,
            );
            largest = Math.max(
              largest,
              (2 * Math.abs(p.x)) / bounds.x,
              (2 * Math.abs(p.y - centre)) / bounds.y,
              (2 * Math.abs(p.z)) / bounds.z,
            );
          }
      }
    expect(largest).toBeLessThan(1);
  });
  it('mixes mirrored banks and four baked profiles around the habitat', () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++) {
        const { kind, mirror, strength } = weatherCell(i, j);
        if (strength > 0) kinds.add(kind + '/' + mirror);
      }
    expect(kinds.size).toBe(8);
  });
  it('roots the forest in the two rendered triangles, including their shared diagonal', () => {
    expect(soil(1, 5, 9, 17, 0.25, 0.25)).toBe(4);
    expect(soil(1, 5, 9, 17, 0.75, 0.75)).toBe(12);
    expect(soil(1, 5, 9, 17, 0.5, 0.5)).toBe(7);
  });

  it('keeps interior air and shadow addresses through every bend and both map lips', () => {
    const air = new HabitatAirVolume(radius, extent);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++) {
        const { x, s } = weatherCell(i, j);
        for (const flat of [0, 0.33, 0.999999, 1])
          for (const shift of [0, halfWrap, halfWrap * 1.9]) {
            const station = wrap(s - shift);
            air.setUnroll(flat);
            expect(
              air.contains(project({ x, s: station, h: 1250 }, flat)),
            ).toBeTrue();
            const row =
              (wrap(station + shift) + halfWrap - 1580 * Math.sin(i * 13 + 1)) /
              ((2 * halfWrap) / 6);
            expect((Math.floor(row) + 6) % 6).toBe(j);
            expect(Math.floor((x + 16000) / 4000)).toBe(i);
          }
      }
    expect(air.contains(new Vector3(25000, 0, 0))).toBeFalse();
  });
  it('resumes the contact window without a second frame move or early terrain edit', () => {
    const route = new Route(berth());
    const patch = new GroundWindow();
    const restored = new GroundWindow();
    const cmd = {
      sendMove: jasmine.createSpy('move'),
      setTerrain: jasmine.createSpy('terrain'),
      allTerrainHeights: jasmine.createSpy('heights'),
    };
    const prepare = (window: GroundWindow, x: number, z: number) =>
      window.prepare(cmd as unknown as CommandBatch, route, 1, x, 0, z);
    restored.restore(JSON.parse(JSON.stringify(patch.save())));
    prepare(restored, 0, 0);
    expect(cmd.setTerrain).not.toHaveBeenCalled();
    prepare(patch, 0, route.axis * Math.tan(((2 * Math.PI) / 48) * 2));
    restored.restore(JSON.parse(JSON.stringify(patch.save())));
    expect(restored.station).toBeCloseTo(ring / 24, 8);
    prepare(restored, 23, 0);
    expect(cmd.sendMove).toHaveBeenCalledTimes(1);
    expect(cmd.setTerrain).toHaveBeenCalledTimes(1);
    prepare(restored, 24, 0);
    expect(cmd.setTerrain).toHaveBeenCalledTimes(2);
  });

  it('samples the ungraded hills beyond the shoulders in either travel direction', () => {
    const dock = berth(),
      route = new Route(dock);
    const patch = new GroundWindow();
    let centre = NaN;
    const cmd = {
      sendMove: () => {},
      setTerrain: () => {},
      allTerrainHeights: (samples: Float64Array) => {
        centre = samples[(samples.length - 1) / 2];
      },
    } as unknown as CommandBatch;
    // 750 metres is exactly 18 columns. Every sector is ten whole rows.
    for (const side of [1, -1]) {
      patch.reset();
      for (let step = 1; step <= 48; step++) {
        const s = (side * step * ring) / 48;
        const r = radius - Math.max(0, height(750, dock.s + s));
        const a = (s - patch.station) / radius;
        patch.prepare(
          cmd,
          route,
          1,
          750,
          route.axis - r * Math.cos(a),
          r * Math.sin(a),
        );
        if (Math.abs(patch.station - s) < 1e-5) {
          expect(centre).toBeCloseTo(route.axis - r, 6);
        }
      }
    }
  });
  it('joins the graded ground to both ends of a tangent roof and repeats across a turn', () => {
    for (const dock of [
      berth(),
      berth(1300, 3850),
      berth(-700, -halfWrap + 60),
    ]) {
      const route = new Route(dock);
      const i = Math.round(dock.x / dx);
      for (let j = -nz / 2; j < nz / 2; j += 7) {
        expect(route.vertex(i, j)).toBeCloseTo(route.vertex(i, j + nz), 8);
        expect(route.vertex(i + 12, j)).toBeCloseTo(
          Math.max(0, height((i + 12) * dx, j * dz)),
          8,
        );
      }
      for (const side of [-1, 1]) {
        const edge = dock.s + radius * Math.atan2(side * 480, route.axis);
        const j = Math.floor(edge / dz);
        for (const k of [j, j + 1]) {
          const r = radius - route.vertex(i, k);
          expect(r * Math.cos((k * dz - dock.s) / radius)).toBeCloseTo(
            route.axis,
            7,
          );
        }
      }
      expect(wrap(dock.s + ring + 0.5)).toBeCloseTo(wrap(dock.s + 0.5), 6);
    }
  });
  it('renders the same fine heights as the contact source and restores the coast after a move', () => {
    const coast = new Coast();
    const patch = coast.patches[8];
    const position = patch.mesh.geometry.getAttribute('position');
    const original = position.getY(42 * 49 + 1);
    try {
      const route = new Route(berth());
      coast.fit(route);
      for (let j = 0; j <= 48; j += 3)
        for (let i = 0; i <= 14; i++)
          expect(position.getY(j * 49 + i)).toBeCloseTo(
            route.vertex(i, j - nz / 2),
            4,
          );
      coast.fit(new Route(berth(3000)));
      expect(position.getY(42 * 49 + 1)).toBe(original);
    } finally {
      coast.dispose();
    }
  });
  it('preserves the full driveable roof area when the cut moves through the apron', () => {
    for (const offset of [-700, -312, 0, 178, 650]) {
      const dock = berth(0, halfWrap + offset);
      let area = 0;
      panels(
        dock,
        (face, paint, light) => {
          if (paint !== '#465c70' || light !== 1) return;
          const points = face.map((p) => inertial(p, -dock.s / radius, 1));
          area += Math.abs(
            (points[1].x - points[0].x) * (points[3].z - points[0].z),
          );
        },
        apron,
      );
      expect(area).toBeCloseTo(1320 * 960, 4);
    }
  });
  it('splits the shuttle on a moving cut without stretching faces across the opening', () => {
    const shuttle = new Shuttle(1);
    const station =
      radius * Math.atan2(shuttle.centre.z, radius - 80 - shuttle.centre.y);
    for (const offset of [-200, -15, 0, 15, 200]) {
      let min = Infinity,
        max = -Infinity,
        widest = 0;
      const site = { x: 0, s: wrap(halfWrap - station + offset), h: 80 };
      panels(
        site,
        (face) => {
          const z = face.map((v) => v.s);
          widest = Math.max(widest, Math.max(...z) - Math.min(...z));
          min = Math.min(min, ...z);
          max = Math.max(max, ...z);
        },
        carriage(shuttle),
      );
      expect(widest).toBeLessThan(20);
      if (Math.abs(offset) < 100) {
        expect(min).toBeCloseTo(-halfWrap, 6);
        expect(max).toBeCloseTo(halfWrap, 6);
      } else expect(max - min).toBeLessThan(110);
    }
  });
  it('keeps the flat-map pin at the same address and only splits the intersected tile row', () => {
    const coast = new Coast();
    const camera = new PerspectiveCamera();
    const anchor = coast.anchor;
    try {
      for (const angle of [0, 0.1, 36, 148.6, 180, 359.9, 360]) {
        const shift = (angle * halfWrap) / 180;
        coast.update(camera, 1080, 1, anchor, true, shift);
        expect(coast.visible).toBe(angle % 36 === 0 ? 160 : 176);
        expect(coast.pin.position.z).toBeCloseTo(wrap(anchor.s - shift), 7);
        expect(coast.anchor).toBe(anchor);
      }
    } finally {
      coast.dispose();
    }
  });
  it("keeps a submerged route from the river mouth to the lake", () => {
    const shore = new Shore();
    for (let x = launches.Mouth.x; x <= launches.Lake.x; x += 2)
      expect(shore.bed(x, launches.Mouth.s)).toBeLessThan(-10);
    expect(shore.bed(7600, -560)).toBeGreaterThan(0);
    expect(shore.bed(7600, -560 + 2 * halfWrap)).toBeCloseTo(shore.bed(7600, -560), 6);
  });
  it("refines the launch waterlines without holes or inverted triangles", () => {
    const coast = new Coast();
    try {
      let tiles = 0;
      for (const { mesh, extra } of coast.patches) {
        if (!extra) continue;
        tiles++;
        const p = mesh.geometry.getAttribute("position");
        const bed = mesh.geometry.getAttribute("bed");
        for (let n = 0; n < p.count; n++)
          if (Math.abs(p.getY(n) - Math.max(0, bed.getX(n))) > 0.0001)
            fail("Water rises over the bed");
        const index = mesh.geometry.index!;
        let area = 0;
        for (let i = index.count - extra; i < index.count; i += 3) {
          const a = index.getX(i),
            b = index.getX(i + 1),
            c = index.getX(i + 2);
          const twice =
            (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
            (p.getZ(c) - p.getZ(a)) * (p.getX(b) - p.getX(a));
          if (!(twice > 0)) fail("Invalid waterline winding");
          area += twice / 2;
          if (
            Math.abs(p.getX(a) - 6000) < 20 &&
            Math.abs(p.getZ(a) - 38) < 12
          ) {
            const span =
              Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) -
              Math.min(p.getZ(a), p.getZ(b), p.getZ(c));
            // At ten times reference scale keep the chord error below 11 mm.
            if ((10 * span * span) / (8 * radius) > 0.011)
              fail("Coarse water at the boat");
          }
        }
        expect(Math.abs(area / (48 * dx * 48 * dz) - 1)).toBeLessThan(0.00001);
      }
      expect(tiles).toBeGreaterThan(1);
    } finally {
      coast.dispose();
    }
  });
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
