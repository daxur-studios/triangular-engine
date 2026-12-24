// Bare scene for checking LodWater without Angular. Driven through window.lab by look.mjs and check.mjs.
import * as T from 'three';
import { NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { cameraProjectionMatrixInverse, cameraWorldMatrix, mix, positionGeometry, uniform, varying, vec3, vec4 } from 'three/tsl';
import { LodWater } from '../../projects/triangular-engine/lod-water/lod-water';
import type { WaterShape } from '../../projects/triangular-engine/lod-water/water-shape';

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
const sun = new T.DirectionalLight(0xfff1d6, 3);
scene.add(sun, sun.target, new T.HemisphereLight(0xcfe6ff, 0x3a6478, 1.4));

// A plain sky in the same colours the water reflects.
const upWorld = uniform(new T.Vector3(0, 1, 0));
const sunWorld = uniform(new T.Vector3());
const space = uniform(0);
const horizon = uniform(new T.Color());
const zenith = uniform(new T.Color());
const skyMaterial = new NodeMaterial();
skyMaterial.depthTest = skyMaterial.depthWrite = false;
{
  const at: any = positionGeometry.xy;
  skyMaterial.vertexNode = vec4(at, 0.5, 1);
  const far: any = cameraProjectionMatrixInverse.mul(vec4(at, 0.5, 1));
  const ray: any = (varying(cameraWorldMatrix.mul(vec4(far.xyz.div(far.w), 0)).xyz) as any).normalize();
  const facing = ray.dot(sunWorld).max(0);
  const air = mix(horizon, zenith, ray.dot(upWorld).max(0).pow(0.55)).add(vec3(1, 0.8, 0.5).mul(facing.pow(24).mul(0.25)));
  const disc = vec3(1, 0.95, 0.85).mul(facing.smoothstep(0.99994, 0.99997)).mul(14);
  skyMaterial.fragmentNode = vec4((mix(air, vec3(0.002, 0.004, 0.01), space) as any).add(disc) as any, 1);
}
const triangle = new T.BufferGeometry();
triangle.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const sky = new T.Mesh(triangle, skyMaterial);
sky.frustumCulled = false;
sky.renderOrder = -100;
scene.add(sky);

const body = new T.Group();
const things = new T.Group();
scene.add(body);
body.add(things);
let water: LodWater;
let shape: WaterShape;

/** A frame on the surface: columns along, up, across. */
function frameAt(u: number, v: number, h: number): T.Matrix4 {
  const m = new T.Matrix4();
  if (shape.kind === 'plane') return m.makeTranslation(u, h, v);
  const r = shape.radiusM;
  if (shape.kind === 'cylinder') {
    const a = u / r - Math.PI / 2;
    const up = new T.Vector3(-Math.cos(a), -Math.sin(a), 0);
    const x = new T.Vector3(-Math.sin(a), Math.cos(a), 0);
    return m.makeBasis(x, up, new T.Vector3(0, 0, 1)).setPosition(up.clone().multiplyScalar(h - r).setZ(v));
  }
  const b = v / r + 0.5; // Away from every special place.
  const a = u / r + 0.3;
  const up = new T.Vector3(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b));
  const x = new T.Vector3(Math.cos(a), -Math.sin(a), 0);
  return m.makeBasis(x, up, x.clone().cross(up)).setPosition(up.clone().multiplyScalar(r + h));
}

function props(): void {
  things.clear();
  const orange = new T.MeshStandardMaterial({ color: 0xff5a14, roughness: 0.5 });
  const ivory = new T.MeshStandardMaterial({ color: 0xfff6dc });
  const sand = new T.MeshStandardMaterial({ color: 0xcbb27c, roughness: 1 });
  const place = (mesh: T.Object3D, u: number, v: number, h: number) => {
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(frameAt(u, v, h));
    things.add(mesh);
  };
  for (const [u, v] of [[-3, -9], [4, -18], [11, -42], [-14, -80], [30, -160]]) {
    place(new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 9, 24), ivory), u, v, -1.5);
    for (let i = 0; i < 5; i++) {
      place(new T.Mesh(new T.CylinderGeometry(0.37, 0.37, 0.7, 24), orange), u, v, 2.4 - 1.5 * i);
    }
  }
  place(new T.Mesh(new T.SphereGeometry(60, 64, 48), sand), 90, -190, -48);
  place(new T.Mesh(new T.BoxGeometry(24, 1, 24), sand), -3, -10, -7);
}

const lab = {
  renderer, scene, camera, body, things, T, frameAt,
  get water() { return water; },
  world(kind: WaterShape['kind'], radiusM = kind === 'cylinder' ? 1200 : 6_371_000) {
    water?.dispose();
    shape = kind === 'plane' ? { kind } : { kind, radiusM };
    water = new LodWater(shape, { reversedDepth: renderer.reversedDepthBuffer });
    water.body = body;
    scene.add(water.object);
    props();
  },
  /** Metres along the surface, height, and where to look in radians. */
  view(u: number, v: number, h: number, yaw = 0, pitch = 0) {
    // Keep the camera at the origin and move the world, as a game with a floating origin does.
    const m = frameAt(u, v, h);
    body.position.setFromMatrixPosition(m).negate();
    camera.quaternion.setFromRotationMatrix(m).multiply(new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, 0, 'YXZ')));
    upWorld.value.setFromMatrixColumn(m, 1);
    space.value = shape.kind === 'sphere' ? 1 - Math.exp(-Math.max(0, h) * 0.00006) : 0;
    const s = new T.Vector3(0.45, 0.42, -0.85).normalize().transformDirection(m);
    sun.position.copy(s).multiplyScalar(100);
    sunWorld.value.copy(s);
    water.sunDirection.copy(s);
  },
  draw() {
    const look = (water as any).u;
    horizon.value.copy(look.horizon.value);
    zenith.value.copy(look.zenith.value);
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
