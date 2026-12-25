// Bare scene for checking LodWater without Angular. Driven through window.lab by look.mjs and check.mjs.
import * as T from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { LodWater } from '../../projects/triangular-engine/lod-water/lod-water';
import type { WaterShape } from '../../projects/triangular-engine/lod-water/water-shape';
import { River, type RiverSimFactory } from './river';
import { Coast } from '../../projects/demo-app/src/app/pages/lod-water/coast';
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
let river: River | undefined;
let coast: Coast | undefined;
let walls: T.Group | undefined;

const lab = {
  renderer, scene, camera, body: world.body, things: world.things, T,
  frameAt: (u: number, v: number, h: number) => world.frameAt(u, v, h),
  get water() { return water; },
  get river() { return river; },
  get coast() { return coast; },
  world(kind: WaterShape['kind'], radiusM = kind === 'cylinder' ? 1200 : 6_371_000, lengthM?: number) {
    river?.dispose();
    river = undefined;
    coast?.dispose();
    coast = undefined;
    walls?.removeFromParent();
    walls = undefined;
    water?.dispose();
    const shape: WaterShape = kind === 'plane' ? { kind } : kind === 'sphere' ? { kind, radiusM } : { kind, radiusM, lengthM };
    water = new LodWater(shape, { reversedDepth: renderer.reversedDepthBuffer });
    water.body = world.body;
    scene.add(water.object);
    world.world(shape);
    world.raft.visible = false;
  },
  /** The island with its river. Needs a build with a simulation. */
  addRiver() {
    const { riverSim } = window as unknown as { riverSim?: RiverSimFactory };
    if (!riverSim) throw Error('Build with a simulation checkout: node tools/lod-water/build.mjs <root>');
    world.things.clear();
    river = new River(water, world.body, world.frameAt(0, 0, 0), riverSim, world.frameAt(-41, -2, 0));
  },
  /** A bay with breakers, a boat and a tunnel. */
  addCoast() {
    world.things.clear();
    coast = new Coast(water, world.body, world.frameAt(0, 0, 0));
  },
  /** Run the clock and whatever moves in the scene. */
  advance(seconds: number) {
    if (river) river.advance(seconds);
    else water.time += seconds;
    coast?.advance(seconds);
  },
  /** A hull around a habitat with ends: a glass disc and a ring of beach at each. */
  addHull() {
    const { shape } = water;
    if (shape.kind !== 'cylinder' || !shape.lengthM) throw Error('Expected a cylinder with ends');
    walls = hull(shape.radiusM, shape.lengthM);
    world.body.add(walls);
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

function hull(radius: number, length: number): T.Group {
  const group = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0x8d99a3, roughness: 0.6, metalness: 0.2, side: T.DoubleSide });
  const sand = new T.MeshStandardMaterial({ color: 0xcdb685, roughness: 1, side: T.DoubleSide });
  const bed = new T.MeshStandardMaterial({ color: 0x9c8f6b, roughness: 1, side: T.DoubleSide });
  const ring = (inner: number, outer: number, z: number, material: T.Material) => {
    const mesh = new T.Mesh(new T.RingGeometry(inner, outer, 128, 1), material);
    mesh.position.z = z;
    group.add(mesh);
  };
  const tube = (r: number, from: number, to: number, r2: number, material: T.Material) => {
    // A cone's axis is Y; turned to Z its top faces +Z.
    const mesh = new T.Mesh(new T.CylinderGeometry(r2, r, to - from, 128, 1, true), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = (from + to) / 2;
    group.add(mesh);
  };
  const half = length / 2;
  const deep = radius + 14;
  const shore = Math.min(60, 0.15 * length);
  tube(deep, -half + shore, half - shore, deep, bed);
  tube(radius - 7, -half, -half + shore, deep, sand);
  tube(deep, half - shore, half, radius - 7, sand);
  tube(deep + 6, -half, half, deep + 6, steel);
  for (const z of [-half, half]) {
    // An open end with a rim, and spokes that hold the axle.
    ring(radius - 16, deep + 6, z, steel);
    for (let i = 0; i < 6; i++) {
      const spoke = new T.Mesh(new T.BoxGeometry(2 * radius - 20, 5, 5), steel);
      spoke.rotation.z = (i * Math.PI) / 6;
      spoke.position.z = z;
      group.add(spoke);
    }
  }
  return group;
}
