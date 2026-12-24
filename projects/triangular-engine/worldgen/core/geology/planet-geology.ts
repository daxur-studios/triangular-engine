import { createSeededRandom } from '../seeded-random';
import { cross, dot, IVec3, normalize } from '../vec3';
import { EventKind, SLOT, SphereBins, STRIDE } from './geology-events';
import { fbm3, hashLattice, noise3, rehash, smooth, UNIT } from './geology-math';
import { GEOLOGY_PROFILES, IGeologyConfig, ResolvedGeologyConfig, resolveGeologyConfig } from './geology-profile';

/** What the ground at a point is made of or shaped by. The youngest dominant feature wins. */
export type GeologyUnit = 'highland' | 'mare' | 'crater_floor' | 'crater_wall' | 'crater_peak' | 'ejecta' | 'channel' | 'ridge' | 'dome';
export const GEOLOGY_UNITS: readonly GeologyUnit[] =
  ['highland', 'mare', 'crater_floor', 'crater_wall', 'crater_peak', 'ejecta', 'channel', 'ridge', 'dome'];

export interface IGeologySample {
  /** Metres above the datum sphere. */
  elevationM: number;
  /** Index into {@link GEOLOGY_UNITS}. */
  unit: number;
  /** Suggested linear albedo, from dark lava to fresh crater rays. */
  albedo: number;
  /** 0 on ground reset recently, 1 on saturated ancient ground. */
  exposure: number;
}

export type GeologyFeatureKind = 'basin' | 'crater' | 'secondary' | 'mare' | 'wrinkle_ridge' | 'rille' | 'graben' | 'scarp' | 'dome' | 'rays';

/** One placed feature. Dimensions are metres on the configured body. */
export interface IGeologyFeature {
  readonly id: number;
  readonly kind: GeologyFeatureKind;
  readonly center: IVec3;
  /** Rim radius, or half the length of a path. */
  readonly radiusM: number;
  /** Position in the body's history, 0 oldest to 1 youngest. */
  readonly time: number;
  /** Unit directions along a ridge, rille, graben or scarp. */
  readonly path?: readonly IVec3[];
}

export interface IPlanetGeology {
  readonly config: ResolvedGeologyConfig;
  /** Placed features, oldest first. Smaller craters exist only as a function of position. */
  readonly features: readonly IGeologyFeature[];
  /** Bytes held by the packed history and its spatial index. Excludes `features`. */
  readonly packedBytes: number;
  /**
   * Height in metres above the datum along a direction. `footprintM` is the sample spacing: craters too small for it
   * fade out. Use one fixed value for everything that must agree, such as collision and the ground drawn beneath it.
   */
  elevationM(direction: IVec3, footprintM?: number): number;
  /** Height plus surface properties. Pass `out` to avoid allocating. */
  sample(direction: IVec3, footprintM?: number, out?: IGeologySample): IGeologySample;
}

interface IPending {
  readonly time: number;
  readonly kind: GeologyFeatureKind;
  readonly center: IVec3;
  readonly radiusKm: number;
  readonly path?: readonly IVec3[];
  /** Appends the feature's events, reading any older ground it needs. */
  readonly write: () => void;
}

interface ICraterShape { depth: number; rim: number; floor: number; peak: number; ring: number }

/** Lattice spacing over the largest crater in it. Keeps a crater's reach within the eight nearest lattice points. */
const LATTICE_PER_DIAMETER = 1.88;
const SMALL_REACH = 1.5;
/** Turns 16 hash bits into a fraction. */
const HALF = 1 / 65536;
const BIN_RADIANS = Math.PI / 180;
const TURN = 2 * Math.PI;
/** Distance from the centre at which each event kind stops acting, in radii. */
const REACH = { [EventKind.Crater]: 2.4, [EventKind.Mare]: 1.45, [EventKind.Dome]: 1, [EventKind.Rays]: 11 } as const;

/** Noise octaves worth computing: those finer than the sample spacing would only add speckle. */
function octavesFor(wavelengthKm: number, most: number, footprintKm: number): number {
  if (footprintKm * 2 ** most <= wavelengthKm) return most;
  return Math.max(1, Math.min(most, 1 + Math.floor(Math.log2(wavelengthKm / footprintKm))));
}

/**
 * Builds a body's geology as an ordered history: basins, old craters, lava plains, faults and channels, then young
 * craters. Each event acts on the ground left by older ones, so craters erase what they hit and lava buries low ground.
 * Everything is a function of position on the sphere. No feature is tied to, or clipped by, a map cell.
 */
