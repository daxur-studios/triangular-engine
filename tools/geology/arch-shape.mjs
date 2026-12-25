// The arch as a signed distance in metres, negative inside rock: a weathered fin of rock with an opening worn through it.
// Coordinates are along the rim, up and outward from the anchor on the rim crest. It depends on no mesher, so a volume, a
// mesh and collision can all sample it. Away from the surface it is a close estimate, so march it with steps under 0.7.
const BLEND_M = 14;

/** Upright ellipse whose lower half continues straight down. */
const upright = (x, y, a, b) => {
  const v = Math.max(0, y), k = Math.hypot(x / a, v / b), g = Math.hypot(x / (a * a), v / (b * b));
  return k < 1e-6 ? -Math.min(a, b) : (k * (k - 1)) / g;
};
const wave = (x, y, z) => (Math.sin(x * 0.047 + 1.3 * Math.sin(y * 0.031 + 0.4)) + Math.sin(y * 0.061 + z * 0.05 + 1.7) + Math.sin(x * 0.083 - y * 0.029 + z * 0.09 + 0.6)) / 3;
/** Harder and softer layers, slightly tilted, of uneven thickness that leave ledges on the faces. */
const layers = (x, y, z) => { const t = (y + x * 0.12) / 23 + 0.9 * Math.sin(y * 0.037 + x * 0.013) + 0.25 * Math.sin(x * 0.05 + z * 0.06), s = t - Math.floor(t); return s < 0.6 ? s / 0.6 : (1 - s) / 0.4; };

export function archDistance({ spanM, clearM, halfWidthM, heightM, offsetM, halfThicknessM: [base, crown], rootM, roughM }) {
  return (x, y, z) => {
    const h = Math.min(1, Math.max(0, y / heightM)), wear = roughM * (0.3 * layers(x, y, z) + 0.35 * (1 + wave(x * 2.3, y * 2.3, z * 2.3)));
    const outline = upright(x - offsetM, y, halfWidthM, heightM) + 9 * wave(x, y, z);
    const face = Math.abs(z + 5 * wave(x * 0.6, y * 0.6, 0)) - (base + (crown - base) * h) + wear;
    // Rounded edges between the outline and the faces, then the opening. Everything after the opening only removes rock.
    const a = outline + 12, b = face + 12, fin = Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 12;
    const hole = upright(x, y, spanM / 2, clearM) - 2 * (1 + wave(x * 1.7, y * 1.7, z));
    return Math.max(fin, -hole, -rootM - y);
  };
}

/** Joins the arch to ground given its vertical distance, with a fillet where they meet. */
export const joinGround = (arch, ground) => { const h = Math.max(0, BLEND_M - Math.abs(arch - ground)) / BLEND_M; return Math.min(arch, ground) - h * h * BLEND_M * 0.25; };
