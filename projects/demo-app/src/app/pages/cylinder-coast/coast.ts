import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  MeshBasicNodeMaterial,
  type Node,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  PlanetSurfaceMaterial,
  macroVariationLayer,
} from 'triangular-engine/planet-material';
import { shelfColour } from '../planet-showcase/shelf-water';
import { launches } from './waterway';
import { Weather } from './weather';
import { Woodland } from './woodland';
import {
  attribute,
  cameraPosition,
  length,
  normalize,
  output,
  vec4,
  positionWorld,
  cos,
  float,
  mix,
  smoothstep,
  positionLocal,
  sin,
  uniform,
  varying,
  vec3,
} from 'three/tsl';
import {
  Address,
  dx,
  dz,
  halfLength,
  halfWrap,
  height,
  nx,
  nz,
  project,
  radius,
  site,
} from './habitat';
import { wrap } from './dock';
import { lane, Route, shoulder } from './route';
const slopeColour = new Color('#77904d');

const cells = 48,
  stride = cells + 1;
const palette = [
  '#092d57',
  '#116390',
  '#13a5ae',
  '#6cd4bd',
  '#ffedbd',
  '#d9c27f',
  '#a5b962',
  '#549458',
  '#28695a',
  '#36584e',
  '#798072',
  '#b7b499',
  '#f5efd9',
].map((c) => new Color(c));
const levels = [-155, -68, -23, -2, 0, 8, 20, 48, 100, 175, 235, 340, 470];

function paint(h: number, x: number, s: number, out: Color) {
  let i = 1;
  while (i < levels.length - 1 && h > levels[i]) i++;
  const t = (h - levels[i - 1]) / (levels[i] - levels[i - 1]);
  out.copy(palette[i - 1]).lerp(palette[i], Math.max(0, Math.min(t, 1)));
  const grain = Math.sin(x * 0.747 + 443 * Math.cos((s / radius) * 417));
  if (h < 0) return out.multiplyScalar(1 + 0.035 * grain);
  const slope = (height(x - 15, s - 10) - height(x + 15, s + 10)) / 36;
  return out.multiplyScalar(0.98 + 0.53 * Math.tanh(2 * slope) + grain * 0.085);
}

// Each coarse quad gets the same boundary vertices as its neighbours, including
// any full resolution shoreline quad. Keep every shoreline triangle unchanged.
export function indices(samples: Float32Array, fine: boolean) {
  const result: number[] = [];
  const detailed = (p: number) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const v = samples[p + j * stride + i];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    return lo <= 12 && hi >= -12;
  };
  for (let j = 0; j < cells; j += 2)
    for (let i = 0; i < cells; i += 2) {
      const p = j * stride + i,
        bottom = p + 2 * stride;
      if (fine || detailed(p)) {
        for (const a of [p, p + 1, p + stride, p + stride + 1])
          result.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
        continue;
      }
      const edges = [
        i === 0 || detailed(p - 2),
        j === cells - 2 || detailed(bottom),
        i === cells - 2 || detailed(p + 2),
        j === 0 || detailed(p - 2 * stride),
      ];
      if (!edges.some(Boolean)) {
        result.push(p, bottom, p + 2, p + 2, bottom, bottom + 2);
        continue;
      }
      const corners = [p, bottom, bottom + 2, p + 2, p],
        center = p + stride + 1;
      for (let k = 0; k < 4; k++) {
        const a = corners[k],
          b = corners[k + 1],
          mid = (a + b) / 2;
        if (edges[k]) result.push(center, a, mid, center, mid, b);
        else result.push(center, a, b);
      }
    }
  return result;
}

