import { float, Fn, If, uniform, varying } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { PlanetCloudShell } from 'triangular-engine/cloud-volumes';

/** Project the live shell along the sun ray once per terrain or ocean vertex.
 * Resolve the shell when Three builds the shader, after Angular creates the sky. */
export class CloudShade {
  readonly strength = uniform(1);

  constructor(private readonly shell: () => PlanetCloudShell | undefined) {}

  at(up: Node<'vec3'>) {
    return varying(Fn(() => {
      const light = float(1).toVar();
      const shell = this.shell();
      if (shell) {
        If(this.strength.greaterThan(0), () => {
          light.assign(shell.groundShadowAt(up, this.strength.mul(0.64)));
        });
      }
      return light;
    })());
  }
}
