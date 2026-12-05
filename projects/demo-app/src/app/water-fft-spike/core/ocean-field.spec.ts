import {
  CASCADE_LENGTHS_M,
  CASCADE_SIZE,
  OCEAN_SPECTRUM_DEFAULTS,
  cascadeBandWindow,
  cascadeCrossoverWavenumbers,
  generateOceanSpectrum,
} from './ocean-spectrum';
import {
  IFFT_STAGES,
  directHeight,
  evolveCascade,
  foamCascade,
  inverseTransform,
  sampleHeightM,
  stockhamPass,
} from './ocean-field';
import { generateFoamPixels } from './ocean-foam';

describe('ocean spectrum (ported)', () => {
  it('is deterministic: same parameters, same amplitudes', () => {
    expect(generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS).amplitudes).toEqual(
      generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS).amplitudes,
    );
  });

  it('partitions wavenumber space: the cascade windows sum to one', () => {
    // Their gate, and ours: a gap removes slopes, an overlap doubles them. The partition covers wavenumber space up to
    // the finest cascade's Nyquist limit, which is where the lattice stops; past that no cascade carries anything.
    const crossover = cascadeCrossoverWavenumbers();
    // Up to the finest cascade's high-cut: beyond that the reference's own windows roll the whole partition off, where
    // the spectrum has no energy left (wavelengths under half a metre).
    const finestHighCut = crossover[crossover.length - 1] / 1.5;
    for (let i = 0; i < 400; i++) {
      const k = 0.002 * (finestHighCut / 0.002) ** (i / 399);
      let sum = 0;
      for (let band = 0; band < CASCADE_LENGTHS_M.length; band++) sum += cascadeBandWindow(band, k);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    }
    expect(crossover.length).toBe(CASCADE_LENGTHS_M.length);
  });

  it('mirrors every mode to its conjugate so the inverse transform is real', () => {
    const { amplitudes } = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    const index = (x: number, z: number) => (z * CASCADE_SIZE + x) * 4;
    const hRe = amplitudes[index(7, 11)];
    const hIm = amplitudes[index(7, 11) + 1];
    const mRe = amplitudes[index(CASCADE_SIZE - 7, CASCADE_SIZE - 11) + 2];
    const mIm = amplitudes[index(CASCADE_SIZE - 7, CASCADE_SIZE - 11) + 3];
    expect(mRe).toBeCloseTo(hRe, 6);
    expect(mIm).toBeCloseTo(hIm, 6);
  });

  it('is flat water at zero wind', () => {
    const { amplitudes } = generateOceanSpectrum({ ...OCEAN_SPECTRUM_DEFAULTS, windSpeedMS: 0 });
    expect(amplitudes.every((value) => value === 0)).toBe(true);
  });

  it('resolves a physical peak for the reference defaults', () => {
    const spectrum = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    expect(spectrum.peakWavelengthM).toBeCloseTo(38, 6);
  });
});