// A 42 m chord can hide 69 cm of hull on the largest habitat. Subdivide
// wet edges around the launches along the curved direction only. Adjacent
// quads share the same edge list, including where the detail fans out.
function waterline(xyz: number[], rgb: number[], samples: Float32Array) {
  const left = launches.River.x-550, right = launches.Lake.x+1000;
  if (xyz[0] > right || xyz[0]+cells*dx < left ||
      xyz[2] > 900 || xyz[2]+cells*dz < -1200) return { bed: samples, extra: [] };
  const bed = Array.from(samples);
  const extra: number[] = [];
  // Split mixed triangles at bed zero. Interpolating already clamped
  // heights would raise water over the bow before it touched the bank.
  const shore = (a: number,b: number) => {
    const t = bed[a]/(bed[a]-bed[b]);
    if (t < 0.001) return a;
    if (t > 0.999) return b;
    const n = bed.length;
    bed.push(0);
    for(let c=0;c<3;c++){
      xyz.push(c===1?0:xyz[3*a+c]*(1-t)+xyz[3*b+c]*t);
      rgb.push(rgb[3*a+c]*(1-t)+rgb[3*b+c]*t);
    }
    return n;
  };
  function triangle(a:number,b:number,c:number) {
    const wet = bed[a]<0;
    if ((bed[b]<0)===wet && (bed[c]<0)===wet) {
      extra.push(a,b,c);
      return;
    }
    if ((bed[b]<0)===wet) [a,b,c]=[c,a,b];
    else if ((bed[c]<0)===wet) [a,b,c]=[b,c,a];
    const ab=shore(a,b), ac=shore(a,c);
    if (ab!==a && ac!==a) extra.push(a,ab,ac);
    if (ab!==b) extra.push(ab,b,c);
    if (ac!==c && ac!==ab) extra.push(ab,c,ac);
  }
  // Preserve the terrain's original diagonal. A mixed wet/dry edge also
  // needs subdivision or its long fan can cover part of a floating hull.
  function edge(a: number, b: number) {
    const row = [a];
    if (
      (samples[a] < 0 || samples[b] < 0) &&
      xyz[3*a] >= left && xyz[3*a] <= right &&
      xyz[3*a+2] >= -1200 && xyz[3*a+2] <= 900
    ) {
      for (let k = 1; k < 8; k++) {
        const t = k / 8;
        row.push(bed.length);
        bed.push(samples[a] * (1 - t) + samples[b] * t);
        for (let c = 0; c < 3; c++) {
          xyz.push(c===1 ? Math.max(0, bed[bed.length-1]) :
            xyz[3 * a + c] * (1 - t) + xyz[3 * b + c] * t);
          rgb.push(rgb[3 * a + c] * (1 - t) + rgb[3 * b + c] * t);
        }
      }
    }
    row.push(b);
    return row;
  }
  function connect(left: number[], right: number[]) {
    const sharedStart = left[0] === right[0];
    // A strip with only one subdivided side is a fan. Always use the
    // opposite corner as its apex, never the shared end of the two edges.
    if (left.length < right.length) {
      const apex = left[sharedStart ? 1 : 0];
      for (let i = 1; i < right.length; i++) triangle(apex, right[i], right[i-1]);
    } else if (right.length < left.length) {
      const apex = right[sharedStart ? 1 : 0];
      for (let i = 1; i < left.length; i++) triangle(left[i-1], left[i], apex);
    } else {
      for (let i = 1; i < left.length; i++) {
        if (left[i-1] !== right[i-1]) triangle(left[i-1], left[i], right[i-1]);
        if (left[i] !== right[i]) triangle(left[i], right[i], right[i-1]);
      }
    }
  }
  for (let j = 0; j < cells; j++) {
    let left = edge(j * stride, (j + 1) * stride);
    for (let i = 0; i < cells; i++) {
      const p = j * stride + i;
      const diagonal = edge(p + 1, p + stride);
      const right = edge(p + 1, p + 1 + stride);
      connect(left, diagonal);
      connect(diagonal, right);
      left = right;
    }
  }
  return { bed, extra };
}

