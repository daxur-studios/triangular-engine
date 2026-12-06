import { BufferGeometry, Group, Mesh, Object3D } from 'three';
import {
  CapsuleCatActor,
  type CapsuleCatActorOptions,
} from './capsule-cat-actor';
import {
  buildCapsuleSpaceCatBrepRig,
  type CapsuleSpaceCatBrepAttachments,
  type CapsuleSpaceCatBrepRig,
} from './capsule-space-cat-brep-rig';

export interface CapsuleSpaceCatActorOptions extends CapsuleCatActorOptions {
  /** Optional BREP or other generated body mesh. Geometry is copied into actor ownership. */
  readonly body?: Object3D;
}

/**
 * Reuses the capsule cat's face, gait and accessory rig with a replaceable generated body.
 *
 * External games can provide their own BREP bake while retaining one shared, parametric
 * face and animation actor; callers keep ownership of the source mesh they pass in.
 */
export class CapsuleSpaceCatActor extends CapsuleCatActor {
  readonly #brepBodyRoot = new Group();
  /** Base construction calls update before subclass private fields are initialized. */
  private fusedBrepRig?: CapsuleSpaceCatBrepRig;

  constructor(options: CapsuleSpaceCatActorOptions = {}) {
    super(options);
    this.#brepBodyRoot.name = 'capsule-space-cat-generated-body';
    this.torsoGroup.add(this.#brepBodyRoot);
    if (options.body) this.setBrepBody(options.body);
  }

  /** Replaces the visible stock body with a copied generated mesh and the cat's body material. */
  setBrepBody(body: Object3D): void {
    this.clearBrepBody();
    const bodyCopy = body.clone(true);
    bodyCopy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone();
      mesh.material = this.catBody.mesh.material;
    });
    this.#brepBodyRoot.add(bodyCopy);
    this.catBody.mesh.visible = this.#brepBodyRoot.children.length === 0;
  }

  /** Installs the study's single fused body with its bone-driven legs and curled tail. */
  setFusedBrepBody(geometry: BufferGeometry, attachments?: CapsuleSpaceCatBrepAttachments): void {
    this.clearBrepBody();
    this.catBody.mesh.visible = false;
    this.limbsGroup.visible = false;
    const stockTail = this.torsoGroup.getObjectByName('capsule-cat-tail');
    if (stockTail) stockTail.visible = false;
    this.fusedBrepRig = buildCapsuleSpaceCatBrepRig(
      geometry.clone(),
      this.catBody.mesh.material,
      this.torsoGroup,
      attachments,
    );
  }

  override update(deltaSeconds: number, externalFrameState?: Parameters<CapsuleCatActor['update']>[1]): void {
    super.update(deltaSeconds, externalFrameState);
    const sample = this.latestLocomotionSample;
    if (sample && this.fusedBrepRig) {
      this.fusedBrepRig.update(sample, this.locomotion, this.dna.bodyRadius, this.dna.tailCurl);
    }
  }

  /** Removes the generated body and restores the stock capsule body. */
  clearBrepBody(): void {
    if (this.fusedBrepRig) {
      this.torsoGroup.remove(this.fusedBrepRig.root);
      this.fusedBrepRig.dispose();
      this.fusedBrepRig = undefined;
    }
    for (const child of [...this.#brepBodyRoot.children]) {
      this.#brepBodyRoot.remove(child);
      child.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
    }
    this.catBody.mesh.visible = this.#brepBodyRoot.children.length === 0;
    this.limbsGroup.visible = true;
    const stockTail = this.torsoGroup.getObjectByName('capsule-cat-tail');
    if (stockTail) stockTail.visible = true;
  }

  override dispose(): void {
    this.clearBrepBody();
    super.dispose();
  }
}
