import type { Profile } from './human.ts';

// Hair, shadow, highlight, scalp, upper and lower strands.
export const dyes = [
  ['#473737', '#392d2b', '#4c3a37', '#42322f', '#523f3a', '#463531'],
  ['#97502b', '#723721', '#aa5c31', '#8c4727', '#9f562e', '#904a28'],
  ['#388387', '#225664', '#3d9091', '#2d747b', '#40898e', '#357d82'],
  ['#eb762c', '#b94d23', '#f98432', '#df6423', '#f38433', '#e36a27'],
  ['#c67d80', '#8e5057', '#d99394', '#ad6267', '#be7473', '#ba7271'],
  ['#513643', '#30202a', '#644353', '#422b38', '#604051', '#543447'],
  ['#e8b574', '#a76a38', '#fac98c', '#cd955b', '#efbc7d', '#dda669'],
  ['#422e29', '#291f20', '#dba365', '#322423', '#b37848', '#835035'],
] as const;
export const skins = [
  '#ffe0bc',
  '#ffb889',
  '#e0976b',
  '#bd7651',
  '#955739',
  '#72402c',
  '#502e23',
];
export const accents = [
  '#fa8434',
  '#e45b55',
  '#d17c95',
  '#a087ce',
  '#548fc3',
  '#3c9b94',
  '#e6b146',
];

export const presets = [
  { name: 'Shaggy', style: 'shaggy', volume: 100, angle: 0, dye: 0 },
  { name: 'Windswept', style: 'shaggy', volume: 78, angle: 32, dye: 1 },
  { name: 'Static', style: 'shaggy', volume: 120, angle: -32, dye: 2 },
  { name: 'Pigtails', style: 'pigtails', volume: 100, angle: 0, dye: 3 },
  { name: 'Space buns', style: 'pigtails', volume: 82, angle: 50, dye: 4 },
  { name: 'Double trouble', style: 'pigtails', volume: 116, angle: 9, dye: 5 },
  { name: 'Bob cut', style: 'bob', volume: 100, angle: 0, dye: 0 },
  { name: 'Curly afro', style: 'afro', volume: 100, angle: 0, dye: 0 },
  { name: 'Ponytail', style: 'pony', volume: 100, angle: 32, dye: 1 },
  { name: 'Bruno', style: 'crop', volume: 100, angle: 22, dye: 7 },
] as const;
export const bruno = presets.findIndex((p) => p.name === 'Bruno');

// Whole numbers are also the slider units and the portable recipe format.
export const limits = {
  preset: [0, presets.length - 1],
  profile: [0, 1],
  head: [81, 106],
  legs: [-14, 70],
  eyes: [88, 108],
  spacing: [32, 38],
  goofy: [0, 100],
  volume: [75, 125],
  angle: [-35, 55],
  dye: [0, dyes.length - 1],
  skin: [0, skins.length - 1],
  accent: [0, accents.length - 1],
  moustache: [0, 5],
  eyewear: [0, 3],
  radio: [0, 1],
  cap: [0, 1],
} as const;
export type Look = { -readonly [K in keyof typeof limits]: number };
const fields = Object.keys(limits) as (keyof Look)[];
const legacy = fields.slice(0, fields.indexOf('eyewear'));
const equipped = fields.slice(0, fields.indexOf('cap'));

export function original(preset = 0): Look {
  const { volume, angle, dye } = presets[preset];
  return {
    preset,
    profile: 1,
    head: 100,
    legs: 0,
    eyes: 100,
    spacing: 35,
    goofy: 0,
    volume,
    angle,
    dye,
    skin: 1,
    accent: 0,
    moustache: 0,
    eyewear: 0,
    radio: 0,
    cap: 0,
    ...(preset === bruno && {
      head: 96,
      legs: 28,
      eyes: 93,
      skin: 2,
      moustache: 5,
      cap: 1,
    }),
  };
}

// The first workshop accepted six-digit seeds. Keep its entire range stable.
export const expandedSeeds = 1_000_000;
export const gearSeeds = 2_000_000;
export const portraitSeeds = 3_000_000;
export function generate(seed: number): Look {
  let state = seed >>> 0;
  const pick = (min: number, max: number) => {
    // Mulberry32 keeps consecutive seed numbers visually distinct.
    state = (state + 0x6d2b79f5) >>> 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return (
      min + Math.floor((((n ^ (n >>> 14)) >>> 0) / 2 ** 32) * (max - min + 1))
    );
  };
  const portrait = seed >= portraitSeeds;
  const look = original(
    pick(0, seed < expandedSeeds ? 5 : portrait ? limits.preset[1] : 8),
  );
  const vary = (key: 'volume' | 'angle', spread: number) => {
    const [lo, hi] = limits[key];
    return pick(
      Math.max(lo, look[key] - spread),
      Math.min(hi, look[key] + spread),
    );
  };
  const recipe = {
    ...look,
    profile: pick(0, 1),
    head: pick(83, 103),
    legs: pick(...limits.legs),
    eyes: pick(...limits.eyes),
    spacing: pick(...limits.spacing),
    goofy: pick(0, 85),
    volume: vary('volume', 13),
    angle: vary('angle', 18),
    dye: pick(0, portrait ? limits.dye[1] : 6),
    skin: pick(...limits.skin),
    accent: pick(...limits.accent),
    moustache: +(pick(0, 4) === 0),
  };
  if (seed >= gearSeeds) {
    recipe.moustache = Math.max(0, pick(-4, portrait ? 4 : 3));
    recipe.eyewear = Math.max(0, pick(-2, portrait ? 3 : 2));
    recipe.radio = +(pick(0, 3) === 0);
    if (look.preset === bruno)
      recipe.cap = recipe.eyewear === 2 ? 0 : pick(0, 1);
  }
  return recipe;
}