type Surface = MeshBasicNodeMaterial | PlanetSurfaceMaterial;
function patch(i0: number, j0: number, material: Surface) {
  const xyz: number[] = [],
    rgb: number[] = [],
    samples = new Float32Array(stride * stride);
  const colour = new Color();
  let peak = 0;
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const x = (i0 + i) * dx - halfLength,
        s = (j0 + j) * dz - halfWrap,
        h = height(x, s);
      peak = Math.max(peak, h);
      samples[j * stride + i] = h;
      xyz.push(x, Math.max(0, h), s);
      paint(h, x, s, colour);
      rgb.push(colour.r, colour.g, colour.b);
    }
  const { bed, extra } = waterline(xyz, rgb, samples);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  geo.setAttribute('bed', new Float32BufferAttribute(bed, 1));
  const coarse = indices(samples, false);
  geo.setIndex(coarse.concat(indices(samples, true), extra));
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  const pivot = site(i0 + cells / 2, j0 + cells / 2);
  pivot.h = 0;
  // Chord <= arc, even partway open. Height can add at most peak metres.
  const bound = new Sphere(
    new Vector3(),
    (Math.hypot(dx, dz) * cells) / 2 + peak,
  );
  // Only tiles straddling the moving cut need a second draw. Share the index
  // range so the two pieces always agree about shoreline detail.
  const other = new Mesh(geo, material);
  other.frustumCulled = false;
  other.visible = false;
  return {
    mesh,
    other,
    pivot,
    bound,
    split: coarse.length,
    extra: extra.length,
    samples,
    rgb: Float32Array.from(rgb),
    i0,
    j0,
    peak,
    graded: false,
  };
}

function blockGeometry() {
  const box = new BoxGeometry();
  const colors = [];
  for (let i = 0; i < 24; i++) {
    const v = [0.72, 0.5, 1, 0.4, 0.95, 0.64][i >> 2];
    colors.push(v, v, v);
  }
  box.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return box;
}

function villages() {
  const lots: { base: Address; w: number; h: number; d: number; c: string }[] =
    [];
  const block = (base: Address, w: number, h: number, d: number, c: string) =>
    lots.push({ base, w, h, d, c });
  for (let i = 4; i < nx - 4; i += 2)
    for (let j = 4; j < nz - 4; j += 2) {
      const a = site(i, j);
      if (a.h < 12 || a.h > 65 || Math.sin(i * 0.17) + Math.cos(j * 0.22) < 1.3)
        continue;
      const h = 30 + 47 * (1 + Math.sin(47 * i + 31 * j));
      block({ ...a, h: a.h - 14 }, 48, h + 14, 42, '#f3e6ca');
      block(
        { ...a, h: a.h + h },
        52,
        9,
        46,
        (i + j) % 6 ? '#ae4c37' : '#354453',
      );
    }
  // Survey beacons and alignment bands on both open rims.
  for (const row of [nz / 2 + 8, 8]) {
    const base = site(nx / 2, row);
    for (let n = 0; n < 8; n++)
      block(
        { ...base, h: base.h + n * 42 },
        65,
        42,
        65,
        n % 2 ? '#ff5935' : '#fffcdd',
      );
  }
  for (const side of [-1, 1])
    for (let j = 0; j < nz; j += 4) {
      const a = site(side < 0 ? 0 : nx, j + 2);
      block(
        { ...a, h: -55 },
        130,
        a.h + 98,
        4 * dz + 1,
        j % 20 ? '#698290' : '#ffbb54',
      );
    }
  return lots;
}

// After Three applies the instance matrix, bend at the rigid centre and
// rotate the remaining tangent offset. Terrain bends at each vertex instead.
export function projectedPosition(
  k: ReturnType<typeof curvature>,
  rigid: boolean,
  shift = uniform(0),
  point: Node<'vec3'> = positionLocal,
) {
  const station = rigid ? attribute('station', 'float') : point.z;
  const tangent = point.z.sub(station);
  const s = station.add(shift);
  const a = s.mul(k).div(radius);
  const r = float(radius).div(k.max(1e-7));
  const h = point.y;
  const halfSin = sin(a.mul(0.5));
  return vec3(
    point.x,
    halfSin
      .mul(halfSin)
      .mul(r)
      .mul(2)
      .add(h.mul(cos(a)))
      .add(tangent.mul(sin(a))),
    k.equal(0).select(
      s.add(tangent),
      r
        .sub(h)
        .mul(sin(a))
        .add(tangent.mul(cos(a))),
    ),
  );
}
const curvature = () => uniform(1);

