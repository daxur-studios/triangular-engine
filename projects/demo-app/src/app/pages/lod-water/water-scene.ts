import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Euler,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Camera,
  type Object3D,
  type Scene,
} from 'three';
import { NodeMaterial } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Vec3, WaterLook, WaterShape } from 'triangular-engine/lod-water';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { cameraProjectionMatrixInverse, cameraWorldMatrix, mix, positionGeometry, smoothstep, uniform, varying, vec3, vec4 } =
  TSL as any;

/** Marker poles, an island, a raft and a sky on any of the three worlds. Shared by the demo page and tools/lod-water. */
export class WaterScene {
  /** Moves under a camera that stays at the origin, as a game with a floating origin does. */
  readonly body = new Group();
  readonly things = new Group();
  readonly raft = new Group();
  readonly sun = new Vector3();
  shape: WaterShape = { kind: 'plane' };

  private readonly light = new DirectionalLight(0xfff1d6, 3);
  private readonly ambient = new HemisphereLight(0xcfe6ff, 0x3a6478, 1.4);
  private readonly up = uniform(new Vector3(0, 1, 0));
  private readonly sunWorld = uniform(new Vector3());
  private readonly space = uniform(0);
  private readonly horizon = uniform(new Color());
  private readonly zenith = uniform(new Color());
  private readonly sky: Mesh;

  constructor(private readonly scene: Scene) {
    const material = new NodeMaterial();
    material.depthTest = material.depthWrite = false;
    const at = positionGeometry.xy;
    material.vertexNode = vec4(at, 0.5, 1);
    const far = cameraProjectionMatrixInverse.mul(vec4(at, 0.5, 1));
    const ray = varying(cameraWorldMatrix.mul(vec4(far.xyz.div(far.w), 0)).xyz).normalize();
    const facing = ray.dot(this.sunWorld).max(0);
    const air = mix(this.horizon, this.zenith, ray.dot(this.up).max(0).pow(0.55)).add(
      vec3(1, 0.8, 0.5).mul(facing.pow(24).mul(0.25)),
    );
    const disc = vec3(1, 0.95, 0.85).mul(smoothstep(0.99994, 0.99997, facing)).mul(14);
    material.fragmentNode = vec4(mix(air, vec3(0.002, 0.004, 0.01), this.space).add(disc), 1);
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.sky = new Mesh(triangle, material);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.body.add(this.things);
    this.scene.add(this.body, this.light, this.light.target, this.ambient, this.sky);
  }

  world(shape: WaterShape): void {
    this.shape = shape;
    this.clear();
    const orange = new MeshStandardMaterial({ color: 0xff5a14, roughness: 0.5 });
    const ivory = new MeshStandardMaterial({ color: 0xfff6dc });
    const sand = new MeshStandardMaterial({ color: 0xcbb27c, roughness: 1 });
    const wood = new MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
    const place = (mesh: Object3D, u: number, v: number, h: number) => {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(this.frameAt(u, v, h));
      this.things.add(mesh);
    };
    const pole = new CylinderGeometry(0.35, 0.35, 9, 24);
    const stripe = new CylinderGeometry(0.37, 0.37, 0.7, 24);
    for (const [u, v] of [[-3, -9], [4, -18], [11, -42], [-14, -80], [30, -160]]) {
      place(new Mesh(pole, ivory), u, v, -1.5);
      for (let i = 0; i < 5; i++) place(new Mesh(stripe, orange), u, v, 2.4 - 1.5 * i);
    }
    place(new Mesh(new SphereGeometry(60, 64, 48), sand), 90, -190, -48);
    place(new Mesh(new BoxGeometry(24, 1, 24), sand), -3, -10, -7);

    const deck = new Mesh(new BoxGeometry(3, 0.7, 5), wood);
    const cabin = new Mesh(new BoxGeometry(1.6, 1.3, 1.8), ivory);
    cabin.position.set(0, 0.95, 0.9);
    const mast = new Mesh(new CylinderGeometry(0.06, 0.06, 3.4, 12), orange);
    mast.position.set(0, 2, -0.8);
    this.raft.clear();
    this.raft.add(deck, cabin, mast);
    this.raft.matrixAutoUpdate = false;
    this.things.add(this.raft);
  }

  /** A frame on the surface: columns along, up and across. `u` and `v` are metres over the surface. */
  frameAt(u: number, v: number, h: number): Matrix4 {
    const shape = this.shape;
    const m = new Matrix4();
    if (shape.kind === 'plane') return m.makeTranslation(u, h, v);
    const r = shape.radiusM;
    if (shape.kind === 'cylinder') {
      const a = u / r - Math.PI / 2;
      const up = new Vector3(-Math.cos(a), -Math.sin(a), 0);
      const x = new Vector3(-Math.sin(a), Math.cos(a), 0);
      return m.makeBasis(x, up, new Vector3(0, 0, 1)).setPosition(up.clone().multiplyScalar(h - r).setZ(v));
    }
    const b = v / r + 0.5; // Away from every special place.
    const a = u / (r * Math.cos(b)) + 0.3; // Metres stay metres away from the equator.
    const up = new Vector3(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b));
    const x = new Vector3(Math.cos(a), -Math.sin(a), 0);
    return m.makeBasis(x, up, x.clone().cross(up)).setPosition(up.clone().multiplyScalar(r + h));
  }

  /** Ride the raft on the water at a place, using the height physics would use. */
  float(u: number, v: number, heightAt: (point: Vec3) => number): void {
    const at = (du: number, dv: number) => {
      const e = this.frameAt(u + du, v + dv, 0).elements;
      return heightAt([e[12], e[13], e[14]]);
    };
    const [left, right, front, back] = [at(-1.5, 0), at(1.5, 0), at(0, -2.5), at(0, 2.5)];
    const tilt = new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3((left - right) / 3, 1, (front - back) / 5).normalize(),
    );
    this.raft.matrix
      .copy(this.frameAt(u, v, (left + right + front + back) / 4 + 0.1))
      .multiply(new Matrix4().makeRotationFromQuaternion(tilt));
  }

  /** Metres along the surface, height, and where to look in radians. */
  view(camera: Camera, u: number, v: number, h: number, yaw = 0, pitch = 0): void {
    const m = this.frameAt(u, v, h);
    this.body.position.setFromMatrixPosition(m).negate();
    camera.position.set(0, 0, 0);
    camera.quaternion
      .setFromRotationMatrix(m)
      .multiply(new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')));
    this.up.value.setFromMatrixColumn(m, 1);
    this.space.value = this.shape.kind === 'sphere' ? 1 - Math.exp(-Math.max(0, h) * 0.00006) : 0;
    this.sun.set(0.45, 0.42, -0.85).normalize().transformDirection(m);
    this.light.position.copy(this.sun).multiplyScalar(100);
    this.sunWorld.value.copy(this.sun);
  }

  /** Match the sky to what the water reflects. */
  paintSky({ horizon, zenith }: Pick<WaterLook, 'horizon' | 'zenith'>): void {
    this.horizon.value.set(horizon);
    this.zenith.value.set(zenith);
  }

  dispose(): void {
    this.clear();
    for (const object of [this.body, this.light, this.light.target, this.ambient, this.sky]) object.removeFromParent();
    this.light.dispose();
    this.ambient.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as NodeMaterial).dispose();
  }

  private clear(): void {
    this.things.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      (object.material as MeshStandardMaterial).dispose();
    });
    this.things.clear();
  }
}
