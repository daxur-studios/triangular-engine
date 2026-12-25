/**
 * One small island: a spring on high ground, rapids, a drop into a lake, and a river mouth.
 * `x` runs downstream and `z` across, in metres. The flowing part is the square from 0 to {@link LAND_SIZE}.
 */
export const LAND_SIZE = 128;
/** Still level of the lake above the sea, set by the lip it spills over. */
export const LAKE_LEVEL = 3.4;
export const SPRING = { x: 7, z: 50, radius: 3.2 } as const;
/** Boulders standing in the river: x, z, radius and height above the bed. */
export const ROCKS: readonly (readonly [number, number, number, number])[] = [
  [20, 57.5, 1.5, 1.9], [25, 64, 1.7, 2.1], [30, 60.5, 1.2, 1.6], [82, 66, 1.7, 2.1], [87, 71, 1.4, 1.9], [91, 65.5, 1.2, 1.7],
];

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Centre of the river across the island. */
export function riverZ(x: number): number {
  return 50 + 14 * smooth(4, 34, x) - 2 * smooth(34, 60, x) + 7 * smooth(70, 92, x) + 2.2 * Math.sin(x / 7);
}

/** Bed of the channel along its centre line. */
function riverBed(x: number): number {
  const upper = 10.3 - 0.13 * Math.max(0, x - 8);
  const lake = mix(upper, LAKE_LEVEL - 0.7, smooth(37, 40.5, x));
  const lower = mix(lake, -0.5, smooth(74, 98, x));
  return mix(lower, -7, smooth(96, 128, x));
}

/** Rough but smooth hills, a few metres at most. */
function hills(x: number, z: number): number {
  return (
    0.9 * Math.sin(x / 17 + 1.3) * Math.cos(z / 21) + 0.5 * Math.sin(x / 7.3 - z / 9.1) + 0.22 * Math.sin(x / 3.1 + z / 2.7)
  );
}

/** Height of the ground above sea level, defined everywhere. */
export function landHeight(x: number, z: number): number {
  // An island, higher at the back, falling to the seabed all round.
  const inland = Math.hypot(Math.min(0, x - 30) * 0.9 + Math.max(0, x - 30) * 1, (z - 62) * 0.72);
  const shore = smooth(56, 100, inland);
  let ground = mix(13.5 - 0.105 * Math.max(0, x) + hills(x, z), -9 + 0.3 * hills(x, z), shore);
  ground = Math.min(ground, 14.5) - 60 * smooth(98, 150, inland);

  const off = Math.abs(z - riverZ(x));
  const half = mix(4.2, 7.5, smooth(80, 104, x));
  const carved = riverBed(Math.max(x, 0)) + 0.012 * off * off;
  const upstream = smooth(-2, 5, x);
  ground = mix(ground, Math.min(ground, carved + 0.1 * hills(x * 3, z * 3)), (1 - smooth(half, half + 6, off)) * upstream);

  // The lake basin, below a dam of higher ground.
  const lake = Math.hypot((x - 55) / 17, (z - riverZ(55)) / 21);
  const basin = LAKE_LEVEL - 4.2 + 4.8 * smooth(0.25, 1, lake);
  ground = mix(ground, Math.min(ground, basin), 1 - smooth(0.95, 1.2, lake));

  const spring = Math.hypot(x - SPRING.x, z - SPRING.z);
  ground = mix(ground, Math.min(ground, 9.6), 1 - smooth(SPRING.radius, SPRING.radius + 3, spring));

  // Boulders hold the water back. Their own meshes cover these stumps.
  for (const [rx, rz, radius, tall] of ROCKS) {
    const d = Math.hypot(x - rx, z - rz) / radius;
    if (d < 1.1) ground += tall * 0.8 * (1 - smooth(0.4, 1.1, d));
  }
  return ground;
}