/** Paint in wall coordinates, before cutting or bending. Fade thin markings
 * when they become smaller than a pixel in the overview. */
function roadPaint(axis: ReturnType<typeof curvature>, terrain?: Node<'vec3'>) {
  const p = varying(attribute('position', 'vec3'));
  const base = varying(attribute('color', 'vec3'));
  const x = p.x.sub(axis).abs();
  const station = p.z.div(dz);
  const footprint = x.fwidth().max(station.fwidth().mul(dz)).max(0.05);
  const stripe = (offset: number, halfWidth: number) => {
    const d = x.sub(offset).abs();
    return float(1).sub(
      smoothstep(
        float(halfWidth).sub(footprint),
        float(halfWidth).add(footprint),
        d,
      ),
    );
  };
  const clear = float(1).sub(smoothstep(1, 4, footprint));
  const dash = smoothstep(0.22, 0.24, station.fract().sub(0.5).abs());
  const grit = sin(p.x.mul(0.79).add(sin(p.z.mul(1.4)))).mul(0.032);
  const pavement = base.mul(
    float(0.66).add(grit).add(stripe(5.5, 1.7).mul(0.1)),
  );
  const white = stripe(26, 0.55).add(stripe(15, 0.42).mul(dash));
  const amber = stripe(29, 1.15).add(stripe(32, 1.65).mul(dash));
  const paint = mix(
    mix(pavement, vec3(0.89, 0.91, 0.84), white.mul(clear)),
    vec3(1, 0.54, 0.075),
    amber.mul(clear),
  );
  return mix(paint, terrain ?? base, smoothstep(34, 40, x));
}