export function buildPlanetGeology(input: IGeologyConfig): IPlanetGeology {
  const config = resolveGeologyConfig(input);
  const profile = GEOLOGY_PROFILES[config.body];
  const R = profile.referenceRadiusKm;
  const seed = Math.imul(config.seed + 1, 0x9e3779b1) | 0;
  const rng = createSeededRandom(seed ^ 0x51ed27);
  const metresPerKm = config.radiusM / R;
  const near = config.nearSide;

  // --- Packed history -------------------------------------------------------------------------------------------
  let data = new Float64Array(STRIDE * 16384), kinds = new Uint8Array(16384), owners = new Int32Array(16384);
  let events = 0;
  const bins = new SphereBins(BIN_RADIANS);
  const building: number[][] = Array.from({ length: bins.count }, () => []);
  let packed: { offsets: Int32Array; items: Int32Array } | undefined;
  let list: ArrayLike<number> = [], listStart = 0, listEnd = 0;

  const push = (kind: EventKind, owner: number, center: IVec3, reachKm: number, values: readonly number[]): void => {
    if (events === kinds.length) {
      const [oldData, oldKinds, oldOwners] = [data, kinds, owners];
      data = new Float64Array(oldData.length * 2); data.set(oldData);
      kinds = new Uint8Array(oldKinds.length * 2); kinds.set(oldKinds);
      owners = new Int32Array(oldOwners.length * 2); owners.set(oldOwners);
    }
    data.set(values, events * STRIDE);
    kinds[events] = kind;
    owners[events] = owner;
    const event = events++;
    bins.visit(center, reachKm / R, (bin) => building[bin]!.push(event));
  };

  // --- Surface function -----------------------------------------------------------------------------------------
  const levels: { size: number; low: number; seed: number; ageing: number }[] = [];
  // Overlapping size ranges give twice the density one lattice can hold.
  for (let top = profile.craterDiameterKm[0]; (top / 2) * metresPerKm >= config.minFeatureM; top *= Math.SQRT1_2) {
    levels.push({
      size: top * LATTICE_PER_DIAMETER, low: top / 2, seed: (seed + 7919 * (levels.length + 1)) | 0,
      // Small craters reach equilibrium quickly, so only the larger ones reveal how old a surface is.
      ageing: smooth(Math.log(0.12), Math.log(5), Math.log(top)),
    });
  }

  let outHeight = 0, outUnit = 0, outAlbedo = 0, outExposure = 0;

  /** Evaluates the history at a point in reference kilometres. Results land in the `out*` variables. */
  const evaluate = (x: number, y: number, z: number, footprintKm: number, small: boolean, paint: boolean): void => {
    const ux = x / R, uy = y / R, uz = z / R;
    let h = -0.5 * profile.dichotomyKm * (ux * near.x + uy * near.y + uz * near.z)
      + 2.2 * fbm3(x / 850, y / 850, z / 850, seed + 11, 3, 0.5)
      + 2.4 * fbm3(x / 95, y / 95, z / 95, seed + 23, octavesFor(95, 6, footprintKm), 0.55);
    let unit = 0, exposure = 1;
    let albedo = paint ? 0.155 + 0.022 * noise3(x / 240, y / 240, z / 240, seed + 31) : 0;

    for (let i = listStart; i < listEnd; i++) {
      const event = list[i]!, o = event * STRIDE, kind = kinds[event] as EventKind;
      if (kind === EventKind.Crater || kind === EventKind.Mare || kind === EventKind.Dome || kind === EventKind.Rays) {
        const dx = x - data[o]! * R, dy = y - data[o + 1]! * R, dz = z - data[o + 2]! * R;
        const radius = data[o + SLOT.radius]!;
        const chord = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (chord >= radius * REACH[kind] || (kind === EventKind.Rays && !paint)) continue;
        const distance = radius > 60 ? 2 * R * Math.asin(chord / (2 * R)) : chord;
        const tag = data[o + SLOT.tag]!;
        const inverse = chord > 1e-9 ? 1 / chord : 0;
        const ax = dx * inverse, ay = dy * inverse, az = dz * inverse;

        if (kind === EventKind.Crater) {
          const depth = data[o + SLOT.depth]!, rim = data[o + SLOT.rim]!, floor = data[o + SLOT.floor]!, wear = data[o + SLOT.wear]!;
          const flat = floor > 0.05;
          // Outside the rim this noise varies with bearing only. Inside it varies with position, which avoids spokes.
          const k = chord < radius ? 1 / radius : inverse, bx = dx * k, by = dy * k, bz = dz * k;
          let warp = 1 + 0.07 * noise3(bx * 1.9 + tag, by * 1.9, bz * 1.9, seed + 41);
          if (flat) warp += 0.04 * noise3(bx * 6 + tag, by * 6, bz * 6, seed + 43);
          const q = distance / (radius * warp);
          if (q >= 2.4) continue;
          const inside = 1 - smooth(0.8, 1.3, q);
          h += (data[o + SLOT.level]! - h) * inside;

          let fresh: number;
          if (q < 1) {
            const t = q <= floor ? 0 : (q - floor) / (1 - floor);
            fresh = rim - depth * (1 - t * t * (1.6 - 0.6 * t));
            // Slumped terraces step down the wall of a large crater.
            if (flat && t > 0) fresh += depth * 0.2 * t * (1 - t) * Math.sin(t * 15 + 5 * noise3(bx * 4 + tag, by * 4, bz * 4, seed + 47));
          } else {
            fresh = (rim / (q * q * q)) * (1 - smooth(1.3, 2.4, q));
          }
          const soft = -(depth - rim) * (1 - smooth(floor * 0.7, 1.08, q)) + rim * Math.exp(-(((q - 1) / 0.24) ** 2));
          h += fresh + (soft - fresh) * wear;

          let onPeak = false;
          const peak = data[o + SLOT.peak]!, ring = data[o + SLOT.ring]!;
          if (peak > 0) {
            const d = ring > 0 ? (q - ring) / 0.075 : q / 0.19;
            if (d > -3 && d < 3) {
              const f = 9 / radius;
              const bump = peak * Math.exp(-d * d) * (0.7 + 0.7 * fbm3(dx * f + tag, dy * f, dz * f, seed + 53, 4, 0.5));
              h += bump;
              onPeak = bump > peak * 0.35;
            }
          }
          const texture = (1 - 0.85 * wear) * smooth(floor * 0.6, 1, q) * (1 - smooth(1.2, 2, q));
          if (texture > 0.02) {
            const f = 5 / radius;
            const rough = texture - 0.02;
            h += rough * depth * 0.075 * fbm3(x * f, y * f, z * f, seed + 59, octavesFor(radius / 5, 6, footprintKm), 0.5);
            // Basin ejecta scours radial grooves.
            if (radius > 140 && q > 1) h += rough * 0.45 * smooth(1, 1.2, q) * noise3(ax * 15 + tag, ay * 15, az * 15, seed + 61);
          }
          exposure += (data[o + SLOT.retain]! - exposure) * (1 - smooth(1.05, 1.9, q)) * (1 - 0.5 * wear);
          if (radius < 140) {
            if (onPeak) unit = 4;
            else if (q < Math.max(floor, 0.3)) unit = 2;
            else if (q < 1.12) unit = 3;
            else if (q < 1.7 && wear < 0.5) unit = 5;
          } else if (q < 1.12) {
            unit = 0;
          }
          albedo += (0.165 - albedo) * inside * 0.85;
          // Fresh rock is bright until space weathering darkens it.
          const glow = 0.16 - 0.5 * wear;
          if (paint && glow > 0) albedo += glow * (1 - smooth(0.9, 2.2, q)) * (0.75 + 0.35 * noise3(bx * 6 + tag, by * 6, bz * 6, seed + 67));
        } else if (kind === EventKind.Mare) {
          const f = 2.2 / radius;
          const q = distance / radius + 0.3 * fbm3(x * f + tag, y * f, z * f, seed + 71, 5, 0.55);
          const level = data[o + SLOT.level]! - 6 * smooth(0.86, 1.25, q) + 0.25 * fbm3(x / 45, y / 45, z / 45, seed + 73, octavesFor(45, 5, footprintKm), 0.59);
          const above = level - h;
          if (above > -0.05) {
            const m = smooth(-0.05, 0.05, above);
            h += above * m;
            exposure += (data[o + SLOT.retain]! - exposure) * m;
            if (paint) albedo += (0.068 + 0.016 * noise3(x / 190 + tag, y / 190, z / 190, seed + 79) - albedo) * m;
            if (m > 0.5) unit = 1;
          }
        } else if (kind === EventKind.Dome) {
          const q = distance / radius, k = 1 - q * q;
          h += data[o + SLOT.depth]! * (k * k - 0.4 * (1 - smooth(0.06, 0.15, q)));
          if (q < 0.7) unit = 8;
        } else {
          const q = distance / radius, f = 1.6 / radius;
          const streak = noise3(ax * 7 + tag, ay * 7, az * 7, seed + 83) + 0.35 * noise3(ax * 19 + tag, ay * 19, az * 19, seed + 89);
          const patch = 0.75 + 0.5 * noise3(x * f, y * f, z * f, seed + 97);
          albedo += 0.12 * data[o + SLOT.depth]! * smooth(0.12, 0.62, streak) * patch * (1 - smooth(1.5, 11, q)) * smooth(0.9, 1.4, q);
        }
        continue;
      }

      // A path: use only the nearest of its segments, so joints add no bumps.
      const owner = owners[event]!;
      let best = Infinity, side = 0, taper = 0, width = 1, height = 0;
      let next = i;
      for (; next < listEnd && owners[list[next]!] === owner; next++) {
        const s = list[next]! * STRIDE;
        const sx = data[s]! * R, sy = data[s + 1]! * R, sz = data[s + 2]! * R;
        const ex = data[s + 3]! * R - sx, ey = data[s + 4]! * R - sy, ez = data[s + 5]! * R - sz;
        const px = x - sx, py = y - sy, pz = z - sz;
        let t = (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = px - ex * t, qy = py - ey * t, qz = pz - ez * t;
        const d = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (d < best) {
          best = d;
          side = qx * (ey * uz - ez * uy) + qy * (ez * ux - ex * uz) + qz * (ex * uy - ey * ux) < 0 ? -1 : 1;
          taper = data[s + SLOT.startTaper]! + (data[s + SLOT.endTaper]! - data[s + SLOT.startTaper]!) * t;
          width = data[s + SLOT.width]!;
          height = data[s + SLOT.height]!;
        }
      }
      i = next - 1;
      const q = best / width;
      if (q >= 3) continue;
      if (kind === EventKind.Ridge) {
        const f = 1 / (width * 2.2), g = 1 / (width * 5);
        const crest = (side * q - 0.45 * noise3(x * f, y * f, z * f, seed + 101 + owner)) / 0.3;
        const pinch = 0.65 + 0.5 * noise3(x * g, y * g, z * g, seed + 103);
        const bump = height * taper * pinch * (0.5 * Math.exp(-q * q) + 0.5 * Math.exp(-crest * crest)) * (1 - smooth(2, 3, q));
        h += bump;
        if (bump > height * 0.3) unit = 7;
      } else if (kind === EventKind.Scarp) {
        const s = side < 0 ? q : q / 0.3;
        h += height * taper * Math.exp(-s * s) * (1 - smooth(2, 3, q));
      } else {
        // Rilles are rounded lava channels. Grabens are flat floored blocks between two faults.
        const cut = kind === EventKind.Rille ? 1 - smooth(0.1, 0.55, q) : 1 - smooth(0.34, 0.52, q);
        h -= height * taper * cut;
        if (cut * taper > 0.4) unit = 6;
      }
    }

    if (small) {
      for (let i = 0; i < levels.length; i++) {
        const level = levels[i]!;
        const fade = footprintKm > 0 ? smooth(1.5, 3, level.low / footprintKm) : 1;
        if (fade === 0) break;
        h += fade * smallCraters(x, y, z, level.size, level.low, level.seed, 1 - (1 - exposure) * level.ageing);
      }
    }
    outHeight = h; outUnit = unit; outAlbedo = albedo; outExposure = exposure;
  };

  /**
   * Craters below the placed sizes, computed from a hashed 3D lattice around the surface with nothing stored. Only
   * lattice points within a thin shell count. They are projected onto the sphere, giving even density without seams.
   */
  const smallCraters = (x: number, y: number, z: number, size: number, low: number, levelSeed: number, density: number): number => {
    const gx = x / size, gy = y / size, gz = z / size, shell = R / size;
    const ux = x / R, uy = y / R, uz = z / R;
    // Half a lattice cell's extent along the local vertical, plus the shell and a little for curvature.
    const reachUp = 0.5 * (Math.abs(ux) + Math.abs(uy) + Math.abs(uz)) + 0.25 + 3 / shell;
    const x0 = Math.floor(gx - 0.5), y0 = Math.floor(gy - 0.5), z0 = Math.floor(gz - 0.5);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const ix = x0 + (c & 1), iy = y0 + ((c >> 1) & 1), iz = z0 + (c >> 2);
      const up = ux * (ix + 0.5) + uy * (iy + 0.5) + uz * (iz + 0.5) - shell;
      if (up > reachUp || up < -reachUp) continue;
      const first = hashLattice(ix, iy, iz, levelSeed), second = rehash(first);
      const keep = (first >>> 16) * HALF;
      if (keep >= density) continue;
      let cx = ix + (first & 0xffff) * HALF, cy = iy + (second >>> 16) * HALF, cz = iz + (second & 0xffff) * HALF;
      const tx = cx - gx, ty = cy - gy, tz = cz - gz;
      // Too far to matter even before the point is pulled onto the surface. Rejects most candidates cheaply.
      if (tx * tx + ty * ty + tz * tz > 0.24) continue;
      const length2 = cx * cx + cy * cy + cz * cz;
      if (length2 < (shell - 0.25) * (shell - 0.25) || length2 > (shell + 0.25) * (shell + 0.25)) continue;
      const pull = shell / Math.sqrt(length2);
      cx = (cx * pull - gx) * size; cy = (cy * pull - gy) * size; cz = (cz * pull - gz) * size;
      const third = rehash(second);
      const radius = (0.5 * low) / Math.sqrt(1 - 0.75 * third * UNIT);
      const d2 = cx * cx + cy * cy + cz * cz, reach = radius * SMALL_REACH;
      if (d2 >= reach * reach) continue;
      const youth = rehash(third) * UNIT;
      const wear = 1 - 0.85 * youth * Math.sqrt(youth);
      const q = Math.sqrt(d2) / radius;
      const depth = 0.39 * radius * (1 - 0.5 * wear), rim = 0.072 * radius * (1 - 0.5 * wear);
      const fresh = q < 1 ? rim - depth * (1 - q * q * (1.6 - 0.6 * q)) : (rim * (1 - smooth(1, SMALL_REACH, q))) / (q * q * q);
      const soft = -(depth - rim) * (1 - smooth(0, 1.15, q));
      // Craters thin out gradually towards younger ground instead of being cut at its edge.
      sum += (fresh + (soft - fresh) * wear) * (density >= 1 ? 1 : smooth(0, 0.12, density - keep));
    }
    return sum;
  };

  const select = (x: number, y: number, z: number): void => {
    const bin = bins.indexOf(x, y, z);
    if (packed) {
      list = packed.items; listStart = packed.offsets[bin]!; listEnd = packed.offsets[bin + 1]!;
    } else {
      list = building[bin]!; listStart = 0; listEnd = list.length;
    }
  };
  /** Ground height in kilometres so far, without the lattice craters. */
  const groundKm = (d: IVec3): number => {
    select(d.x, d.y, d.z);
    evaluate(d.x * R, d.y * R, d.z * R, 0, false, false);
    return outHeight;
  };

  // --- Placement ------------------------------------------------------------------------------------------------
  const range = (min: number, max: number): number => min + (max - min) * rng();
  const randomDirection = (): IVec3 => {
    const y = rng() * 2 - 1, a = rng() * TURN, r = Math.sqrt(1 - y * y);
    return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
  };
  const frame = (c: IVec3): [IVec3, IVec3] => {
    const east = normalize(cross(Math.abs(c.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }, c));
    return [east, cross(c, east)];
  };
  /** The direction `km` along the surface from `c` at a bearing. */
  const offset = (c: IVec3, bearing: number, km: number): IVec3 => {
    const [e, n] = frame(c), k = Math.cos(km / R), s = Math.sin(km / R), se = Math.cos(bearing) * s, sn = Math.sin(bearing) * s;
    return normalize({ x: c.x * k + e.x * se + n.x * sn, y: c.y * k + e.y * se + n.y * sn, z: c.z * k + e.z * se + n.z * sn });
  };
  const arcKm = (a: IVec3, b: IVec3): number => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;

  const pending: IPending[] = [];
  /** Feature being written. Set while the history replays. */
  let owner = 0;

  const crater = (kind: 'basin' | 'crater' | 'secondary', center: IVec3, radius: number, time: number, wear: number,
    shape: ICraterShape, retain: number): void => {
    const tag = range(0, 500);
    pending.push({
      kind, center, radiusKm: radius, time,
      write: () => {
        let level = groundKm(center);
        for (let i = 0; i < 4; i++) level += groundKm(offset(center, i * (Math.PI / 2) + tag, radius * 0.65));
        push(EventKind.Crater, owner, center, radius * REACH[EventKind.Crater] * 1.02, [
          center.x, center.y, center.z, radius, shape.depth * (1 - 0.7 * wear), shape.rim * (1 - 0.8 * wear), shape.floor,
          shape.peak * (1 - 0.75 * wear), wear, level / 5, shape.ring, tag, retain,
        ]);
      },
    });
  };

  /** Fresh crater proportions by diameter in km, blending bowls into flat-floored craters with peaks. */
  const craterShape = (d: number): ICraterShape => {
    const complex = smooth(profile.complexTransitionKm[0], profile.complexTransitionKm[1], d);
    const mix = (a: number, b: number): number => a + (b - a) * complex;
    return {
      depth: mix(0.196 * d ** 1.01, 1.044 * d ** 0.301),
      rim: mix(0.036 * d ** 1.014, 0.236 * d ** 0.399),
      floor: complex * Math.min(0.72, 0.187 * d ** 0.249),
      peak: complex * 0.032 * d ** 0.9 * (d > 170 ? 0.5 : 1),
      ring: d > 170 ? 0.5 : 0,
    };
  };

  // Basins. The largest sits on the far side. The rest avoid stacking directly on one another.
  const giant = normalize({ x: -near.x + range(-0.35, 0.35), y: -near.y - range(0.6, 1.1), z: -near.z + range(-0.35, 0.35) });
  crater('basin', giant, profile.giantBasinRadiusKm, 0, 0.75, { depth: 11, rim: 4, floor: 0.45, peak: 0, ring: 0 }, 1);
  const basins: { center: IVec3; radius: number; facing: number }[] = [];
  for (let i = 0; i < profile.basinCount; i++) {
    const [least, most] = profile.basinRadiusKm;
    const radius = least + (most - least) * (1 - (i + rng() * 0.6) / profile.basinCount) ** 1.7;
    let center = randomDirection();
    for (let tries = 0; tries < 24; tries++) {
      const clear = basins.every((other) => arcKm(other.center, center) > 0.8 * (other.radius + radius));
      // Most of the biggest basins go to the near side, where they later fill with lava.
      if (clear && (i >= 8 || i % 3 === 2 || dot(center, near) > 0.25)) break;
      center = randomDirection();
    }
    basins.push({ center, radius, facing: dot(center, near) });
    // Near side basins are the older, more broken ones, so their lava spills past the rim.
    const wear = dot(center, near) > 0.12 ? range(0.5, 0.95) : range(0.15, 0.7);
    crater('basin', center, radius, 0.03 + 0.3 * (1 - wear) + 0.02 * rng(), wear,
      { depth: 3.4 + radius / 260, rim: 1.5 + radius / 700, floor: 0.55, peak: 1.3, ring: 0.52 }, 1);
  }

  // Placed craters follow a truncated power law.
  const [dMin, dMax] = profile.craterDiameterKm, slope = profile.craterSlope, tail = (dMin / dMax) ** slope;
  for (let i = 0; i < profile.craterCount; i++) {
    const d = dMin * (1 - rng() * (1 - tail)) ** (-1 / slope);
    const young = rng() < profile.youngCraterFraction, u = rng();
    const time = young ? 0.55 + 0.45 * u : 0.4 * u;
    const wear = young ? 0.5 * (1 - u) ** 1.3 : Math.max(0, 0.12 + 0.7 * (1 - u) + range(-0.12, 0.12));
    const center = randomDirection();
    crater('crater', center, d / 2, time, wear, craterShape(d), young ? 0.05 + 0.3 * (1 - u) : 1);
    if (!young) continue;
    if (d > 45) {
      // Debris thrown from a big impact lands in clustered chains around it.
      const arms = 6 + Math.floor(rng() * 6), turn = range(0, TURN);
      for (let k = 0; k < 40; k++) {
        const bearing = turn + ((k % arms) * TURN) / arms + range(-0.09, 0.09), size = d * range(0.022, 0.05);
        const shape = craterShape(size);
        crater('secondary', offset(center, bearing, (d / 2) * range(2.3, 6)), size / 2, time + 1e-6, 0.3 + wear * 0.6, { ...shape, depth: shape.depth * 0.6 }, 1);
      }
    }
    if (u > 0.82 && d < 110) {
      const strength = smooth(0.8, 1, u), tag = range(0, 500);
      pending.push({
        kind: 'rays', center, radiusKm: d / 2, time: time + 2e-6,
        write: () => push(EventKind.Rays, owner, center, (d / 2) * REACH[EventKind.Rays] * 1.02,
          [center.x, center.y, center.z, d / 2, strength, 0, 0, 0, 0, 0, 0, tag]),
      });
    }
  }
  for (let i = 0; i < profile.craterChains; i++) {
    let at = randomDirection();
    const bearing = range(0, TURN), size = range(3, 8), time = range(0.1, 0.8);
    for (let k = 8 + Math.floor(rng() * 14); k > 0; k--) {
      crater('secondary', at, (size * range(0.75, 1.2)) / 2, time, 0.45, craterShape(size), 1);
      at = offset(at, bearing, size * 0.85);
    }
  }

  // Lava plains flood low ground inside a wandering outline, leaving older peaks as islands.
  const maria: { center: IVec3; radius: number }[] = [];
  const mare = (center: IVec3, radius: number, fill: number, spread: number): void => {
    const probes = Array.from({ length: 90 }, () => offset(center, range(0, TURN), radius * spread * Math.sqrt(rng())));
    const tag = range(0, 500);
    pending.push({
      kind: 'mare', center, radiusKm: radius, time: 0.45 + 0.05 * rng(),
      write: () => {
        const heights = probes.map(groundKm).sort((a, b) => a - b);
        push(EventKind.Mare, owner, center, radius * REACH[EventKind.Mare] * 1.02, [center.x, center.y, center.z, radius, 0, 0, 0, 0, 0,
          heights[Math.floor(fill * (heights.length - 1))]!, 0, tag, profile.mareCraterRetention]);
      },
    });
    if (radius > 130) maria.push({ center, radius });
  };
  for (const basin of basins) {
    if (basin.facing > 0.12) mare(basin.center, basin.radius * range(1.05, 1.3), range(0.74, 0.92), 0.85);
    else if (rng() < 0.4) mare(basin.center, basin.radius * 0.6, range(0.2, 0.45), 0.7);
  }
  mare(offset(giant, range(0, TURN), 300), 420, 0.22, 0.9);
  // One broad plain outside any basin, like the Moon's Oceanus Procellarum.
  const ocean = offset(near, range(2.6, 3.6), 0.62 * R);
  crater('basin', ocean, 980, 0.001, 1, { depth: 7, rim: 0, floor: 0.5, peak: 0, ring: 0 }, 1);
  mare(ocean, 1050, 0.64, 0.85);

  // Paths: compression ridges in the lava, stretched margins, channels from vents, and global shrinkage scarps.
  const path = (kind: 'wrinkle_ridge' | 'rille' | 'graben' | 'scarp', event: EventKind, points: readonly IVec3[], width: number, height: number, time: number): void => {
    const last = points.length - 1;
    const lengthKm = points.reduce((sum, p, i) => (i ? sum + arcKm(p, points[i - 1]!) : 0), 0);
    const ease = (i: number): number => smooth(0, 0.18, i / last) * smooth(0, 0.18, 1 - i / last);
    pending.push({
      kind, center: points[last >> 1]!, radiusKm: lengthKm / 2, time, path: points,
      write: () => {
        for (let i = 0; i < last; i++) {
          const a = points[i]!, b = points[i + 1]!;
          push(event, owner, normalize({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), 3 * width + 0.51 * arcKm(a, b),
            [a.x, a.y, a.z, b.x, b.y, b.z, width, height, ease(i), ease(i + 1)]);
        }
      },
    });
  };
  const arc = (center: IVec3, radius: number, from: number, sweep: number, stepKm: number, wander: number): IVec3[] => {
    const n = Math.max(4, Math.round((radius * sweep) / stepKm)), tag = range(0, 900);
    return Array.from({ length: n + 1 }, (_, i) => offset(center, from + (sweep * i) / n,
      radius * (1 + wander * fbm3((i * stepKm) / 70 + tag, 0.5, 0.5, seed + 107, 2, 0.5))));
  };
  for (const { center, radius } of maria) {
    for (let i = 0; i < profile.ridgesPerMare; i++) {
      path('wrinkle_ridge', EventKind.Ridge, arc(center, radius * range(0.3, 0.8), range(0, TURN), range(0.5, 1.5), 14, 0.16), range(4, 8), range(0.14, 0.32), 0.52);
    }
    for (let i = 0; i < 2; i++) {
      const at = radius * range(0.92, 1.12), from = range(0, TURN), sweep = range(0.25, 0.7), width = range(2.4, 4.5), depth = range(0.2, 0.42);
      path('graben', EventKind.Graben, arc(center, at, from, sweep, 12, 0.03), width, depth, 0.53);
      if (rng() < 0.6) path('graben', EventKind.Graben, arc(center, at + width * 5, from + 0.05, sweep * 0.8, 12, 0.03), width * 0.8, depth * 0.8, 0.53);
    }
    for (let i = 0; i < profile.rillesPerMare; i++) {
      const start = range(0, TURN), width = range(1.6, 3.8), tag = range(0, 900);
      let at = offset(center, start, radius * range(0.72, 0.95));
      // Fixed headings in 3D keep the channel's course steady however the local compass turns.
      const [east, north] = frame(at), toCentre = normalize({ x: center.x - at.x, y: center.y - at.y, z: center.z - at.z });
      const inward = Math.atan2(dot(toCentre, north), dot(toCentre, east)) + range(-0.7, 0.7), points = [at];
      for (let k = 0, n = Math.round(range(70, 260) / 3); k < n; k++) {
        at = offset(at, inward + 1.5 * fbm3(k / 5 + tag, 0.5, 0.5, seed + 109, 2, 0.6), 3);
        points.push(at);
      }
      crater('secondary', points[0]!, width * 1.3, 0.5399, 0.6, craterShape(width * 2.6), 1);
      path('rille', EventKind.Rille, points, width, width * range(0.09, 0.14), 0.54);
    }
  }
  for (let i = 0; i < profile.scarpCount; i++) {
    path('scarp', EventKind.Scarp, arc(randomDirection(), range(30, 120), range(0, TURN), range(0.3, 0.8), 6, 0.08), range(1, 2.4), range(0.04, 0.13), range(0.7, 0.95));
  }
  for (let i = 0; i < profile.domeFields && maria.length > 0; i++) {
    const home = maria[Math.floor(rng() * maria.length)]!;
    const field = offset(home.center, range(0, TURN), home.radius * range(0.2, 0.7));
    for (let k = 4 + Math.floor(rng() * 14); k > 0; k--) {
      const center = offset(field, range(0, TURN), 75 * Math.sqrt(rng())), radius = range(4, 11), height = radius * range(0.025, 0.045);
      pending.push({
        kind: 'dome', center, radiusKm: radius, time: 0.51,
        write: () => push(EventKind.Dome, owner, center, radius, [center.x, center.y, center.z, radius, height]),
      });
    }
  }

  // --- Replay the history ---------------------------------------------------------------------------------------
  pending.sort((a, b) => a.time - b.time);
  const features = pending.map((p, id): IGeologyFeature => {
    owner = id;
    p.write();
    return { id, kind: p.kind, center: p.center, radiusM: p.radiusKm * metresPerKm, time: p.time, ...(p.path ? { path: p.path } : {}) };
  });
  const offsets = new Int32Array(bins.count + 1);
  building.forEach((bin, i) => { offsets[i + 1] = offsets[i]! + bin.length; });
  const items = new Int32Array(offsets[bins.count]!);
  building.forEach((bin, i) => items.set(bin, offsets[i]!));
  building.length = 0;
  pending.length = 0;
  data = data.slice(0, events * STRIDE);
  kinds = kinds.slice(0, events);
  owners = owners.slice(0, events);
  packed = { offsets, items };

  const at = (direction: IVec3, footprintM: number, paint: boolean): void => {
    const k = 1 / Math.sqrt(direction.x * direction.x + direction.y * direction.y + direction.z * direction.z);
    const x = direction.x * k, y = direction.y * k, z = direction.z * k;
    select(x, y, z);
    evaluate(x * R, y * R, z * R, footprintM / metresPerKm, true, paint);
  };
  const heightM = metresPerKm * config.reliefScale;
  return {
    config, features,
    packedBytes: data.byteLength + kinds.byteLength + owners.byteLength + offsets.byteLength + items.byteLength,
    elevationM(direction, footprintM = 0) {
      at(direction, footprintM, false);
      return outHeight * heightM;
    },
    sample(direction, footprintM = 0, out = { elevationM: 0, unit: 0, albedo: 0, exposure: 0 }) {
      at(direction, footprintM, true);
      out.elevationM = outHeight * heightM;
      out.unit = outUnit;
      out.albedo = Math.max(0.04, Math.min(0.42, outAlbedo));
      out.exposure = outExposure;
      return out;
    },
  };
}