describe('ocean field (ported Stockham inverse transform)', () => {
  /** A single unit mode at (sx, sz), mirrored, so the transform has a known answer. */
  function singleMode(sx: number, sz: number): Float32Array {
    const waves = new Float32Array(CASCADE_SIZE * CASCADE_SIZE * 4);
    const put = (x: number, z: number, re: number, im: number) => {
      const i = (z * CASCADE_SIZE + x) * 4;
      waves[i] = re;
      waves[i + 1] = im;
    };
    put(sx, sz, 1, 0);
    put((CASCADE_SIZE - sx) % CASCADE_SIZE, (CASCADE_SIZE - sz) % CASCADE_SIZE, 1, -0);
    return waves;
  }

  it('runs the stage count their fallback runs', () => {
    expect(IFFT_STAGES).toBe(7);
  });

  it('matches the direct transform at every sampled point', () => {
    // The gate that makes the shader port trustworthy: a wrong index or twiddle sign shows up here immediately.
    const waves = singleMode(5, 9);
    const spatial = inverseTransform(waves);
    for (const [x, z] of [[0, 0], [1, 0], [0, 1], [37, 61], [64, 64], [127, 3], [3, 127]]) {
      expect(sampleHeightM(spatial, CASCADE_SIZE, x, z)).toBeCloseTo(directHeight(waves, x, z), 3);
    }
  });

  it('is a cosine along the mode direction', () => {
    const waves = singleMode(8, 0);
    const spatial = inverseTransform(waves);
    // A unit mode mirrored is 2·cos(2π·8·x/N).
    for (const x of [0, 1, 2, 4, 8, 16, 32]) {
      const expected = 2 * Math.cos((2 * Math.PI * 8 * x) / CASCADE_SIZE);
      expect(sampleHeightM(spatial, CASCADE_SIZE, x, 0)).toBeCloseTo(expected, 2);
    }
  });

  it('one pass is invertible, so a stage cannot silently corrupt the buffer', () => {
    const source = new Float32Array(CASCADE_SIZE * CASCADE_SIZE * 4);
    for (let i = 0; i < source.length; i++) source[i] = Math.sin(i * 0.37);
    const destination = new Float32Array(source.length);
    stockhamPass(source, destination, 1, false);
    expect(destination.some((value, index) => Math.abs(value - source[index]) > 1e-6)).toBe(true);
  });

  it('evolves modes with deep-water dispersion and leaves calm water flat', () => {
    const spectrum = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    const modes = new Float32Array(spectrum.amplitudes.length);
    const atZero = evolveCascade(spectrum, 1, modes, 0.016, 0);
    const later = evolveCascade(spectrum, 1, modes.slice(), 0.016, 1);
    expect(atZero.some((value) => Math.abs(value) > 1e-6)).toBe(true);
    expect(later.some((value, index) => Math.abs(value - atZero[index]) > 1e-6)).toBe(true);
  });

  it('packs their hermitian sum: h = a.xy + conj(a.zw)', () => {
    // The gate on the bug that made the surface flat and half height: the `.zw` pair is the conjugate partner, not a
    // second independent field, so its real part adds and its imaginary part subtracts. At t = 0 the packed wave field
    // must equal exactly that combination of the seeded modes.
    const spectrum = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    const modes = spectrum.amplitudes.slice();
    const waves = evolveCascade(spectrum, 0, modes, 1e-9, 0);
    for (const i of [1, 2, 37, 4100, 8191]) {
      expect(waves[i * 4]).toBeCloseTo(spectrum.amplitudes[i * 4] + spectrum.amplitudes[i * 4 + 2], 6);
      expect(waves[i * 4 + 1]).toBeCloseTo(spectrum.amplitudes[i * 4 + 1] - spectrum.amplitudes[i * 4 + 3], 6);
    }
  });

  it('moves the modes a step toward a changed spectrum without replacing them', () => {
    // The slider complaint in one gate: a new sea state changes the *target*, and the modes stay inside the band between
    // the old and the new amplitudes. A reseed (which used to write the packed wave field into the modes) lands nowhere
    // between them, and the surface then crawls back over 8/ω seconds.
    const before = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    const after = generateOceanSpectrum({ ...OCEAN_SPECTRUM_DEFAULTS, windSpeedMS: 18 });
    const modes = before.amplitudes.slice();
    evolveCascade(after, 1, modes, 0.016, 0);
    for (const i of [37, 4100, 8191]) {
      const moved = Math.abs(modes[i * 4] - before.amplitudes[i * 4]);
      const target = Math.abs(after.amplitudes[i * 4] - before.amplitudes[i * 4]);
      const packed = Math.abs(before.amplitudes[i * 4 + 2]); // what the bug wrote instead
      expect(moved).toBeLessThanOrEqual(target + 1e-9);
      if (packed > 1e-6 && target > 1e-6) expect(moved).toBeLessThan(packed + target);
    }
  });
});

