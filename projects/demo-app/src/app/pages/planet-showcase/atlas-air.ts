import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { cameraPosition, dot, float, normalize, normalGeometry, positionWorld, uv } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { RADIUS } from './inlet';
import type { WorldSun } from './world-sun';
import {
  bendPointInto,
  directionInto,
  morphExtents,
  morphMapXY,
  type MorphMap,
  type Vec3,
} from 'triangular-engine/lod-surface/core';

const sideSteps = 128;
const capSteps = 48;
const count = 2 * (sideSteps + capSteps);

/** Visible boundary in the head-on Atlas camera. Each latitude ends at
 * the nearer of the map cut and the tangent to the bent sphere. */
export function atlasOutline(map: MorphMap, range: number, emit: (x: number, y: number, up: Vec3) => void) {
  const { k, basis } = map;
  const tangent = 1 / (1 + k * range);
  const limit = k === 0 ? Infinity : Math.acos(tangent) / k;
  const point = { position: [0, 0, 0] as Vec3, normal: [0, 0, 0] as Vec3 };
  const up: Vec3 = [0, 0, 0];
  const xy: [number, number] = [0, 0];
  const clipped = limit <= morphExtents(map).halfHeight;
  let pole = Math.PI / 2;
  if (clipped) {
    let lo = 0,
      hi = pole;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (morphMapXY(0, mid, map, xy)[1] < limit) lo = mid;
      else hi = mid;
    }
    pole = hi;
  }
  for (const sign of [1, -1]) {
    for (let i = 0; i < sideSteps + capSteps; i++) {
      const cap = i >= sideSteps;
      // Cluster vertices near the tangent at the north and south extremes.
      const lat = sign * pole * (cap ? 1 : -Math.cos((i * Math.PI) / sideSteps));
      const [width, y] = morphMapXY(Math.PI, lat, map, xy);
      const tangentX = k === 0 ? Infinity : Math.acos(Math.min(1, tangent / Math.cos(k * y))) / k;
      const edge = cap && clipped ? 0 : Math.min(width, tangentX);
      const x = sign * edge * (cap ? 1 - (2 * (i - sideSteps)) / capSteps : 1);
      const p = bendPointInto(x, y, k, 0, point).position;
      const scale = range / (range - p[2]);
      directionInto(basis, (Math.PI * x) / width, lat, up);
      emit(p[0] * scale, p[1] * scale, up);
    }
  }
}

/** A thin, depth-tested ribbon behind the terrain. No fullscreen pass or
 * sky table. Only rebuild on camera or projection changes. */
export class AtlasAir {
  private readonly positions = new BufferAttribute(new Float32Array(count * 6), 3);
  private readonly directions = new BufferAttribute(new Float32Array(count * 6), 3);
  private readonly geometry = new BufferGeometry();
  private readonly material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  readonly mesh = new Mesh(this.geometry, this.material);
  private lastRange = 0;
  private lastMorph = -1;
  private readonly lastAxis = new Vector3();

  constructor(world: WorldSun) {
    const index: number[] = [];
    const coords = new BufferAttribute(new Float32Array(count * 4), 2);
    for (let i = 0; i < count; i++) {
      const a = 2 * i,
        b = (a + 2) % (2 * count);
      index.push(a, b, a + 1, b, b + 1, a + 1);
      coords.setXY(a, 0, 0);
      coords.setXY(a + 1, 0, 1);
    }
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('normal', this.directions);
    this.geometry.setAttribute('uv', coords);
    this.geometry.setIndex(index);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.material.forceSinglePass = true;
    const elevation = world.elevation(normalize(normalGeometry));
    const phase = dot(normalize(positionWorld.sub(cameraPosition)), world.direction).mul(
      float(1).sub(world.bend),
    );
    const height = uv()
      .y.mul(1.045)
      .sub(0.045)
      .max(0)
      .mul(RADIUS * 0.075);
    const air = world.rim(elevation, height, phase, float(0));
    this.material.colorNode = air.color;
    this.material.opacityNode = air.opacity
      .mul(float(1).sub(uv().y.pow(3)))
      .mul(float(1).sub(world.bend.mul(0.68)));
  }

  update(camera: PerspectiveCamera, map: MorphMap) {
    this.mesh.visible = true;
    const range = camera.position.length() - map.shift;
    if (
      this.lastRange === range &&
      this.lastMorph === map.morph &&
      this.lastAxis.distanceToSquared(camera.position) === 0
    )
      return;
    this.lastAxis.copy(camera.position);
    this.lastRange = range;
    this.lastMorph = map.morph;
    const depth = range + 4 * map.radius;
    this.mesh.quaternion.copy(camera.quaternion);
    this.mesh.position.copy(camera.position);
    let i = 0;
    atlasOutline(map, range, (x, y, up) => {
      const radius = Math.hypot(x, y);
      const width = map.radius * (0.075 + 0.055 * map.morph);
      for (let side = 0; side < 2; side++) {
        const distance = side === 0 ? -0.045 : 1;
        const scale = (depth / range) * (1 + (distance * width) / radius);
        this.positions.setXYZ(i, x * scale, y * scale, -depth);
        this.directions.setXYZ(i++, up[0], up[1], up[2]);
      }
    });
    this.positions.needsUpdate = this.directions.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.material.dispose();
    this.geometry.dispose();
  }
}
