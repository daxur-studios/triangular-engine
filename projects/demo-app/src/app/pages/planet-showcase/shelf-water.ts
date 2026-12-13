import type { CloudShade } from './cloud-shade';
import type { CellBorders } from './borders';
import { DataTexture, LinearFilter, RGFormat, Vector3 } from 'three';
import { select, vec2, atan, mx_noise_float, color, dot, float, length, max, mix, normalize, pow, smoothstep, texture, uniform, time, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import type { BakedHeights, LodSurfaceNodes, Vec3 } from 'triangular-engine/lod-surface/core';

/** Depth and river influence share one filtered lookup. Only the first 2.4 km below sea level affects colour. */
export class ShelfWater extends MeshBasicNodeMaterial {
  private readonly shelf = new DataTexture(new Uint8Array([255, 0]), 1, 1, RGFormat);

  private readonly scale = uniform(1);

  constructor(private readonly sun: Vec3, readonly borders: CellBorders, readonly shade: CloudShade, private readonly includeBay: boolean) {
    super();
    this.shelf.minFilter = this.shelf.magFilter = LinearFilter;
    this.shelf.needsUpdate = true;
  }

  setFloor(baked: BakedHeights, rivers: Uint8Array): void {
    const { side, texels } = baked;
    // Columns X/Y/Z, rows positive/negative, matching the engine face frames.
    const width = 3 * side, height = 2 * side;
    const depth = new Uint8Array(2 * width * height);
    for (let face = 0; face < 6; face++) {
      const origin = (face >> 1) * side + (face & 1) * side * width;
      for (let y = 0; y < side; y++) {
        let dest = 2 * (origin + y * width);
        for (let x = 0; x < side; x++, dest += 2) {
          const i = y * side + x;
          const metres = -texels[face * side * side + i];
          depth[dest] = Math.max(0, Math.min(255, metres * 255 / 2400));
          depth[dest + 1] = rivers[face * side * side + i];
        }
      }
    }
    this.scale.value = (side - 1) / side;
    if (this.shelf.image.width !== width) this.shelf.dispose();
    this.shelf.image = { data: depth, width, height };
    this.shelf.needsUpdate = true;
  }

  private tile(plane: Node<'vec2'>, origin: Node<'vec2'>) {
    const uv = atan(plane).mul(2 / Math.PI).mul(this.scale).add(0.5);
    return texture(this.shelf, origin.add(uv).div(vec2(3, 2)));
  }

  sample(up: Node<'vec3'>) {
    const a = up.abs();
    const major = max(a.x, max(a.y, a.z));
    const x = a.x.equal(major), y = a.y.equal(major);
    const axis = select(x, up.x, select(y, up.y, up.z));
    const back = axis.lessThan(0);
    const sign = select(back, float(-1), float(1));
    const plane = select(x, vec2(up.z.negate().mul(sign), up.y),
      select(y, vec2(up.x, up.z.negate().mul(sign)), vec2(up.x.mul(sign), up.y)));
    const column = select(x, float(0), select(y, float(1), float(2)));
    return this.tile(plane.div(major), vec2(column, select(back, float(1), float(0))));
  }
  bindLodSurfaceNodes(nodes: LodSurfaceNodes): void {
    const up = normalize(vec3(nodes.up));
    const view = normalize(vec3(nodes.position).negate());
    const sun = vec3(new Vector3(...this.sun));
    const floor = this.sample(up);
    const shelf = floor.r.mul(7).min(1);
    const depth = this.includeBay ? mix(shelf, floor.r, smoothstep(0.92, 0.975, up.z)) : shelf;
    const river = floor.g;
    const sea = mix(color('#40ccbd'), color('#007ea9'), smoothstep(0, 0.34, depth));
    const ocean = mix(sea, color('#073564'), smoothstep(0.34, 1, depth));
    const channel = mix(color('#468876'), color('#084451'), smoothstep(0, 0.2, depth));
    const base = mix(ocean, channel, river);
    const fade = float(1).sub(smoothstep(12000, 145000, length(nodes.position)));
    const swell = up.mul(5200).add(time.mul(0.7));
    const waves = vec3(mx_noise_float(swell), mx_noise_float(swell.yzx.add(39)), 0);
    // Sample geography on the globe but shade reflections against the displayed surface.
    const facing = normalize(vec3(nodes.bentUp ?? nodes.up));
    const normal = normalize(facing.add(waves.mul(fade).mul(0.064)));
    const fresnel = pow(float(1).sub(dot(normal, view).clamp(0, 1)), 4);
    const glint = pow(max(dot(normal, normalize(view.add(sun))), 0), 180);
    const light = smoothstep(-0.1, 0.65, dot(facing, sun)).mul(0.96).add(0.04);
    this.colorNode = this.borders.paint(up, mix(base, color('#b6deef'), fresnel.mul(0.52)).add(glint.mul(0.65)).mul(light).mul(this.shade.at(up)));
  }

  override dispose(): void {
    this.shelf.dispose();
    super.dispose();
  }
}