/** GPU terrain and independently transformed rigid instances use the same body coordinates. */
export class Coast {
  readonly root = new Group();
  readonly bend = uniform(1);
  private readonly rigidBend = curvature();
  cpuInstances = false;
  readonly patches: ReturnType<typeof patch>[] = [];
  private readonly shifts = [uniform(0), uniform(2 * halfWrap)];
  private readonly roadAxis = uniform(halfLength * 2);
  readonly weather = new Weather();
  readonly woods = new Woodland();
  readonly water = uniform(1);
  detailed = false;
  private readonly planet = this.shifts.map((shift) => {
    const material = new PlanetSurfaceMaterial();
    const point = attribute('position', 'vec3');
    const p = varying(point);
    const a = p.z.add(shift).mul(this.bend).div(radius);
    const up = vec3(0, cos(a), sin(a).negate());
    const body = (q: Node<'vec3'>) =>
      vec3(
        q.x,
        float(radius)
          .sub(q.y)
          .mul(cos(q.z.div(radius))),
        float(radius)
          .sub(q.y)
          .mul(sin(q.z.div(radius))),
      );
    const mask = p.z.add(shift).abs().lessThanEqual(halfWrap);
    const view = cameraPosition.sub(positionWorld);
    const range = length(view);
    material.positionNode = projectedPosition(this.bend, false, shift);
    material.setStageOverride({
      id: 'inner-wall',
      context: {
        bodyFixedLocal: body(point),
        cameraDistance: range,
        morphedPosition: positionWorld,
      },
      shadingNormal: up,
      maskNode: mask,
      maskShadowNode: mask,
    });
    material.addSurfaceLayer({
      id: 'macro',
      order: 300,
      layer: macroVariationLayer({
        landMaskAttribute: null,
        strength: 1,
        scaleM: 24,
      }).layer,
    });
    material.addSurfaceLayer({
      id: 'shelf-and-groves',
      order: 1000,
      layer: (_, below) => {
        const land = this.woods.paint(p, below.albedo, range, this.roadAxis);
        const floor = varying(attribute('bed', 'float'));
        const depth = floor.negate().div(125).clamp();
        const sun = normalize(up.add(vec3(-0.46, 0, 0)));
        const water = shelfColour(
          depth,
          float(0),
          body(p).mul(0.055),
          float(1).sub(smoothstep(700, 5200, range)),
          up,
          normalize(view),
          sun,
        );
        const wet = float(1)
          .sub(smoothstep(-0.9, 0.3, floor))
          .mul(float(1).sub(smoothstep(0, 0.8, p.y)))
          .mul(this.water);
        return {
          ...below,
          albedo: roadPaint(this.roadAxis, mix(land, water, wet)),
        };
      },
    });
    material.setLightingStage({
      id: 'axis-light',
      stage: (_, input) => input.surface.albedo.mul(this.weather.light(p)),
    });
    material.setAtmosphereStage({
      id: 'interior',
      stage: (_, rgb) => this.weather.haze(rgb, range, p),
    });
    return material;
  });
  environment(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    flat: number,
    shift: number,
    dock: Address,
    details: boolean,
    air: boolean,
    clouds: boolean,
    water: boolean,
    models: boolean,
  ) {
    this.detailed = details;
    this.weather.root.visible = this.woods.root.visible = details;
    if (!details) {
      this.weather.air.value = 0;
      return;
    }
    this.shifts[0].value = -shift;
    this.shifts[1].value = 2 * halfWrap - shift;
    if (!this.woods.count) this.woods.plant(this.ground);
    this.water.value = +water;
    this.woods.models.value = +models;
    this.woods.dock.value.set(dock.x, dock.s, 0);
    this.weather.update(renderer, flat, shift, air, clouds);
    this.woods.update(camera.position, flat);
  }
  private readonly surfaces = this.shifts.map((shift) => {
    const material = new MeshBasicNodeMaterial();
    material.colorNode = roadPaint(this.roadAxis);
    material.positionNode = projectedPosition(this.bend, false, shift);
    // Interpolate the original address, not a wrapped vertex coordinate.
    material.maskNode = varying(attribute('position', 'vec3').z)
      .add(shift)
      .abs()
      .lessThanEqual(halfWrap);
    return material;
  });
  private readonly townShifts = [uniform(0), uniform(2 * halfWrap)];
  private lastShift = 0;
  private readonly lots = villages();
  readonly town = new InstancedMesh(
    blockGeometry(),
    new MeshBasicNodeMaterial({ vertexColors: true }),
    this.lots.length,
  );
  private readonly wrappedTown = new InstancedMesh(
    this.town.geometry,
    new MeshBasicNodeMaterial({ vertexColors: true }),
    this.lots.length,
  );
  private readonly helper = new Object3D();
  private readonly frustum = new Frustum();
  private readonly vp = new Matrix4();
  private previous = -1;
  readonly probe = new Mesh(
    new SphereGeometry(43, 20, 12),
    new MeshBasicMaterial({ color: 0xff1962 }),
  );
  readonly pin = new Mesh(
    new BoxGeometry(34, 450, 34),
    new MeshBasicMaterial({ color: 0xffda39 }),
  );
  readonly marker = new Mesh(
    new SphereGeometry(78, 16, 10),
    new MeshBasicMaterial({ color: 0xffda12 }),
  );
  anchor = site(nx / 2 + 12, nz / 2 + 12);
  private route?: Route;
  /** Regrade just the intersecting columns on placement. Keep the original
   * samples for siting the dock and restoring the coast when it moves. */
  fit(route?: Route) {
    if (route === this.route) return;
    this.route = route;
    this.roadAxis.value = route?.site.x ?? halfLength * 2;
    this.previous = -1;
    const colour = new Color();
    for (const patch of this.patches) {
      const { mesh, pivot, samples, rgb, i0, j0, bound } = patch;
      const active =
        !!route &&
        Math.abs(pivot.x - route.site.x) < shoulder + (cells * dx) / 2;
      if (!active && !patch.graded) continue;
      const { position, color } = mesh.geometry.attributes;
      let peak = patch.peak;
      for (let n = 0; n < samples.length; n++) {
        const i = i0 + (n % stride) - nx / 2,
          j = j0 + Math.floor(n / stride) - nz / 2;
        const base = Math.max(0, samples[n]);
        const h = active ? route!.elevation(i, j, base) : base;
        position.setY(n, h);
        peak = Math.max(peak, h);
        colour.fromArray(rgb, 3 * n);
        if (active) {
          const d = Math.abs(i * dx - route!.site.x);
          if (d <= lane) {
            colour.set(samples[n] > 0 ? '#99856b' : '#5d7884');
            colour.multiplyScalar(0.95 + 0.08 * Math.cos(j * 3 + i));
          } else if (d < shoulder)
            colour.lerp(slopeColour, (shoulder - d) / (shoulder - lane));
        }
        color.setXYZ(n, colour.r, colour.g, colour.b);
      }
      position.needsUpdate = color.needsUpdate = true;
      bound.radius = (Math.hypot(dx, dz) * cells) / 2 + peak;
      patch.graded = active;
    }
  }
  /** Read already sampled terrain in grid coordinates relative to the channel. */
  readonly ground = (i: number, j: number) => {
    const x = Math.max(0, Math.min(nx, i + nx / 2));
    const z = (j + nz * 1.5) % nz;
    const col = Math.min(nx / cells - 1, Math.floor(x / cells));
    const tile = this.patches[Math.floor(z / cells) * (nx / cells) + col];
    return Math.max(0, tile.samples[(z % cells) * stride + x - col * cells]);
  };
  fine = 0;
  visible = 0;
  triangles = 0;

