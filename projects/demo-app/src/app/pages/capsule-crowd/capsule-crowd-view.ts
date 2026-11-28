import {
  DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import {
  buildOctahedralImpostorInstancedMesh, createOctahedralImpostorAtlas, type IOctahedralImpostorAtlas,
} from 'triangular-engine/impostor';
import { buildCrowdWalkPoses, WALK_FRAMES } from './capsule-crowd-poses';
import { CapsuleCrowdLod } from './capsule-crowd-lod';

const VIEWS_PER_SIDE = 5;
const ATLAS_SIZE = 320;

export type CrowdViewMode = 'mesh' | 'impostor' | 'auto';

/** Two renderers for one pose stream. Each draws at most one batch per occupied walk frame. */
export class CapsuleCrowdView {
  readonly root = new Group();
  private readonly poses = buildCrowdWalkPoses();
  private readonly meshMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: .87 });
  private readonly bakeTarget = new Group();
  private readonly bakeMeshes = this.poses.map(geometry => new Mesh(geometry, this.meshMaterial));
  private readonly meshBatches: InstancedMesh[];
  private readonly impostorBatches: InstancedMesh[] = [];
  private readonly atlases: IOctahedralImpostorAtlas[] = [];
  private readonly transform = new Object3D();
  private readonly meshCounts = new Uint16Array(WALK_FRAMES);
  private readonly impostorCounts = new Uint16Array(WALK_FRAMES);
  private readonly lod: CapsuleCrowdLod;
  private previousMode?: CrowdViewMode;

  constructor(private readonly capacity: number) {
    this.lod = new CapsuleCrowdLod(capacity);
    this.bakeTarget.add(...this.bakeMeshes);
    this.bakeTarget.updateMatrixWorld(true);
    this.meshBatches = this.poses.map(geometry => this.configure(new InstancedMesh(geometry, this.meshMaterial, capacity)));
  }

  get bakedFrames(): number {
    return this.atlases.length;
  }

  bakeNextFrame(renderer: WebGLRenderer): void {
    const frame = this.bakedFrames;
    if (frame >= WALK_FRAMES) return;

    // The baker includes hidden meshes in its bounds. Keep all poses in the same
    // hierarchy so centre and scale stay fixed across the whole animation.
    this.bakeMeshes.forEach((mesh, index) => mesh.visible = index === frame);
    const atlas = createOctahedralImpostorAtlas({
      renderer, target: this.bakeTarget, textureSize: ATLAS_SIZE, spritesPerSide: VIEWS_PER_SIDE,
    });
    this.atlases.push(atlas);
    const { instancedMesh } = buildOctahedralImpostorInstancedMesh({
      target: this.bakeTarget, baseType: MeshStandardMaterial,
      albedo: atlas.albedo, normalDepth: atlas.normalDepth, spritesPerSide: VIEWS_PER_SIDE,
    }, this.capacity);
    instancedMesh.material.roughness = this.meshMaterial.roughness;
    this.impostorBatches.push(this.configure(instancedMesh));
  }

  update(
    mode: CrowdViewMode, x: Float32Array, z: Float32Array, yaw: Float32Array, phase: Float32Array,
    camera?: PerspectiveCamera, viewportHeight = 0,
  ) {
    const ready = this.bakedFrames === WALK_FRAMES;
    if (mode === 'auto') {
      if (this.previousMode !== 'auto') this.lod.reset();
      this.lod.prepare(camera, viewportHeight);
    }
    this.previousMode = mode;
    this.meshCounts.fill(0);
    this.impostorCounts.fill(0);
    let impostors = 0;
    for (let i = 0; i < x.length; i++) {
      const frame = Math.floor(phase[i] * WALK_FRAMES) % WALK_FRAMES;
      const useImpostor = ready && (mode === 'impostor' || (mode === 'auto' && this.lod.usesImpostor(i, x[i], z[i])));
      const batches = useImpostor ? this.impostorBatches : this.meshBatches;
      const counts = useImpostor ? this.impostorCounts : this.meshCounts;
      this.transform.position.set(x[i], 0, z[i]);
      this.transform.rotation.y = yaw[i];
      this.transform.updateMatrix();
      batches[frame].setMatrixAt(counts[frame]++, this.transform.matrix);
      if (useImpostor) impostors++;
    }

    const meshes = this.publishBatches(this.meshBatches, this.meshCounts);
    const cards = this.publishBatches(this.impostorBatches, this.impostorCounts);
    return { draws: meshes.draws + cards.draws, triangles: meshes.triangles + cards.triangles, impostors };
  }

  private publishBatches(batches: InstancedMesh[], counts: Uint16Array) {
    let draws = 0;
    let triangles = 0;
    batches.forEach((batch, frame) => {
      batch.count = counts[frame];
      batch.visible = batch.count > 0;
      if (batch.visible) {
        batch.instanceMatrix.clearUpdateRanges();
        batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
        batch.instanceMatrix.needsUpdate = true;
        draws++;
        triangles += batch.count * (batch.geometry.index!.count / 3);
      }
    });
    return { draws, triangles };
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const batch of this.meshBatches) batch.dispose();
    for (const batch of this.impostorBatches) {
      batch.dispose();
      batch.geometry.dispose();
      (batch.material as MeshStandardMaterial).dispose();
    }
    for (const atlas of this.atlases) atlas.renderTarget.dispose();
    for (const geometry of this.poses) geometry.dispose();
    this.meshMaterial.dispose();
  }

  private configure(batch: InstancedMesh): InstancedMesh {
    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    // Each frame contains agents distributed across the whole plaza.
    batch.frustumCulled = false;
    batch.count = 0;
    batch.visible = false;
    this.root.add(batch);
    return batch;
  }
}
