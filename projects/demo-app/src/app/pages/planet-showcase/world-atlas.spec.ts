import { PerspectiveCamera, Vector3 } from 'three';
import { buildPlanetGraphCore, findCellAt, findCellPath } from 'triangular-engine/worldgen';
import { createHeightSource, LodTerrainBody, TERRAIN_DEFAULTS, cellPlanetFor, resolveCellPlanetWorld } from 'triangular-engine/lod-surface/core';
import { biomeMap } from './biomes';
import { crossingCentre, frameAtlas, regularGrid, shareShoreline, wrapLongitude } from './world-atlas';

describe('Inhabited atlas', () => {
  const regular = regularGrid(17);
  const natural = buildPlanetGraphCore({seed:17,cellCount:1000,jitter:0.15,relaxationIterations:2});

  it('closes a geodesic sphere with 990 hexagons and twelve pentagons', () => {
    expect(regular.cells.filter(c => c.neighbors.length===6).length).toBe(990);
    expect(regular.cells.filter(c => c.neighbors.length===5).length).toBe(12);
    expect(regular.cells.every(c => c.corners.length===c.neighbors.length &&
      c.neighbors.every(id=>regular.cells[id].neighbors.includes(c.id)))).toBeTrue();
  });

  for (const graph of [natural,regular]) {
    it('takes the short route across the map cut on ' + graph.cells.length + ' cells', () => {
      const at = (deg:number) => findCellAt(graph, {x:Math.sin(deg*Math.PI/180),y:0,z:Math.cos(deg*Math.PI/180)}).id;
      const start = at(172), end = at(-172);
      const route = findCellPath(graph,start,end)!;
      expect(route[0]).toBe(start);
      expect(route.at(-1)).toBe(end);
      expect(route.length).toBeLessThan(9);
      expect(route.every((id,i)=>!i || graph.cells[id].neighbors.includes(route[i-1]))).toBeTrue();
    });
  }

  it('keeps the ice mask tied to natural water cells when tile IDs change', () => {
    const world = resolveCellPlanetWorld({ ...cellPlanetFor(600000), seed: 42 });
    const { map, ids, ice } = biomeMap(world);
    const data = ice.image.data as Uint8Array;
    const indices = ids.image.data as Uint8Array;
    let count = 0;
    for (let i = 0; i < data.length / 2; i++) {
      const id = indices[i * 4] + 256 * indices[i * 4 + 1];
      const frozen = !world.tectonics.isLand[id] && world.ecology.biome[id] === 'ice_cap';
      if (data[2 * i + 1] !== (world.tectonics.isLand[id] ? 255 : 0)) throw new Error('Land mismatch at texel ' + i);
      if (data[2 * i] !== (frozen ? 255 : 0)) throw new Error('Ice mismatch at texel ' + i);
      if (frozen) count++;
    }
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(data.length / 2);
    indices.fill(0);
    expect(data.filter((x, i) => i % 2 === 0 && x === 255).length).toBe(count);
    map.dispose();
    ids.dispose();
    ice.dispose();
  });

  it('shares one hysteresis history, including the sea in bounds, and releases it on reconfiguration', () => {
    const settings = {
      ...TERRAIN_DEFAULTS, detailNoise: 0, leafCap: 128, cull: true, morph: true,
      domain: { kind: 'sphere', sizeM: 600000, warp: 'equal-angle' } as const,
      heights: createHeightSource('flat', 'sphere'),
    };
    const sea = new LodTerrainBody(settings);
    const ground = new LodTerrainBody({ ...settings, heights: { ...settings.heights,
      nodeRange(face, level, i, j, out) {
        out[0] = face ? -700 : 22;
        out[1] = face ? -500 : 86;
      },
    } });
    const original = sea.selector.settings;
    const order = sea.surface.mesh.renderOrder;
    const release = shareShoreline(ground, sea);
    const range: [number, number] = [0, 0];
    const bounds = sea.selector.settings.heightRanges!;
    bounds.nodeRange(0, 0, 0, 0, range);
    expect(range).toEqual([0, 86]);
    bounds.nodeRange(1, 0, 0, 0, range);
    expect(range).toEqual([-700, 0]);
    const camera = new PerspectiveCamera(44, 2550 / 1302);
    for (const lonDeg of [-157, -124, -87, -124]) {
      frameAtlas(camera, { lonDeg, latDeg: 30.77 }, 0, 1);
      ground.update(camera, 1302);
      const version = ground.selector.version;
      sea.update(camera, 1302);
      expect(sea.selector).toBe(ground.selector);
      expect(sea.selector.version).toBe(version);
      expect(sea.surface.mesh.renderOrder).toBeGreaterThan(ground.surface.mesh.renderOrder);
    }
    ground.configure({ ...settings, cellPixels: 8 });
    const replacement = ground.selector;
    release();
    expect(ground.selector).toBe(replacement);
    expect(sea.selector.settings).toBe(original);
    expect(sea.surface.mesh.renderOrder).toBe(order);
    ground.dispose();
    sea.dispose();
  });

  it('keeps the crossing direction centred through the bend and wraps longitude', () => {
    const camera = new PerspectiveCamera(44,16/9);
    const direction = new Vector3(0.001,0.37,-1).normalize();
    const centre = crossingCentre(direction);
    expect(wrapLongitude(181)).toBe(-179);
    expect(wrapLongitude(-181)).toBe(179);
    for (const morph of [0,0.25,0.5,0.75,1]) {
      frameAtlas(camera,centre,morph,1);
      expect(camera.getWorldDirection(new Vector3()).dot(direction)).toBeCloseTo(-1,8);
      expect(camera.near).toBeGreaterThan(0);
      expect(camera.far).toBeGreaterThan(camera.position.length());
    }
  });
});
