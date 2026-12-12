import { DataTexture, FloatType, RepeatWrapping } from 'three';
import { Fn, If, color, dFdx, dFdy, dot, float, ivec2, min, mix, select, vec3, smoothstep, texture, textureLoad, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { cellAtlasUv } from 'triangular-engine/planet-material';
import { resolveCellPlanetWorld, type CellPlanetSource } from 'triangular-engine/lod-surface/core';

/** The atlas chooses a nearby cell. Its neighbour bisectors keep debug lines sharp even at street scale. */
export class CellBorders {
  readonly enabled = uniform(0);
  private readonly planes: DataTexture;
  private readonly slots: number;

  constructor(source: CellPlanetSource, private readonly ids: DataTexture) {
    const { cells } = resolveCellPlanetWorld(source).graph;
    this.slots = Math.max(...cells.map(cell => cell.neighbors.length));
    const data = new Float32Array(cells.length * this.slots * 4);
    for (const cell of cells) {
      const p = cell.center;
      for (let k = 0; k < this.slots; k++) {
        const q = cells[cell.neighbors[k] ?? cell.neighbors[0]].center;
        const x = p.x - q.x, y = p.y - q.y, z = p.z - q.z;
        const scale = 1 / Math.hypot(x, y, z);
        data.set([x * scale, y * scale, z * scale, 0], 4 * (cell.id + k * cells.length));
      }
    }
    this.planes = new DataTexture(data, cells.length, this.slots, undefined, FloatType);
    ids.wrapS = RepeatWrapping;
    ids.needsUpdate = this.planes.needsUpdate = true;
  }

  paint(up: Node<'vec3'>, base: Node<'vec3'>) {
    return Fn(() => {
      const result = base.toVar();
      If(this.enabled.greaterThan(0), () => {
        const bytes = texture(this.ids, cellAtlasUv(up)).level(float(0)).rg.mul(255).round();
        const id = bytes.x.add(bytes.y.mul(256));
        let distance: Node<'float'> = float(1);
        let normal: Node<'vec3'> = vec3(0);
        for (let k = 0; k < this.slots; k++) {
          const plane = textureLoad(this.planes, ivec2(id.toInt(), k)).xyz;
          const gap = dot(up, plane);
          normal = select(gap.lessThan(distance), plane, normal);
          distance = min(distance, gap);
        }
        // Differentiate only the continuous direction. The signed gap flips at atlas texel edges.
        const width = dot(dFdx(up), normal).abs().add(dot(dFdy(up), normal).abs()).max(0.000001);
        const edge = float(1).sub(smoothstep(width.mul(0.26), width.mul(1.24), distance.abs()));
        result.assign(mix(base, color('#fff5a2'), edge.mul(0.89)));
      });
      return result;
    })();
  }

  dispose(): void {
    this.ids.dispose();
    this.planes.dispose();
  }
}