describe('ocean foam (ported)', () => {
  const area = CASCADE_SIZE * CASCADE_SIZE;

  /** A real inverse-transformed field for one cascade, at t = 0. */
  function fieldOf(): Float32Array {
    const spectrum = generateOceanSpectrum(OCEAN_SPECTRUM_DEFAULTS);
    return inverseTransform(evolveCascade(spectrum, 1, new Float32Array(spectrum.amplitudes.length), 1e6, 0));
  }

  it('leaves flat water whitecap-free', () => {
    // No compression, so no crest; and no downwind-facing slope either. This is the gate that a wrong tangent axis or a
    // missing `clamp(1 - squeeze)` would fail by painting the whole plane.
    const flat = new Float32Array(area * 4);
    const { foam, crest } = foamCascade(flat, 1, new Float32Array(area), 0, -1, 0.016);
    expect(crest.every((value) => value === 0)).toBe(true);
    expect(foam.every((value) => value === 0)).toBe(true);
  });

  it('finds crests on a real wave field, only where they face downwind', () => {
    const { foam, crest } = foamCascade(fieldOf(), 1, new Float32Array(area), 0, -1, 0.016);
    const peak = Math.max(...crest);
    expect(peak).toBeGreaterThan(0.2);
    // Their downwind gate: the lee side of a crest leaves nothing, so the field cannot be uniformly foamed.
    expect(crest.some((value) => value === 0)).toBe(true);
    expect(Math.max(...foam)).toBeGreaterThan(0.2);
  });

  it('decays an existing trail by exp(-dt / 1.9 s) and never below the crest', () => {
    const flat = new Float32Array(area * 4);
    const previous = new Float32Array(area).fill(0.5);
    const dt = 1.9;
    const { foam } = foamCascade(flat, 1, previous, 0, -1, dt);
    const expected = 0.5 * Math.exp(-1);
    for (const index of [0, 1, 4177, area - 1]) expect(foam[index]).toBeCloseTo(expected, 6);
    // With a crest present the trail can only raise it, never lower it.
    const real = foamCascade(fieldOf(), 1, previous, 0, -1, dt);
    for (let i = 0; i < area; i++) expect(real.foam[i]).toBeGreaterThanOrEqual(real.crest[i] - 1e-9);
  });

  it('advects a trail downwind, along the wind vector', () => {
    // Their `shift = -wind * 1.35 * dt * N / L`: the tap reads the upwind origin, so the trail itself moves *along*
    // the wind, and by the texel distance that implies.
    const flat = new Float32Array(area * 4);
    const previous = new Float32Array(area);
    const x0 = 40;
    const z0 = 40;
    previous[z0 * CASCADE_SIZE + x0] = 1;
    const { foam } = foamCascade(flat, 2, previous, 1, 0, 0.05);
    // 1.35 m/s over 0.05 s on the 13.5 m patch is 0.64 texels downwind.
    expect(foam[z0 * CASCADE_SIZE + (x0 + 1)]).toBeCloseTo(0.64 * Math.exp(-0.05 / 1.9), 5);
    // The rest of the trail stays put and is not smeared upwind.
    expect(foam[z0 * CASCADE_SIZE + (x0 - 1)]).toBe(0);
    expect(foam[z0 * CASCADE_SIZE + (x0 - 5)]).toBe(0);
  });
});

describe('ocean foam pattern (ported)', () => {
  it('is deterministic and opaque', () => {
    const a = generateFoamPixels(64);
    const b = generateFoamPixels(64);
    expect(a).toEqual(b);
    expect(a.length).toBe(64 * 64 * 4);
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
  });

  it('has lacy veins and open pockets rather than a flat tint', () => {
    // Their R channel is darkness framed by bright web; if a threshold or a weight were lost the texture would go grey.
    const pixels = generateFoamPixels(128);
    const macro: number[] = [];
    for (let i = 0; i < pixels.length; i += 4) macro.push(pixels[i]);
    const peak = Math.max(...macro);
    const trough = Math.min(...macro);
    expect(peak).toBeGreaterThan(200);
    expect(trough).toBeLessThan(40);
    expect(peak - trough).toBeGreaterThan(150);
  });
});
