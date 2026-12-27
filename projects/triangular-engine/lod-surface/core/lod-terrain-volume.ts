import { Mesh, Vector3, type BufferGeometry, type Material } from 'three';
import { uniform } from 'three/tsl';
import type { ITerrainVolumeMesh } from 'triangular-engine/terrain/core';
import type { Vec3 } from './lod-domain';
import type { LodSurfaceMesh } from './lod-surface-mesh';

/** One prepared local replacement for a LodTerrainBody. The caller owns geometry and material. */
export interface LodTerrainVolume {
  /** Body axes. The anchor is relative to the body centre, even after a rebase. */
  readonly bounds: Pick<ITerrainVolumeMesh, 'anchorM' | 'minM' | 'maxM'>;
  /** Local geometry, e.g. createTerrainVolumeGeometry of the same volume. */
  readonly geometry: BufferGeometry;
  /** Local shading, independent of the instanced terrain shader. */
  readonly material: Material;
  /** Show the replacement within this distance of its anchor, metres. */
  readonly rangeM: number;
  /** Retain this much original surface inside the box edges to cover rounding. Default 5 mm. */
  readonly overlapM?: number;
}

const DEFAULT_OVERLAP = 0.005;

export function validateVolume(volume: LodTerrainVolume): void {
  const { anchorM, minM, maxM } = volume.bounds;
  const overlap = volume.overlapM ?? DEFAULT_OVERLAP;
  if (!(Number.isFinite(volume.rangeM) && volume.rangeM > 0 && Number.isFinite(overlap) && overlap >= 0) ||
      [anchorM, minM, maxM].some(v => v.length !== 3 || !v.every(Number.isFinite)) ||
      minM.some((v, i) => maxM[i] - v <= 2 * overlap)) {
    throw new RangeError('Invalid terrain volume bounds, overlap or range');
  }
}

/** One shader binding across edits. An inverted box keeps every fragment when the site is absent. */
export class LodVolumeLayer {
  private readonly low = uniform(new Vector3(1, 1, 1));
  private readonly high = uniform(new Vector3(-1, -1, -1));
  private current: LodTerrainVolume | undefined;
  private mesh: Mesh | undefined;
  private restore: (() => void) | undefined;

  bind(surface: LodSurfaceMesh): void {
    const { material, probeMaterial, nodes } = surface;
    // Use the displaced fragment. A vertex test would eat whole triangles at coarse LOD.
    const p = nodes.position;
    const outside = p.lessThan(this.low).any().or(p.greaterThan(this.high).any());
    const previous = material.maskNode;
    const probe = probeMaterial.maskNode;
    material.maskNode = previous ? outside.and(previous) : outside;
    probeMaterial.maskNode = probe ? outside.and(probe) : outside;
    material.needsUpdate = probeMaterial.needsUpdate = true;
    this.restore = () => {
      material.maskNode = previous;
      probeMaterial.maskNode = probe;
    };
  }

  unbind(): void {
    this.restore?.();
    this.restore = undefined;
  }

  replace(next: LodTerrainVolume | undefined): Mesh | undefined {
    this.mesh?.removeFromParent();
    this.current = next;
    this.mesh = next && new Mesh(next.geometry, next.material);
    this.hide();
    return this.mesh;
  }

  private hide(): void {
    if (this.mesh) this.mesh.visible = false;
    this.low.value.setScalar(1);
    this.high.value.setScalar(-1);
  }

  update(camera: Vec3, morphing: boolean): void {
    if (!this.current || !this.mesh) return;
    const { bounds: { anchorM, minM, maxM }, rangeM, overlapM = DEFAULT_OVERLAP } = this.current;
    const p = this.mesh.position.set(anchorM[0] - camera[0], anchorM[1] - camera[1], anchorM[2] - camera[2]);
    if (morphing || p.lengthSq() > rangeM * rangeM) return this.hide();
    this.low.value.fromArray(minM).add(p).addScalar(overlapM);
    this.high.value.fromArray(maxM).add(p).addScalar(-overlapM);
    this.mesh.visible = true;
  }
}