  constructor() {
    this.woods.build(this.shifts, this.roadAxis, this.weather, (p, shift) =>
      projectedPosition(this.bend, false, shift, p),
    );
    this.root.add(this.weather.root, this.woods.root);
    this.weather.root.visible = this.woods.root.visible = false;
    this.town.geometry.setAttribute(
      'station',
      new InstancedBufferAttribute(
        Float32Array.from(this.lots, (lot) => lot.base.s),
        1,
      ),
    );
    // Use complementary masks on both lips when the cut passes through a house.
    this.town.geometry.setAttribute(
      'extentZ',
      new InstancedBufferAttribute(
        Float32Array.from(this.lots, (lot) => lot.d),
        1,
      ),
    );
    this.lots.forEach((lot, i) => this.town.setColorAt(i, new Color(lot.c)));
    this.wrappedTown.instanceMatrix = this.town.instanceMatrix;
    this.wrappedTown.instanceColor = this.town.instanceColor;
    [this.town, this.wrappedTown].forEach((mesh, i) => {
      mesh.frustumCulled = false;
      const shift = this.townShifts[i];
      mesh.material.outputNode = vec4(
        this.weather.haze(
          output.rgb,
          length(cameraPosition.sub(positionWorld)),
          vec3(positionWorld.x, 0, varying(attribute('station', 'float'))),
        ),
        output.a,
      );
      mesh.material.positionNode = projectedPosition(
        this.rigidBend,
        true,
        shift,
      );
      const address = attribute('position', 'vec3')
        .z.mul(attribute('extentZ', 'float'))
        .add(attribute('station', 'float'));
      // Rim alignment bands remain visible from space. Cull the underside
      // of settlements along with the single-sided wall supporting them.
      const front = this.weather.facesCamera(attribute('station','float').add(this.shifts[i]), this.bend.div(radius));
      const rim = attribute('extentZ','float').greaterThan(4*dz);
      const supported = varying(front.or(rim).select(float(1),float(0)));
      mesh.material.maskNode = varying(address)
        .add(shift)
        .abs()
        .lessThanEqual(halfWrap)
        .and(supported.greaterThan(0.5));
    });
    for (let j = 0; j < nz; j += cells)
      for (let i = 0; i < nx; i += cells) {
        const tile = patch(i, j, this.surfaces[0]);
        this.patches.push(tile);
        this.root.add(tile.mesh, tile.other);
      }
    this.root.add(
      this.town,
      this.wrappedTown,
      this.probe,
      this.pin,
      this.marker,
    );
  }

