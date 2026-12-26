import { BoxGeometry, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { float } from 'three/tsl';
import { createHeightSource } from './lod-height';
import { LodTerrainBody, TERRAIN_DEFAULTS } from './lod-terrain-body';
import type { LodTerrainVolume } from './lod-terrain-volume';

describe('LodTerrainBody local volume', () => {
  const radius = 6371000;
  function setup(kind: 'plane' | 'sphere') {
    const material = new MeshBasicNodeMaterial();
    const mask = float(1).greaterThan(0);
    material.maskNode = mask;
    const body = new LodTerrainBody({
      ...TERRAIN_DEFAULTS, detailNoise: 0, leafCap: 256, cull: true, material, morph: true,
      domain: { kind, sizeM: radius, warp: 'equal-angle' }, heights: createHeightSource('flat', kind),
    });
    const y = kind === 'plane' ? 0 : radius;
    const volume: LodTerrainVolume = {
      bounds: { anchorM: [0, y, 0], minM: [-4, -2, -4], maxM: [4, 2, 4] },
      geometry: new BoxGeometry(), material: new MeshBasicMaterial(), rangeM: 100,
    };
    const camera = new PerspectiveCamera();
    camera.position.set(0, y + 3, 0);
    body.setVolume(volume);
    body.update(camera, 300);
    const local = () => body.object.children.find(o => o !== body.surface.mesh)!;
    const dispose = () => {
      body.dispose();
      expect(material.maskNode).toBe(mask);
      volume.geometry.dispose();
      volume.material.dispose();
      material.dispose();
    };
    return { body, camera, volume, local, dispose };
  }

  for (const kind of ['plane', 'sphere'] as const) {
    it('keeps the cutout with the mesh on rebase, distance changes and rebuild on ' + kind, () => {
      const { body, camera, local, dispose } = setup(kind);
      const site = local();
      expect(site.position.toArray()).toEqual([0, -3, 0]);
      const shift = 1e9;
      body.setCenter([shift, -shift, 0]);
      camera.position.set(shift + 0.125, camera.position.y - shift, 0);
      body.update(camera, 300);
      expect(site.position.toArray()).toEqual([-0.125, -3, 0]);
      camera.position.z = 200;
      body.update(camera, 300);
      expect(site.visible).toBe(false);
      camera.position.z = 1;
      const before = body.surface;
      body.configure({ ...body.settings, patchCells: 32 });
      body.update(camera, 300);
      expect(body.surface).not.toBe(before);
      expect(body.surface.probeMaterial.maskNode).toBeTruthy();
      expect(local()).toBe(site);
      expect(site.visible).toBe(true);
      dispose();
    });
  }

  it('restores the whole surface on a projected map and returns to the same site', () => {
    const { body, camera, local, dispose } = setup('sphere');
    const site = local();
    body.setMorph({ morph: 0.2, projection: 'equal-earth' });
    body.update(camera, 300);
    expect(site.visible).toBe(false);
    body.setMorph(undefined);
    body.update(camera, 300);
    expect(site.visible).toBe(true);
    dispose();
  });

  it('keeps the previous site on error, swaps without recompiling and leaves disposal to the caller', () => {
    const { body, camera, volume, local, dispose } = setup('plane');
    const previous = local();
    const version = body.surface.material.version;
    const release = spyOn(volume.geometry, 'dispose').and.callThrough();
    for (const invalid of [{ rangeM: NaN }, { overlapM: -1 }, { overlapM: 2 }]) {
      expect(() => body.setVolume({ ...volume, ...invalid })).toThrowError(RangeError);
    }
    expect(local()).toBe(previous);
    expect(previous.visible).toBe(true);
    body.setVolume({ ...volume, bounds: { ...volume.bounds, anchorM: [5, 0, 0] } });
    body.update(camera, 300);
    expect(previous.parent).toBeNull();
    expect(local().position.x).toBe(5);
    body.setVolume(undefined);
    body.update(camera, 300);
    expect(body.object.children).toEqual([body.surface.mesh]);
    expect(body.surface.material.version).toBe(version);
    expect(release).not.toHaveBeenCalled();
    dispose();
  });
});
