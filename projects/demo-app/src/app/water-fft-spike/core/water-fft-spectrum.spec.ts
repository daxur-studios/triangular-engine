import {
  CASCADE_LENGTHS_M,
  WATER_SPECTRUM_DEFAULTS,
  cascadeBandWindow,
  cascadeHeightVariance,
  createWaterSpectrum,
  significantWaveHeightM,
  spectralDensity,
  type CascadeIndex,
} from './water-fft-spectrum';
import { ANALYTIC_BAND, analyticBandVariance, buildSpectrumWaveTable } from './water-fft-waves';
import { FAR_BLEND_FULL_M, FAR_BLEND_START_M, farBlendWeight, farSlopeVariance, slickField } from './water-fft-far-field';

describe('water FFT spectrum', () => {
  const spectrum = createWaterSpectrum(WATER_SPECTRUM_DEFAULTS);

  it('puts the manual peak at the requested wavelength', () => {
    const manual = createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, automatic: false, peakWavelengthM: 38 });
    expect(manual.peakWavelengthM).toBeCloseTo(38, 6);
  });

  it('moves the automatic peak out with fetch and never below the fully developed limit', () => {
    const shortFetch = createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, automatic: true, fetchKm: 20 });
    const longFetch = createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, automatic: true, fetchKm: 150 });
    expect(longFetch.peakWavelengthM).toBeGreaterThan(shortFetch.peakWavelengthM);
    // The fully developed cap: a 25 m/s wind cannot build a sea with a peak above ~0.855× the wind-sea peak.
    const capped = createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 25, automatic: true, fetchKm: 150 });
    expect(capped.peakWavelengthM).toBeLessThan(400);
  });

  it('partitions wavenumber space: the cascade windows sum to one at every k', () => {
    // The gate the reference uses: a gap shows as missing slopes, an overlap as doubled ones.
    for (let i = 0; i < 400; i++) {
      const k = 0.005 * (200 / 0.005) ** (i / 399);
      const sum = CASCADE_LENGTHS_M.reduce(
        (total, _length, band) => total + cascadeBandWindow(band as CascadeIndex, k, spectrum),
        0,
      );
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    }
  });

  it('gives every cascade a positive share of the height variance', () => {
    for (let band = 0; band < CASCADE_LENGTHS_M.length; band++) {
      expect(cascadeHeightVariance(band as CascadeIndex, spectrum)).toBeGreaterThan(0);
    }
  });

  it('reports a significant wave height in a physical range for 12 m/s', () => {
    const height = significantWaveHeightM(spectrum);
    expect(height).toBeGreaterThan(0.8);
    expect(height).toBeLessThan(9);
  });

  it('grows the sea with wind speed', () => {
    const calm = significantWaveHeightM(createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 4 }));
    const storm = significantWaveHeightM(createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 20 }));
    expect(storm).toBeGreaterThan(calm * 1.5);
  });

  it('is flat water at zero wind', () => {
    const flat = createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 0, automatic: true });
    expect(significantWaveHeightM(flat)).toBeLessThan(0.02);
  });

  it('spreads energy away from the wind direction but not evenly', () => {
    const k = 2 * Math.PI / 38;
    const along = spectralDensity(k * spectrum.windX, k * spectrum.windZ, spectrum);
    const across = spectralDensity(-k * spectrum.windZ, k * spectrum.windX, spectrum);
    expect(along).toBeGreaterThan(across * 2);
  });
});

describe('water FFT analytic wave table', () => {
  const spectrum = createWaterSpectrum(WATER_SPECTRUM_DEFAULTS);

  it('is the same table on every build', () => {
    expect(buildSpectrumWaveTable(spectrum)).toEqual(buildSpectrumWaveTable(spectrum));
  });

  it('covers the analytic band with distinct wavelengths', () => {
    const waves = buildSpectrumWaveTable(spectrum);
    const sorted = waves.map((wave) => wave.wavelengthM).sort((a, b) => b - a);
    expect(sorted[0]).toBeLessThanOrEqual(ANALYTIC_BAND.longestM);
    expect(sorted[sorted.length - 1]).toBeGreaterThanOrEqual(ANALYTIC_BAND.shortestM * 0.6);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i - 1] / sorted[i]).toBeGreaterThan(1.002);
  });

  it('spends the band variance the spectrum says it has, within a quarter', () => {
    // Each wave takes its log slot's integrated variance; the slots tile the band exactly, so the table's total
    // variance must land on the analytic band's integral. A bias here would make the near water too rough or too
    // calm against its own far field.
    const waves = buildSpectrumWaveTable(spectrum);
    const table = waves.reduce((total, wave) => total + (wave.amplitudeM * wave.amplitudeM) / 2, 0);
    const band = analyticBandVariance(spectrum);
    expect(Math.abs(table - band) / band).toBeLessThan(0.25);
  });

  it('carries deep-water dispersion on every wave', () => {
    for (const wave of buildSpectrumWaveTable(spectrum)) {
      const k = (2 * Math.PI) / wave.wavelengthM;
      expect(wave.angularSpeed).toBeCloseTo(Math.sqrt(9.81 * k), 10);
    }
  });

  it('points most waves downwind', () => {
    const waves = buildSpectrumWaveTable(spectrum);
    const downwind = waves.filter((wave) => wave.dirX * spectrum.windX + wave.dirZ * spectrum.windZ > 0).length;
    expect(downwind).toBeGreaterThan(waves.length * 0.7);
  });
});

describe('water FFT far field', () => {
  const spectrum = createWaterSpectrum(WATER_SPECTRUM_DEFAULTS);

  it('starts at zero, reaches one and never goes backwards', () => {
    expect(farBlendWeight(0)).toBe(0);
    expect(farBlendWeight(FAR_BLEND_START_M)).toBe(0);
    expect(farBlendWeight(FAR_BLEND_FULL_M)).toBe(1);
    expect(farBlendWeight(50_000)).toBe(1);
    let previous = 0;
    for (let d = 0; d <= 2000; d += 10) {
      const weight = farBlendWeight(d);
      expect(weight).toBeGreaterThanOrEqual(previous - 1e-12);
      previous = weight;
    }
  });

  it('has positive roughness that grows with wind', () => {
    const calm = farSlopeVariance(createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 5 }));
    const storm = farSlopeVariance(createWaterSpectrum({ ...WATER_SPECTRUM_DEFAULTS, windSpeedMS: 20 }));
    expect(calm).toBeGreaterThan(0);
    expect(storm).toBeGreaterThan(calm);
  });

  it('is not a tile: distant points differ, and the field is bounded', () => {
    const points: number[] = [];
    for (let i = 0; i < 200; i++) {
      // 1 km apart along a line: a repeating texture would return to its start long before this.
      const value = slickField(i * 1000, 0, 0, 1, 0);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      points.push(value);
    }
    const first = points[0];
    expect(points.slice(1).some((value) => Math.abs(value - first) > 0.15)).toBe(true);
    // No sub-1000 m period: compare the field against itself shifted by each plausible tile size.
    for (const period of [384, 512, 1024, 2048]) {
      let matches = 0;
      for (let i = 0; i < 200; i++) {
        if (Math.abs(slickField(i * 1000, 0, 0, 1, 0) - slickField(i * 1000 + period, 0, 0, 1, 0)) < 0.02) matches++;
      }
      expect(matches).toBeLessThan(120);
    }
  });

  it('drifts the slick field with the wind over time', () => {
    expect(slickField(10_000, 0, 0, 1, 0)).not.toBeCloseTo(slickField(10_000, 0, 30, 1, 0), 3);
  });
});
