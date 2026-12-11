import { DataTexture, LinearFilter, RedFormat, Vector3 } from 'three';
import { atan, mx_noise_float, color, dot, float, length, max, mix, normalize, pow, smoothstep, texture, time, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { BakedHeights, LodSurfaceNodes, Vec3 } from 'triangular-engine/lod-surface/core';

/** One byte per height sample. Only the first 2.4 km below sea level affects colour. */
export class ShelfWater extends MeshBasicNodeMaterial {
  private readonly shelf = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat);

  constructor(private readonly sun: Vec3) {
    super();
    this.shelf.minFilter = this.shelf.magFilter = LinearFilter;
    this.shelf.needsUpdate = true;
  }

  setFloor({ side, texels }: BakedHeights): void {
    const depth = new Uint8Array(side * side);
    for (let i = 0; i < depth.length; i++) {
      depth[i] = Math.max(0, Math.min(255, -texels[4 * depth.length + i] * 255 / 2400));
    }
    this.shelf.image = { data: depth, width: side, height: side };
    this.shelf.needsUpdate = true;
  }

  bindLodSurfaceNodes(nodes: LodSurfaceNodes): void {
    const up = normalize(vec3(nodes.up));
    const view = normalize(vec3(nodes.position).negate());
    const sun = vec3(new Vector3(...this.sun));
    // Invert the equal-angle +Z face. Fade to deep water outside the study area.
    const uv = atan(up.xy.div(max(up.z, 0.001))).mul(2 / Math.PI).add(0.5);
    const depth = mix(1, texture(this.shelf, uv).r, smoothstep(0.76, 0.9, up.z));
    const sea = mix(color('#40ccbd'), color('#007ea9'), smoothstep(0, 0.34, depth));
    const base = mix(sea, color('#073564'), smoothstep(0.34, 1, depth));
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