function needsPortraitCode(look: Look) {
  return (
    look.preset > 8 || look.dye > 6 || look.moustache > 3 || look.eyewear > 2
  );
}

// A seed replays the shuffle. The full code also preserves every subsequent edit.
export function encode(look: Look) {
  const classic = look.moustache <= 1 && !look.eyewear && !look.radio;
  const portrait = needsPortraitCode(look);
  return (
    (portrait ? 'C3-' : classic ? 'C1-' : 'C2-') +
    (portrait ? fields : classic ? legacy : equipped)
      .map((key) => (look[key] - limits[key][0]).toString(36).padStart(2, '0'))
      .join('')
  );
}
export function decode(code: string): Look | undefined {
  if (!/^C[123]-[0-9a-z]+$/i.test(code)) return;
  const keys = code[1] === '1' ? legacy : code[1] === '2' ? equipped : fields;
  if (code.length !== 3 + keys.length * 2) return;
  const look = original();
  for (const [i, key] of keys.entries()) {
    const [min, max] = limits[key];
    look[key] = min + parseInt(code.slice(3 + 2 * i, 5 + 2 * i), 36);
    if (look[key] > max) return;
  }
  if (keys === legacy && look.moustache > 1) return;
  if (keys !== fields && needsPortraitCode(look)) return;
  if (look.cap && (look.preset !== bruno || look.eyewear === 2)) return;
  return look;
}

export type Proportions = Pick<
  Look,
  'head' | 'legs' | 'eyes' | 'spacing' | 'goofy'
>;
export function proportions({ head, legs, eyes, spacing, goofy }: Proportions) {
  return {
    head: head / 100,
    legs,
    eyes: eyes / 100,
    spacing,
    fun: goofy / 100,
  };
}

export function appearance(look: Look) {
  const { preset, profile, volume, angle, dye, skin, accent, moustache } = look;
  const style = presets[preset].style;
  const neck: Profile = profile ? 'neck' : 'capsule';
  return {
    style,
    profile: neck,
    palette: dyes[dye],
    skin: skins[skin],
    accent: accents[accent],
    moustache,
    eyewear: look.eyewear,
    radio: look.radio,
    cap: !!look.cap && look.eyewear !== 2,
    bun: preset === 4,
    size: volume / 100,
    flare: (volume - 100) * (volume < 100 ? 0.015 : 0.0115),
    lift: (preset === 1 ? 8 : 0) + Math.max(0, volume - 100) * 1.95,
    sweep: angle * 0.69,
    angle,
    offset: preset === 5 ? 19 : 0,
  };
}
export type Appearance = ReturnType<typeof appearance>;

type Point = [number, number, number];
export function bendLock(path: Point[], o: Appearance) {
  return path.map(([x, y, z], i): Point => {
    const u = i / (path.length - 1),
      t = Math.max(0, (y - 452) / 56);
    const flare = Math.sign(x) * Math.max(0, Math.abs(x) - 56);
    return [x + o.sweep * t * u + flare * o.flare * u, y + o.lift * t * u, z];
  });
}

export function bunch(s: number, o: Appearance) {
  // Keep the elastic on the scalp even at the highest and lowest settings.
  const degrees = Math.max(-28, Math.min(66, o.angle + s * o.offset));
  // With headphones, use the upper part of the arc to leave the cups exposed.
  const elevation = o.radio ? 28 + (degrees + 28) * (38 / 94) : degrees;
  const angle = (elevation * Math.PI) / 180;
  const a = 0.55 * angle,
    c = Math.cos(angle),
    sn = Math.sin(angle);
  const tie: Point = [s * 80 * Math.cos(a), 417 + 6 * s + 80 * Math.sin(a), -9];
  const point = ([x, h, z]: Point): Point => {
    const v = h * Math.cos(s * 0.26) - z * Math.sin(s * 0.26),
      d = h * Math.sin(s * 0.26) + z * Math.cos(s * 0.26);
    return [
      tie[0] + s * o.size * ((x - 75) * c - v * sn),
      tie[1] + o.size * ((x - 75) * sn + v * c),
      tie[2] + o.size * d,
    ];
  };
  return { tie, angle, point };
}
