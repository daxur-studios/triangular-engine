import { DataTexture, FloatType, RepeatWrapping, Vector3 } from 'three';
import { Fn, If, color, dFdx, dFdy, dot, float, ivec2, min, mix, select, vec3, smoothstep, texture, textureLoad, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { cellAtlasUv } from 'triangular-engine/planet-material';
import { regularCount, regularGrid } from './world-atlas';
import type { ICellPlanetWorld, IPlanetGraphCore } from 'triangular-engine/worldgen';
import { buildCellPlanetLookup, resolveCellPlanetWorld, type CellPlanetSource } from 'triangular-engine/lod-surface/core';

/** The atlas chooses a nearby cell. Its neighbour bisectors keep debug lines sharp even at street scale. */
export class CellBorders {
  readonly enabled = uniform(0);
  private readonly planes: DataTexture;
  private readonly slots: number;

  readonly marker = uniform(new Vector3());
  private readonly world: ICellPlanetWorld;
  private readonly natural: Uint8Array;
  private regular?: { graph: IPlanetGraphCore; ids: Uint8Array };

  constructor(source: CellPlanetSource, private readonly ids: DataTexture, private readonly strategic = false) {
    this.world = resolveCellPlanetWorld(source);
    const { cells } = this.world.graph;
    if (!(ids.image.data instanceof Uint8Array)) throw new TypeError('Expected RGBA cell IDs');
    this.natural = ids.image.data;
    const width = Math.max(cells.length, regularCount);
    this.slots = Math.max(6,...cells.map(cell => cell.neighbors.length));
    this.planes = new DataTexture(new Float32Array(width*this.slots*4), width, this.slots, undefined, FloatType);
    ids.wrapS = RepeatWrapping;
    this.useGrid(false);
  }

  // Switch both lookups together without changing biomes, terrain or settlements.
  useGrid(hex: boolean) {
    if (hex && !this.regular) {
      const graph = regularGrid(this.world.graph.seed);
      const {cellIdData} = buildCellPlanetLookup({...this.world, graph}, {
        atlasWidth: this.ids.image.width, colours: new Float32Array(graph.cells.length*4),
      });
      this.regular = { graph, ids: cellIdData };
    }
    const {cells} = hex ? this.regular!.graph : this.world.graph;
    this.ids.image.data = hex ? this.regular!.ids : this.natural;
    const data = this.planes.image.data as Float32Array;
    for (const cell of cells) {
      const p = cell.center;
      for (let k = 0; k < this.slots; k++) {
        const q = cells[cell.neighbors[k] ?? cell.neighbors[0]].center;
        const x = p.x - q.x, y = p.y - q.y, z = p.z - q.z;
        const scale = 1 / Math.hypot(x, y, z);
        data.set([x * scale, y * scale, z * scale, 0], 4 * (cell.id + k * this.planes.image.width));
      }
    }
    this.ids.needsUpdate = this.planes.needsUpdate = true;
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
        const ink = this.strategic ? color('#ffedbe') : color('#fff5a2');
        result.assign(mix(base, ink, edge.mul(this.strategic ? 0.36 : 0.89)));
      });
      if (this.strategic) {
        // The zero vector leaves no mark. A unit vector follows a crossing through the bend.
        const radius = up.sub(this.marker).length();
        const gap = radius.sub(0.035).abs();
        const pixel = dFdx(radius).abs().add(dFdy(radius).abs()).max(0.00001);
        result.assign(mix(result, color('#321607'), float(1).sub(smoothstep(pixel.mul(1.4),pixel.mul(2.4),gap))));
        result.assign(mix(result, color('#ffbd2c'), float(1).sub(smoothstep(pixel.mul(0.65),pixel.mul(1.5),gap))));
      }
      return result;
    })();
  }

  dispose(): void {
    this.ids.dispose();
    this.planes.dispose();
  }
}
