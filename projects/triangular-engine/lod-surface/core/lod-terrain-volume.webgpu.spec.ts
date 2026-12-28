import { Color, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three';
import { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { createHeightSource } from './lod-height';
import { LodTerrainBody, TERRAIN_DEFAULTS } from './lod-terrain-body';

describe('Local ground coverage', () => {
  it('reveals a recessed floor without exposing sky around its rim', async ({ skip }) => {
    const { gpu } = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
    if (!await gpu?.requestAdapter()) return skip('A WebGPU adapter is required');
    const renderer = new WebGPURenderer({ antialias: false, reversedDepthBuffer: true });
    renderer.highPrecision = true;
    await renderer.init();
    const size = 128;
    renderer.setSize(size, size);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const camera = new PerspectiveCamera(60, 1, 0.1, 4e7);
    camera.up.set(0, 0, -1);
    const scene = new Scene();
    scene.background = new Color(0x00ff00);
    const shell = new MeshBasicNodeMaterial({ color: 0x0000ff });
    const material = new MeshBasicMaterial({ color: 0xff0000 });
    const geometry = new PlaneGeometry(8, 8, 2, 2).rotateX(-Math.PI / 2);
    geometry.getAttribute('position').setY(4, -1);
    const undersized = geometry.clone().scale(0.9, 1, 0.9);
    try {
      for (const kind of ['sphere', 'plane'] as const) {
        const r = kind === 'sphere' ? 6371000 : 0;
        const body = new LodTerrainBody({
          ...TERRAIN_DEFAULTS, heights: createHeightSource('flat', kind), detailNoise: 0,
          domain: { kind, warp: 'equal-angle', sizeM: r || 1000 }, material: shell, cull: true,
        });
        scene.add(body.object);
        const bounds = { anchorM: [0, r, 0], minM: [-4, -2, -4], maxM: [4, 2, 4] } as const;
        const site = { bounds, geometry, material, rangeM: 100 };
        const frame = (shift: number) => {
          body.setCenter([shift, shift, shift]);
          camera.position.set(shift, shift + r + 12, shift);
          camera.lookAt(shift, shift + r, shift);
          body.update(camera, size);
          renderer.render(scene, camera);
          ctx.drawImage(renderer.domElement, 0, 0);
          const { data } = ctx.getImageData(0, 0, size, size);
          const centre = 4 * (size * size / 2 + size / 2);
          return {
            floor: data[centre], ground: data[2],
            gap: data.some((value, i) => i % 4 === 1 && value > 128),
          };
        };
        try {
          body.setVolume(site);
          const sealed = { floor: 255, ground: 255, gap: false };
          expect(frame(0)).toEqual(sealed);
          expect(frame(1e9)).toEqual(sealed);
          body.setVolume({ ...site, geometry: undersized });
          expect(frame(0).gap).toBe(true);
          body.setVolume(undefined);
          expect(frame(0)).toEqual({ floor: 0, ground: 255, gap: false });
        } finally {
          body.dispose();
        }
      }
    } finally {
      undersized.dispose();
      geometry.dispose();
      material.dispose();
      shell.dispose();
      renderer.dispose();
    }
  }, 30000);
});
