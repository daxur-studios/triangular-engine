import { uniform } from 'three/tsl';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { BakedHeights } from 'triangular-engine/lod-surface/core';
import { RADIUS } from './inlet';

/** Read the same filtered +Z face as the terrain, including the river cuts. */
export function height({ side, texels }: BakedHeights, up: Vector3): number {
  const uv = (a: number) => (0.5 + 2 * Math.atan2(a, up.z) / Math.PI) * (side - 1);
  const u = uv(up.x), v = uv(up.y);
  const i = (4 * side + Math.floor(v)) * side + Math.floor(u);
  const row = (j: number) => texels[j] + (texels[j + 1] - texels[j]) * (u % 1);
  return row(i) + (row(i + side) - row(i)) * (v % 1);
}

const vertical = new Vector3(0, 1, 0);
const tileSize = 12000;

const pixels = 2048;
export const forestExtent = 256000;
export const canopyDistance = 260000;

/** Soft footprints shared by contact shade and the orbital canopy. */
export class ForestFloor {
  readonly enabled = uniform(1);
  readonly data = new Uint8Array(pixels * pixels);
  readonly map = new DataTexture(this.data, pixels, pixels, RedFormat);

  constructor() {
    this.map.generateMipmaps = true;
    this.map.minFilter = LinearMipmapLinearFilter;
    this.map.magFilter = LinearFilter;
    this.map.needsUpdate = true;
  }

  stamp(x: number, y: number, size: number): void {
    const scale = pixels / forestExtent;
    const u = x * scale + (pixels - 1) / 2;
    const v = y * scale + (pixels - 1) / 2;
    const radius = size * scale * 1.85;
    for (let j = Math.ceil(v - radius); j <= v + radius; j++) {
      for (let i = Math.ceil(u - radius); i <= u + radius; i++) {
        const d = ((i-u)**2 + (j-v)**2) / radius**2;
        if (d >= 1) continue;
        const k = j * pixels + i;
        this.data[k] += (255 - this.data[k]) * (1 - d) ** 2;
      }
    }
  }
}

/** Oversized map trees. Each grove keeps the same crown positions at both distances. */
export class BayForest extends Group {
  private readonly crown = new IcosahedronGeometry(1);
  private readonly full = new IcosahedronGeometry(1, 1);
  private readonly wood = new CylinderGeometry(0.55, 1, 1, 5);
  private readonly leaf = new MeshStandardMaterial({ roughness: 1 });
  private readonly bark = new MeshStandardMaterial({ color: 0x483325 });
  private readonly groves: { centre: Vector3; distant: InstancedMesh; close: InstancedMesh; trunks: InstancedMesh }[] = [];

  constructor(baked: BakedHeights, floor: ForestFloor, cleared: (x: number, y: number) => boolean) {
    super();
    floor.data.fill(0);
    floor.map.needsUpdate = true;
    // Vary the silhouette without adding another draw per grove.
    const vertices = this.full.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
      const r = 1 + 0.16 * Math.sin(x * 8 + z * 6 + y * 4) - y * 0.18;
      vertices.setXYZ(i, x * r, y * r, z * r);
    }
    this.full.computeVertexNormals();
    let seed = 319;
    const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
    const pose = new Object3D();
    const tint = new Color();
    for (let a = -9; a < 9; a++) for (let b = -4; b < 9; b++) {
      const trees = [];
      for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
        const x = (a + (i + random()) / 32) * tileSize;
        const y = (b + (j + random()) / 32) * tileSize;
        const up = new Vector3(x, y, Math.sqrt(RADIUS ** 2 - x*x - y*y)).normalize();
        const h = height(baked, up);
        if (h < 135 || h > 3300 || Math.hypot(x, y) > 126000) continue;
        const warp = Math.sin(x / 3500 + Math.cos(y / 2500)) + Math.cos(y / 2100 + x / 4900);
        const broad = Math.sin(x / 7400 + y / 5100 + warp) + Math.cos(y / 3800 - x / 9700 + warp * 0.55);
        const patch = Math.sin(x / 1430) * Math.cos(y / 950) + Math.sin((x + y) / 550) * 0.3;
        const density = broad + patch + (h < 650 ? 0.45 : 0);
        if (density < random() * 1.2 + 0.26) continue;
        if (cleared(x, y)) continue;
        trees.push({ up, h, size: 123 + random() * 126, gold: Math.sin(x / 13000 - y / 8100) + patch * 0.27 });
      }
      if (!trees.length) continue;
      const distant = new InstancedMesh(this.crown, this.leaf, trees.length);
      const close = new InstancedMesh(this.full, this.leaf, trees.length);
      const trunks = new InstancedMesh(this.wood, this.bark, trees.length);
      trees.forEach(({ up, h, size, gold }, i) => {
        floor.stamp(up.x * RADIUS, up.y * RADIUS, size);
        floor.stamp(up.x * RADIUS + size, up.y * RADIUS + size * 0.8, size * 0.85);
        pose.quaternion.setFromUnitVectors(vertical, up);
        pose.rotateY(random() * 6.28);
        pose.position.copy(up).multiplyScalar(RADIUS + h + size * 0.55);
        pose.scale.set(size * 0.17, size * 1.7, size * 0.17);
        pose.updateMatrix();
        trunks.setMatrixAt(i, pose.matrix);
        pose.position.copy(up).multiplyScalar(RADIUS + h + size * 1.31);
        pose.scale.set(size, size * (0.86 + random() * 0.76), size * 0.91);
        pose.updateMatrix();
        tint.setHex(gold > 0.78 ? 0x91ae43 : gold > 0.1 ? 0x42792e : 0x126044).multiplyScalar(0.64 + random() * 0.65);
        for (const mesh of [distant, close]) {
          mesh.setMatrixAt(i, pose.matrix);
          mesh.setColorAt(i, tint);
        }
      });
      distant.computeBoundingSphere();
      this.groves.push({ centre: distant.boundingSphere!.center, distant, close, trunks });
      this.add(distant, close, trunks);
    }
  }

  updateDistance(camera: Vector3): void {
    for (const grove of this.groves) {
      const distance = camera.distanceToSquared(grove.centre);
      const near = distance < 32000 ** 2;
      grove.distant.visible = !near && distance < canopyDistance ** 2;
      grove.close.visible = grove.trunks.visible = near;
    }
  }

  release(): void {
    this.removeFromParent();
    for (const mesh of this.children) if (mesh instanceof InstancedMesh) mesh.dispose();
    for (const resource of [this.crown, this.full, this.wood, this.leaf, this.bark]) resource.dispose();
  }
}
