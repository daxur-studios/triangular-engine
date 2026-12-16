import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Vector3,
} from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, uniform, varying } from 'three/tsl';
import { Coast, projectedPosition } from './coast';
import { wrap } from './dock';
import { Address, halfWrap, radius } from './habitat';
import { Rover } from './rover';

/** One indexed mesh with five rigid pieces. Project continuous stations and
 * clip the two lips per fragment, including through the spinning tyres. */
export class RoverView {
  readonly root = new Group();
  private readonly geometry = new BufferGeometry();
  private readonly offsets = [uniform(0), uniform(0)];
  private readonly meshes: Mesh<BufferGeometry, MeshBasicNodeMaterial>[];
  private readonly original: number[] = [];
  private readonly parts: number[] = [];
  private readonly position: Float32BufferAttribute;

  constructor(bend: Coast['bend'], weather: Coast['weather']) {
    const colors: number[] = [],
      indices: number[] = [];
    const color = new Color();
    const add = (
      part: number,
      shape: BufferGeometry,
      paint: string,
      x: number,
      y: number,
      z: number,
    ) => {
      const base = this.parts.length;
      const { position, normal } = shape.attributes;
      for (let i = 0; i < position.count; i++) {
        this.original.push(
          position.getX(i) + x,
          position.getY(i) + y,
          position.getZ(i) + z,
        );
        this.parts.push(part);
        const light = part
          ? 0.65 + 0.35 * Math.abs(normal.getZ(i))
          : 0.72 + 0.23 * normal.getY(i) + 0.12 * normal.getZ(i);
        color.set(paint).multiplyScalar(light);
        colors.push(color.r, color.g, color.b);
      }
      for (const index of shape.index!.array) indices.push(base + index);
      shape.dispose();
    };
    const box = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      paint: string,
    ) => add(0, new BoxGeometry(w, h, d), paint, x, y, z);
    box(0, 0, 0, 19, 2.4, 7.5, '#132334');
    box(0, 1.7, 0, 18, 1.6, 8, '#ea4226');
    box(1.8, 3.8, 0, 8, 2.6, 7.5, '#56ccea');
    box(1.8, 5.35, 0, 8.6, 0.5, 8, '#ff5c28');
    box(1.8, 5.65, 0, 7, 0.12, 1.2, '#ffecb5');
    box(-5.2, 3.4, 0, 5.5, 1.8, 7, '#223344');
    for (let j = 0; j < 4; j++)
      box(-7 + j * 1.25, 4.4, 0, 0.6, 0.2, 6, '#849caa');
    for (const side of [-1, 1]) {
      box(9.05, 1.6, side * 2.6, 0.25, 0.8, 2, '#fffecd');
      box(-9.5, 0.6, side * 2.6, 0.25, 0.8, 1.7, '#ff2840');
      box(0.3, 3.8, side * 3.8, 0.65, 2.6, 0.3, '#12243b');
      box(0, 0, side * 4.35, 5, 1.8, 1.3, '#ffae35');
    }
    for (let i = 1; i <= 4; i++) {
      const side = i <= 2 ? 1 : -1;
      const wheel = (r: number, d: number, z: number, paint: string) =>
        add(
          i,
          new CylinderGeometry(r, r, d, 20).rotateX(Math.PI / 2),
          paint,
          0,
          0,
          z * side,
        );
      wheel(3.05, 2.65, 0, '#101921');
      wheel(1.95, 0.3, 1.4, '#8ca5ba');
      wheel(1.4, 0.35, 1.55, '#283c52');
      add(i, new BoxGeometry(2.65, 0.47, 0.25), '#ffbd41', 0, 0, 1.78 * side);
    }
    this.position = new Float32BufferAttribute(this.original.length, 3);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.geometry.setIndex(indices);
    this.meshes = this.offsets.map((offset) => {
      const material = new MeshBasicNodeMaterial({ vertexColors: true });
      material.outputNode = weather.objectLight(offset);
      material.positionNode = projectedPosition(bend, false, offset);
      material.maskNode = varying(attribute('position', 'vec3').z)
        .add(offset)
        .abs()
        .lessThanEqual(halfWrap);
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    });
  }

  update(rover: Rover, dock: Address, shift: number) {
    const station = wrap(dock.s + rover.ground.station - shift);
    this.offsets[0].value = station;
    this.offsets[1].value = station + (station < 0 ? 2 : -2) * halfWrap;
    const point = new Vector3();
    let split = false;
    for (let i = 0; i < this.parts.length; i++) {
      const body = rover.bodies[this.parts[i]];
      point
        .fromArray(this.original, i * 3)
        .applyQuaternion(body.rotation)
        .add(body.position);
      const r = radius - dock.h - point.y;
      const s = radius * Math.atan2(point.z, r);
      this.position.setXYZ(
        i,
        dock.x + point.x,
        radius - Math.hypot(r, point.z),
        s,
      );
      if (Math.abs(station + s) > halfWrap) split = true;
    }
    this.meshes[1].visible = split;
    this.position.needsUpdate = true;
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.meshes) mesh.material.dispose();
    this.geometry.dispose();
  }
}
