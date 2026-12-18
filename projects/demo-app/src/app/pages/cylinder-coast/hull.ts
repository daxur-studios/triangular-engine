import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  Plane,
  Points,
  PointsMaterial,
  RingGeometry,
  Vector3,
} from 'three';
import { ClippingGroup, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, normalWorld, vec3 } from 'three/tsl';
import { halfLength, radius } from './habitat';

export const sizes = [
  { name: 'Small', scale: 0.25 },
  { name: 'Medium', scale: 0.5 },
  { name: 'Large', scale: 1 },
  { name: 'Future', scale: 10 },
] as const;

// Illustrative uniform hoop load only. Includes the rotating shell, one
// atmosphere and two tonnes of carried mass per square metre of floor.
export function hoopMPa(scale: number) {
  const r = radius * scale;
  const equivalentThickness = r / 800;
  return (
    (7850 * 9.81 * r + ((101325 + 2000 * 9.81) * r) / equivalentThickness) / 1e6
  );
}

export const shells = [
  { name: 'Ceramic', bays: 10, ribs: 12, plate: '#c1cfd8', trim: '#ed752a' },
  { name: 'Industrial', bays: 16, ribs: 8, plate: '#667f96', trim: '#ffc342' },
  { name: 'Polar', bays: 6, ribs: 16, plate: '#e4ebe9', trim: '#00b9c5' },
];
type Shell = (typeof shells)[number];

/** Build one indexed shell from a small recipe. Geometry is disposable,
 * independent of the simulation and editable habitat addresses. */
function generate(shell: Shell) {
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const ink = '#182e44',
    rim = '#50657c',
    r = radius + 140;
  function add(geo: BufferGeometry, paint: string) {
    const base = xyz.length / 3,
      color = new Color(paint);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      xyz.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      rgb.push(color.r, color.g, color.b);
    }
    for (const i of geo.index!.array) indices.push(base + i);
    geo.dispose();
  }
  const drum = (
    x: number,
    length: number,
    a: number,
    b: number,
    paint: string,
  ) =>
    add(
      new CylinderGeometry(b, a, length, 96)
        .rotateZ(-Math.PI / 2)
        .translate(x, 0, 0),
      paint,
    );
  const box = (
    x: number,
    angle: number,
    d: number,
    l: number,
    h: number,
    w: number,
    paint: string,
  ) => add(new BoxGeometry(l, h, w).translate(x, d, 0).rotateX(angle), paint);
  // An open tube keeps the inside of the cutaway empty. The end bulkheads
  // and port collars close the pressure volume just beyond the coast.
  add(
    new CylinderGeometry(r, r, 2 * halfLength, 96, 1, true).rotateZ(
      Math.PI / 2,
    ),
    shell.plate,
  );
  const pitch = (2 * halfLength) / shell.bays;
  for (let i = 0; i <= shell.bays; i++) {
    const x = i * pitch - halfLength;
    // Open bands must not insert disks through the landscape.
    for (const [width, reach, color] of [
      [260, 66, ink],
      [155, 116, rim],
      [55, 122, i % 3 ? shell.plate : shell.trim],
    ] as const) {
      for (const sign of [-1, 1])
        add(
          new RingGeometry(r - 2, r + reach, 96)
            .rotateY((sign * Math.PI) / 2)
            .translate(x + (sign * width) / 2, 0, 0),
          ink,
        );
      add(
        new CylinderGeometry(r + reach, r + reach, width, 96, 1, true)
          .rotateZ(Math.PI / 2)
          .translate(x, 0, 0),
        color,
      );
    }
    if (!i) continue;
    for (let j = 0; j < shell.ribs; j++) {
      const angle = (2 * Math.PI * j) / shell.ribs;
      const mid = x - pitch / 2;
      box(mid, angle, r + 38, pitch - 190, 110, 185, ink);
      box(mid, angle, r + 110, pitch - 330, 60, 99, j % 3 ? rim : shell.trim);
      const offset = Math.PI / shell.ribs;
      if ((i + j) % 3 !== 0) {
        box(mid, angle + offset, r + 20, pitch * 0.72, 105, 535, rim);
        box(mid, angle + offset, r + 85, pitch * 0.65, 55, 475, ink);
        for (let n = -2; n <= 2; n++)
          box(
            mid + n * pitch * 0.116,
            angle + offset,
            r + 123,
            pitch * 0.093,
            30,
            382,
            '#365575',
          );
      } else
        box(mid, angle + offset, r + 10, pitch * 0.64, 105, 260, shell.trim);
    }
  }
  for (const sign of [-1, 1]) {
    const end = (offset: number, l: number, a: number, b: number, c: string) =>
      drum(
        sign * (halfLength + offset),
        l,
        sign > 0 ? a : b,
        sign > 0 ? b : a,
        c,
      );
    end(110, 220, r + 155, r + 155, ink);
    end(235, 90, r + 145, r + 145, shell.trim);
    end(660, 780, r + 60, 1640, shell.plate);
    end(1110, 160, 1720, 1720, rim);
    end(1420, 480, 1410, 1090, ink);
    end(1680, 130, 1150, 1150, shell.trim);
    end(1840, 200, 880, 880, rim);
    end(1950, 30, 695, 695, ink);
    end(1970, 25, 325, 325, '#88dff7');
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  g.setAttribute('paint', new Float32BufferAttribute(rgb, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function stars() {
  const points: number[] = [],
    colors: number[] = [];
  let seed = 41;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 6500; i++) {
    const angle = rand() * 2 * Math.PI,
      t = 2 * rand() - 1,
      d = Math.sqrt(1 - t * t);
    points.push(
      90000 * d * Math.cos(angle),
      90000 * t,
      90000 * d * Math.sin(angle),
    );
    const light = 0.08 + 0.9 * rand() ** 4;
    colors.push(light * 0.77, light * 0.89, light);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return new Points(
    geometry,
    new PointsMaterial({ size: 1, vertexColors: true, sizeAttenuation: false }),
  );
}

export class Hull {
  readonly stars = stars();
  readonly section = new ClippingGroup();
  readonly mesh = new Mesh(
    generate(shells[0]),
    new MeshBasicNodeMaterial({ side: DoubleSide }),
  );
  private design = 0;
  constructor() {
    const sun = normalWorld.dot(vec3(0.55, 0.8, 0.25)).max(0);
    this.mesh.material.colorNode = attribute('paint', 'vec3').mul(
      sun.mul(1.25).add(0.23),
    );
    this.mesh.position.y = radius;
    this.section.clippingPlanes = [new Plane(new Vector3(0, -1, 0), radius)];
    this.section.enabled = false;
    this.section.add(this.mesh);
  }
  update(mode: string, design: number, shift: number, spin: number) {
    this.section.enabled = mode === 'Section';
    this.stars.visible = this.mesh.visible =
      mode === 'Exterior' || this.section.enabled;
    if (design !== this.design) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = generate(shells[design]);
      this.design = design;
    }
    this.mesh.rotation.x = this.section.enabled ? shift / radius : -spin;
  }
  dispose() {
    this.stars.removeFromParent();
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    this.section.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
