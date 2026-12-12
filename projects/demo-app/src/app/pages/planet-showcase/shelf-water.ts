import { DataTexture, LinearFilter, RGFormat, Vector3 } from 'three';
import { atan, mx_noise_float, color, dot, float, length, max, mix, normalize, pow, smoothstep, texture, uniform, time, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import type { BakedHeights, LodSurfaceNodes, Vec3 } from 'triangular-engine/lod-surface/core';

/** Depth and river influence share one filtered lookup. Only the first 2.4 km below sea level affects colour. */
export class ShelfWater extends MeshBasicNodeMaterial {
  private readonly shelf = new DataTexture(new Uint8Array([255, 0]), 1, 1, RGFormat);

  private readonly scale = uniform(1);

  constructor(private readonly sun: Vec3) {
    super();
    this.shelf.minFilter = this.shelf.magFilter = LinearFilter;
    this.shelf.needsUpdate = true;
  }

  setFloor({ side, texels }: BakedHeights, channels: Uint8Array): void {
    const depth = new Uint8Array(2 * side * side);
    for (let i = 0; i < channels.length; i++) {
      depth[i * 2 + 1] = channels[i];
      depth[i * 2] = Math.max(0, Math.min(255, -texels[4 * channels.length + i] * 255 / 2400));
    }
    this.scale.value = (side - 1) / side;
    // Release the placeholder GPU allocation before uploading the full face.
    if (this.shelf.image.width !== side) this.shelf.dispose();
    this.shelf.image = { data: depth, width: side, height: side };
    this.shelf.needsUpdate = true;
  }

  readonly sample = (up: Node<'vec3'>) => {
    // Texel centres include both endpoints of the equal-angle face.
    const uv = atan(up.xy.div(max(up.z, 0.001))).mul(2 / Math.PI).add(0.5);

    return texture(this.shelf, uv.sub(0.5).mul(this.scale).add(0.5));
  };

  bindLodSurfaceNodes(nodes: LodSurfaceNodes): void {
    const up = normalize(vec3(nodes.up));
    const view = normalize(vec3(nodes.position).negate());
    const sun = vec3(new Vector3(...this.sun));
    const floor = this.sample(up);
    const depth = mix(1, floor.r, smoothstep(0.76, 0.9, up.z));
    const river = floor.g.mul(smoothstep(0.9, 0.95, up.z));
    const sea = mix(color('#40ccbd'), color('#007ea9'), smoothstep(0, 0.34, depth));
    const ocean = mix(sea, color('#073564'), smoothstep(0.34, 1, depth));
    const channel = mix(color('#468876'), color('#084451'), smoothstep(0, 0.2, depth));
    const base = mix(ocean, channel, river);
    const fade = float(1).sub(smoothstep(12000, 145000, length(nodes.position)));
    const swell = up.mul(5200).add(time.mul(0.7));
    const waves = vec3(mx_noise_float(swell), mx_noise_float(swell.yzx.add(39)), 0);
    const normal = normalize(up.add(waves.mul(fade).mul(0.064)));
    const fresnel = pow(float(1).sub(dot(normal, view).clamp(0, 1)), 4);
    const glint = pow(max(dot(normal, normalize(view.add(sun))), 0), 180);
    const light = smoothstep(-0.1, 0.65, dot(up, sun)).mul(0.96).add(0.04);
    this.colorNode = mix(base, color('#b6deef'), fresnel.mul(0.52)).add(glint.mul(0.65)).mul(light);
  }

  override dispose(): void {
    this.shelf.dispose();
    super.dispose();
  }
}
