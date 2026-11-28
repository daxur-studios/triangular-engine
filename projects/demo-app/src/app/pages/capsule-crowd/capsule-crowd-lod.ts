import type { PerspectiveCamera } from 'three';

const CROWD_HUMAN_HEIGHT = 2.05;
const IMPOSTOR_BELOW_PX = 36;
const MESH_ABOVE_PX = 44;

/** Chooses a representation from apparent height in CSS pixels, retaining it within the overlap band. */
export class CapsuleCrowdLod {
  private readonly impostor: Uint8Array;
  private camera?: PerspectiveCamera;
  private projectedHeightFactor = 0;

  constructor(capacity: number) {
    this.impostor = new Uint8Array(capacity);
  }

  reset(): void {
    this.impostor.fill(0);
  }

  prepare(camera: PerspectiveCamera | undefined, viewportHeight: number): void {
    this.camera = viewportHeight > 0 ? camera : undefined;
    if (!this.camera) return;
    this.camera.updateWorldMatrix(true, false);
    this.projectedHeightFactor = this.camera.projectionMatrix.elements[5] * viewportHeight * CROWD_HUMAN_HEIGHT / 2;
  }

  usesImpostor(index: number, x: number, z: number): boolean {
    if (!this.camera) return false;
    // Negated view-space Z at the centre of the human. Perspective scale is proportional to 1/depth.
    const view = this.camera.matrixWorldInverse.elements;
    const depth = -(view[2] * x + view[6] * CROWD_HUMAN_HEIGHT / 2 + view[10] * z + view[14]);
    const height = depth > 0 ? this.projectedHeightFactor / depth : 0;
    const threshold = this.impostor[index] ? MESH_ABOVE_PX : IMPOSTOR_BELOW_PX;
    const useImpostor = height < threshold;
    this.impostor[index] = Number(useImpostor);
    return useImpostor;
  }
}
