// Finds the best crater rim for a natural arch to fly through, and describes the arch for the terrain work.
// node tools/geology/arch-site.mjs [seed] [radiusM]   Prints the best sites and writes artifacts/geology/arch-site-<seed>.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadWorldgen } from './load.mjs';
import { tangents, travel } from './view.mjs';

/** Metres on the body. The opening is `spanM` wide at the rim and `clearM` high. The fin's middle sits `offsetM` along it. */
export const ARCH = { spanM: 140, clearM: 110, halfWidthM: 150, heightM: 150, offsetM: 20, halfThicknessM: [36, 20], rootM: 80, roughM: 5 };
/** One sample spacing for every height below, so the site and the ground it stands on agree. */
export const FOOTPRINT_M = 4;
const RAD = Math.PI / 180;

/** Position relative to the anchor: along the rim, up and outward from the crater, in metres. */
export function frame(geology, crater, bearing, rimM, anchor = travel(crater.center, bearing, rimM / geology.config.radiusM)) {
  const R = geology.config.radiusM;
  const { east, north } = tangents(anchor), inward = crater.center;
  // Bearing at the anchor that points away from the crater centre.
  const e = -(inward.x * east.x + inward.y * east.y + inward.z * east.z), n = -(inward.x * north.x + inward.y * north.y + inward.z * north.z);
  const out = Math.atan2(e, n);
  const at = (along, outward) => { const d = Math.hypot(along, outward); return d < 1e-9 ? anchor : travel(anchor, out + Math.atan2(-along, outward), d / R); };
  return { anchor, outwardBearing: out, at, height: (along, outward, f = FOOTPRINT_M) => geology.elevationM(at(along, outward), f) };
}

/** Rim crest distance along a bearing: the highest ground near the nominal rim. */
function crest(geology, c, bearing) {
  let best = -Infinity, at = c.radiusM;
  for (let r = c.radiusM * 0.85; r <= c.radiusM * 1.15; r += c.radiusM * 0.01) {
    const h = geology.elevationM(travel(c.center, bearing, r / geology.config.radiusM), 30);
    if (h > best) { best = h; at = r; }
  }
  return at;
}

/** Undefined where the rim is too uneven to stand the arch on or something blocks its opening. */
export function judge(geology, c, bearing, lineStepM = 40) {
  const f = frame(geology, c, bearing, crest(geology, c, bearing));
  const foot = ARCH.spanM / 2 + 35, base = f.height(0, 0);
  const feet = [f.height(-foot, 0), f.height(foot, 0)];
  const tilt = Math.abs(feet[0] - feet[1]), legDrop = base - Math.min(...feet);
  // Level feet first: it costs three samples and rejects most bearings.
  if (tilt >= 12 || Math.abs(legDrop) >= 15) return undefined;
  let sill = -Infinity;
  for (let a = -ARCH.spanM / 2; a <= ARCH.spanM / 2; a += 10) for (let o = -40; o <= 40; o += 10) sill = Math.max(sill, f.height(a, o));
  if (sill - base >= 12) return undefined;
  // A straight level flight through the middle of the opening needs open space on both sides.
  const line = base + ARCH.clearM * 0.5;
  let clearance = Infinity;
  for (let o = -c.radiusM * 1.5; o <= 4000; o += lineStepM) for (const a of [-60, 0, 60]) if (Math.abs(o) > 40) clearance = Math.min(clearance, line - f.height(a, o, 30));
  const floor = f.height(0, -c.radiusM * 0.75, 30), outside = f.height(0, c.radiusM * 0.5, 30);
  return { crater: c, bearing, f, base, feet, tilt, legDrop, sill: sill - base, clearance, drop: base - floor, outsideDrop: base - outside };
}

export function findSites(geology) {
  const craters = geology.features.filter((c) => c.kind === 'crater' && c.time > 0.8 && c.radiusM > 1_500 && c.radiusM < 6_500);
  const all = [];
  for (const c of craters) for (let b = 0; b < 360; b += 5) {
    const s = judge(geology, c, b * RAD, 200);
    // Low latitudes score higher, because an ordinary equatorial orbit passes over them.
    if (s && s.clearance > 25) all.push({ ...s, score: s.drop + 0.5 * s.outsideDrop - 6 * s.tilt - 4 * Math.abs(s.legDrop) + Math.min(s.clearance, 50) + 100 * c.time - 5 * Math.max(0, Math.abs(Math.asin(s.f.anchor.y) / RAD) - 10) });
  }
  const best = new Map();
  for (const s of all.sort((a, b) => b.score - a.score)) {
    if (best.has(s.crater.id)) continue;
    // The flight line was only spot-checked above. Check it closely before accepting the site.
    const close = judge(geology, s.crater, s.bearing);
    if (close.clearance > 25) best.set(s.crater.id, { ...close, score: s.score });
  }
  return { craters: craters.length, sites: [...best.values()] };
}

export function describe(geology, s) {
  const { anchor } = s.f, r = (v, k = 1) => +v.toFixed(k);
  return {
    id: 'moon-rim-arch', version: 1,
    geology: { version: geology.config.version, body: geology.config.body, seed: geology.config.seed, radiusM: geology.config.radiusM }, footprintM: FOOTPRINT_M,
    crater: { featureId: s.crater.id, radiusM: r(s.crater.radiusM), centre: [s.crater.center.x, s.crater.center.y, s.crater.center.z] },
    anchor: { direction: [anchor.x, anchor.y, anchor.z], elevationM: r(s.base, 2), latitudeDeg: r(Math.asin(anchor.y) / RAD, 3), outwardBearingDeg: r(((s.f.outwardBearing / RAD) + 360) % 360, 2) },
    axes: ['along rim', 'up', 'outward'], arch: ARCH,
    ground: { feetM: s.feet.map((h) => r(h - s.base)), highestInOpeningM: r(s.sill), dropToFloorM: r(s.drop, 0), dropOutsideM: r(s.outsideDrop, 0), flightLineClearanceM: r(s.clearance, 0) },
  };
}

if (process.argv[1].endsWith('arch-site.mjs')) {
  const seed = Number(process.argv[2] ?? 42), radiusM = Number(process.argv[3] ?? 200_000), w = await loadWorldgen(`arch-site-${seed}`);
  const geology = w.buildPlanetGeology({ version: 1, body: 'moon', seed, radiusM });
  const start = performance.now(), { craters, sites } = findSites(geology);
  console.log(`seed ${seed}: ${craters} young craters, ${sites.length} with a usable rim, ${Math.round(performance.now() - start)} ms`);
  for (const s of sites.slice(0, 6)) console.log(JSON.stringify(describe(geology, s)));
  if (sites[0]) { mkdirSync('artifacts/geology', { recursive: true }); writeFileSync(`artifacts/geology/arch-site-${seed}.json`, JSON.stringify(describe(geology, sites[0]), null, 2) + '\n'); }
}
