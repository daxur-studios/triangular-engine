import {
  CELL_PLANET_TERRAIN_STYLE_VERSION,
  createCellPlanetTerrainStyleDescriptor,
  isCellPlanetTerrainStyle,
  selectCellPlanetSurfaceSampler,
} from './cell-planet-terrain-style';

describe('cell planet terrain styles', () => {
  it('accepts only the versioned shared style kinds', () => {
    expect(isCellPlanetTerrainStyle('blended')).toBe(true);
    expect(isCellPlanetTerrainStyle('cell-features')).toBe(true);
    expect(isCellPlanetTerrainStyle('illustrative')).toBe(true);
    expect(isCellPlanetTerrainStyle('unknown')).toBe(false);
    expect(isCellPlanetTerrainStyle(undefined)).toBe(false);
  });

  it('creates a serializable descriptor for worker and route identity', () => {
    expect(createCellPlanetTerrainStyleDescriptor('cell-features')).toEqual({
      version: CELL_PLANET_TERRAIN_STYLE_VERSION,
      kind: 'cell-features',
    });
  });

  it('routes the styles to different shared samplers', () => {
    const baseSampler = { sample: vi.fn() } as never;
    const featureSampler = { sample: vi.fn() } as never;
    const cellFeatureSampler = { sample: vi.fn() } as never;
    const illustrativeSampler = { sample: vi.fn() } as never;
    const world = { baseSampler, featureSampler, cellFeatureSampler, illustrativeSampler } as never;

    expect(selectCellPlanetSurfaceSampler(world, 'blended', true)).toBe(featureSampler);
    expect(selectCellPlanetSurfaceSampler(world, 'cell-features', true)).toBe(cellFeatureSampler);
    expect(selectCellPlanetSurfaceSampler(world, 'illustrative', true)).toBe(illustrativeSampler);
    expect(selectCellPlanetSurfaceSampler(world, 'illustrative', false)).toBe(baseSampler);
    expect(selectCellPlanetSurfaceSampler(world, 'cell-features', false)).toBe(baseSampler);
  });
});
