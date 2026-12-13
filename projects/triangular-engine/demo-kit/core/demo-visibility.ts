import { Raycaster, type Vector3, type Intersection, type Mesh, type Object3D } from 'three';

/**
 * Sample perspective sight lines in world units. Supply only opaque scenery or
 * actor proxies that can hide the subject. Never include the subject itself.
 * Mesh raycasting respects face winding, but does not evaluate shaders or alpha maps.
 */
export class DemoSightLines {
  readonly #ray = new Raycaster();
  readonly #hits: Intersection[] = [];
  readonly #meshes: Mesh[] = [];

  /** Refresh once after moving blockers or changing their visibility. */
  prepare(roots: readonly Object3D[]): void {
    this.#meshes.length = 0;
    this.#ray.layers.enableAll();
    for (const root of roots) {
      let parent = root.parent;
      while (parent?.visible) parent = parent.parent;
      if (parent) continue;
      root.updateWorldMatrix(true, true);
      root.traverseVisible(object => {
        const mesh = object as Mesh;
        if (mesh.isMesh) this.#meshes.push(mesh);
      });
    }
  }

  /** Only geometry between eye and landmark counts. Both arguments are world positions. */
  blocked(eye: Vector3, point: Vector3): boolean {
    const ray = this.#ray;
    ray.ray.origin.copy(eye);
    ray.ray.direction.subVectors(point, eye);
    ray.far = ray.ray.direction.length() - 1e-5;
    if (ray.far <= 0) return false;
    ray.ray.direction.normalize();
    for (const mesh of this.#meshes) {
      const materials = mesh.material;
      if (!Array.isArray(materials) && (!materials.visible || materials.opacity === 0)) continue;
      this.#hits.length = 0;
      ray.intersectObject(mesh, false, this.#hits);
      if (this.#hits.some(hit => {
        if (!Array.isArray(materials)) return true;
        const material = materials[hit.face?.materialIndex ?? 0];
        return material?.visible && material.opacity > 0;
      })) return true;
    }
    return false;
  }

  /** Fraction of clear landmarks, independent of viewport clipping. No samples means no evidence. */
  visibility(eye: Vector3, points: readonly Vector3[]): number {
    let clear = 0;
    for (const point of points) if (!this.blocked(eye, point)) clear++;
    return points.length ? clear / points.length : 0;
  }
}

/**
 * Score named camera candidates in preference order. Return 0 for clipped views.
 * Keep a clear current angle, require an improvement for partial views and
 * stay put on ties. Check the returned visibility before claiming a clear shot.
 */
export function chooseDemoAngle<T extends string>(
  angles: readonly [T, ...T[]], current: T | undefined, score: (angle: T) => number,
  minimumGain = 0.2,
): { angle: T; visibility: number } {
  const previous = current && angles.includes(current) ? current : angles[0];
  const baseline = score(previous);
  let angle = previous;
  let visibility = baseline;
  for (const candidate of angles) {
    if (visibility >= 1) break;
    if (candidate === previous) continue;
    const next = score(candidate);
    if (next > visibility && (next >= 1 || next - baseline >= minimumGain)) {
      angle = candidate;
      visibility = next;
    }
  }
  return { angle, visibility };
}