  update(
    camera: PerspectiveCamera,
    pixels: number,
    flat: number,
    flight: Address,
    reference: boolean,
    shift = 0,
    boating = false,
  ) {
    this.bend.value = 1 - flat;
    this.shifts[0].value = -shift;
    this.shifts[1].value = 2 * halfWrap - shift;
    this.townShifts[0].value = this.cpuInstances ? 0 : -shift;
    this.townShifts[1].value = 2 * halfWrap - shift;
    this.wrappedTown.visible = shift > 0 && !this.cpuInstances;
    this.town.visible = shift < 2 * halfWrap || this.cpuInstances;
    this.rigidBend.value = this.cpuInstances ? 0 : 1 - flat;
    // Keep the CPU version as an independent reference for pixel comparisons.
    const layout = this.cpuInstances ? flat : 1;
    const cpuShift = this.cpuInstances ? shift : 0;
    if (layout !== this.previous || this.lastShift !== cpuShift) {
      this.lots.forEach(({ base, w, h, d }, i) => {
        const o = this.helper;
        const s = wrap(base.s - cpuShift);
        project({ ...base, s, h: base.h + h / 2 }, layout, o.position);
        o.rotation.x = (-(1 - layout) * s) / radius;
        o.scale.set(w, h, d);
        if (
          this.route &&
          Math.abs(base.x - this.route.site.x) < shoulder + w / 2
        )
          o.scale.setScalar(0);
        o.updateMatrix();
        this.town.setMatrixAt(i, o.matrix);
      });
      this.town.instanceMatrix.needsUpdate = true;
      this.previous = layout;
      this.lastShift = cpuShift;
    }
    const pinS = wrap(this.anchor.s - shift);
    const pinHeight =
      this.route?.elevation(
        Math.round(this.anchor.x / dx),
        Math.round(this.anchor.s / dz),
        this.anchor.h,
      ) ?? this.anchor.h;
    project(
      { ...flight, s: wrap(flight.s - shift) },
      flat,
      this.probe.position,
    );
    project(
      { ...this.anchor, s: pinS, h: pinHeight + 225 },
      flat,
      this.pin.position,
    );
    project(
      { ...this.anchor, s: pinS, h: pinHeight + 450 },
      flat,
      this.marker.position,
    );
    this.marker.rotation.x = this.pin.rotation.x =
      (-(1 - flat) * pinS) / radius;
    this.vp.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(
      this.vp,
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    this.visible = this.fine = this.triangles = 0;
    for (const { mesh, other, pivot, bound, split, extra, graded } of this.patches) {
      const s = pivot.s - shift,
        reach = (cells * dz) / 2;
      let distance = Infinity;
      for (let copy = 0; copy < 2; copy++) {
        const part = copy ? other : mesh;
        const mid = s + copy * 2 * halfWrap;
        part.visible = false;
        if (mid + reach <= -halfWrap + 1e-8 || mid - reach >= halfWrap - 1e-8)
          continue;
        project({ ...pivot, s: mid }, flat, bound.center);
        if (!reference && !this.frustum.intersectsSphere(bound)) continue;
        part.visible = true;
        part.material = this.detailed ? this.planet[copy] : this.surfaces[copy];
        distance = Math.min(
          distance,
          Math.max(1, bound.distanceToPoint(camera.position)),
        );
      }
      const draws = Number(mesh.visible) + Number(other.visible);
      if (!draws) continue;
      this.visible += draws;
      const fine =
        !reference &&
        (dx * pixels * camera.projectionMatrix.elements[5]) / (2 * distance) >
          6;
      const refine = boating && fine && extra > 0 && !graded;
      const count = refine ? extra : fine ? cells * cells * 6 : split;
      mesh.geometry.setDrawRange(refine ? split + cells*cells*6 : fine ? split : 0, count);
      this.triangles += (draws * count) / 3;
      if (fine) this.fine += draws;
    }
  }

  dispose() {
    this.woods.dispose();
    this.weather.dispose();
    for (const material of this.planet) material.dispose();
    for (const { mesh } of this.patches) mesh.geometry.dispose();
    for (const material of this.surfaces) material.dispose();
    for (const mesh of [this.town, this.probe, this.pin, this.marker]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.town.dispose();
    this.wrappedTown.material.dispose();
    this.wrappedTown.dispose();
    this.root.removeFromParent();
  }
}
