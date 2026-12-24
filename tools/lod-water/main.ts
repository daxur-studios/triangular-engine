// Bare scene for checking LodWater without Angular. Driven through window.lab by look.mjs and check.mjs.
import * as T from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { LodWater } from '../../projects/triangular-engine/lod-water/lod-water';
import type { WaterShape } from '../../projects/triangular-engine/lod-water/water-shape';
import { WaterScene } from '../../projects/demo-app/src/app/pages/lod-water/water-scene';

/* eslint-disable @typescript-eslint/no-explicit-any */
const query = new URLSearchParams(location.hash.slice(1));
const reversed = !query.has('standard');
const renderer = new WebGPURenderer({
  antialias: query.has('msaa'),
  reversedDepthBuffer: reversed,
  forceWebGL: query.has('webgl'),
  trackTimestamp: true,
  powerPreference: 'high-performance',
} as never);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);

const scene = new T.Scene();
const camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, reversed ? 0.05 : 0.1, reversed ? 1e8 : 2e4);
const world = new WaterScene(scene);
let water: LodWater;

const lab = {
  renderer, scene, camera, body: world.body, things: world.things, T,
  frameAt: (u: number, v: number, h: number) => world.frameAt(u, v, h),
  get water() { return water; },
  world(kind: WaterShape['kind'], radiusM = kind === 'cylinder' ? 1200 : 6_371_000) {
    water?.dispose();
    const shape: WaterShape = kind === 'plane' ? { kind } : { kind, radiusM };
    water = new LodWater(shape, { reversedDepth: renderer.reversedDepthBuffer });
    water.body = world.body;
    scene.add(water.object);
    world.world(shape);
    world.raft.visible = false;
  },
  view(u: number, v: number, h: number, yaw = 0, pitch = 0) {
    world.view(camera, u, v, h, yaw, pitch);
    water.sunDirection.copy(world.sun);
  },
  draw() {
    const look = (water as any).u;
    world.paintSky({ horizon: look.horizon.value, zenith: look.zenith.value });
    water.update(camera);
    renderer.render(scene, camera);
  },
  gpu: () => renderer.resolveTimestampsAsync('render' as never),
  settled: () => (renderer.backend as any).device?.queue.onSubmittedWorkDone(),
};

void renderer.init().then(() => {
  lab.world('sphere');
  lab.view(0, 0, 3);
  lab.draw();
  (window as any).lab = lab;
});
