import {
  BackSide,
  BoxGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  RenderTarget,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  MeshBasicNodeMaterial,
  NodeMaterial,
  QuadMesh,
  type Node,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  atan,
  cameraPosition,
  ceil,
  color,
  dot,
  float,
  length,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  earthAtmosphereProfile,
  integrateRadiance,
  normalizeVec3,
  sampleMedium,
} from 'triangular-engine/atmosphere';
import { CloudVolume } from 'triangular-engine/cloud-volumes';
import { halfLength, halfWrap, project, radius } from './habitat';
import { wrap } from './dock';

const cellX = 4000,
  cellS = (2 * halfWrap) / 6;
// The four bakes share a bottom plane. Its optical depths fit in RGBA.
const base = 650;
export const profiles = [
  {
    name: 'Cumulus',
    size: new Vector3(3000, 1200, 2400),
    frequency: 4.2,
    threshold: 0.345,
    seed: 0,
  },
  {
    name: 'Tower',
    size: new Vector3(2010, 1910, 1740),
    frequency: 3.1,
    threshold: 0.285,
    seed: 12.7,
  },
  {
    name: 'Streaks',
    size: new Vector3(3000, 710, 1410),
    frequency: 5.5,
    threshold: 0.395,
    seed: 6.8,
  },
  {
    name: 'Broken',
    size: new Vector3(2410, 1020, 2350),
    frequency: 6.3,
    threshold: 0.365,
    seed: 22.4,
  },
];
const footprint = profiles[0].size;
const resolution = 80;
/** Noise has ellipsoidal support (vertical squash 1.5). Expand it by one
 * trilinear footprint. For a bend k, the tangent displacement is bounded by
 * (1-k*hMin)*k*s²/2. With u = |s|/halfWidth, vertical reach is therefore at
 * most b*sqrt(1-u²)+d*u², bounded by b + max(0,d-b/2). */
export function cloudBounds(size: Vector3, k: number, out = new Vector3()) {
  const padding = 1 + Math.hypot(2, 3, 2) / resolution;
  const b = (size.y * padding) / 3,
    c = (size.z * padding) / 2;
  const scale = 1 - k * (base + size.y / 2 - b);
  const d = (scale * k * c * c) / 2;
  return out.set(
    size.x * padding,
    2 * (b + Math.max(0, d - b / 2)),
    2 * c * scale,
  );
}
const slope = -0.46;
const medium = sampleMedium(earthAtmosphereProfile(), 700);
const extinction = vec3(...medium.extinction)
  .mul(1.85)
  .add(0.000013);

/** Use the planet's reference daylight as an angular boundary condition at
 * open ends. Never intersect a globe to decide what is visible inside. */
function daylight() {
  const earth = earthAtmosphereProfile(),
    n = 32;
  const bytes = new Uint8Array(4 * n * n);
  const sun = normalizeVec3([slope, 1, 0]);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const y = j / (n - 1),
        horizontal = Math.sqrt(1 - y * y),
        cos = (2 * i) / (n - 1) - 1;
      const view = normalizeVec3([
        horizontal * cos,
        y,
        horizontal * Math.sqrt(1 - cos * cos),
      ]);
      const { radiance } = integrateRadiance(
        earth,
        [0, earth.planetRadiusM + 100, 0],
        view,
        sun,
        { steps: 16, sunSteps: 8 },
      );
      const k = 4 * (j * n + i);
      for (let c = 0; c < 3; c++)
        bytes[k + c] = 255 * (1 - Math.exp(-radiance[c] * 17));
      bytes[k + 3] = 255;
    }
  const map = new DataTexture(bytes, n, n);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Stagger the rows around the cylinder. Keep enough room inside each
 * weather cell for a single lookup to find the bank shading the ground. */
export function weatherCell(i: number, j: number) {
  return {
    x: (i + 0.5) * cellX - halfLength + 480 * Math.sin(i * 31 + j * 17),
    s:
      (j + 0.5) * cellS -
      halfWrap +
      1580 * Math.sin(i * 13 + 1) +
      430 * Math.sin(i * 11 + j * 29),
    strength: Math.max(0, 0.45 + 0.55 * Math.sin(i * 17 + j * 41)),
    kind: (i * 3 + j * 5 + i * j * 2) % 4,
    mirror: (i + j * 3) % 5 < 2 ? -1 : 1,
  };
}

export function airWeight(camera: Vector3, flat: number) {
  const k = (1 - flat) / radius;
  // Signed distance from the bent sea surface, stable at the plane endpoint.
  const { x, y, z } = camera;
  const h = (2 * y - k * (y * y + z * z)) / (1 + Math.hypot(1 - k * y, k * z));
  const outside = Math.max(0, Math.abs(x) - halfLength, h - radius, -h);
  return Math.max(0, 1 - outside / 4200);
}

/** One steady local light towards the axis, angled along the habitat. Density and
 * light are baked in wall coordinates, so opening the map never queues a bake. */
export class Weather {
  readonly root = new Group();
  readonly air = uniform(1);
  readonly clouds = uniform(1);
  readonly volumes = profiles.map(({ size, frequency, threshold, seed }) => {
    const v = new CloudVolume({
      size,
      densitySize: resolution,
      lightSize: 40,
      lightSteps: 20,
      extinction: 0.009,
    });
    v.uNoiseFrequency.value = frequency;
    v.uNoiseSeed.value = seed;
    v.uNoiseThreshold.value = threshold;
    v.setSunDirection(slope, 1, 0);
    v.bakeBands = 1;
    return v;
  });
  readonly volume = this.volumes[0];
  /** Diagnostic switch for comparing the two marches with identical weather. */
  reference = false;
  private readonly shadows = new RenderTarget(128, 128, { depthBuffer: false });
  private readonly shadowPass = new QuadMesh(new NodeMaterial());
  private baked = false;
  private readonly sky = new Mesh(
    new SphereGeometry(85000, 24, 16),
    new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }),
  );
  private readonly geometry = new BoxGeometry();
  private readonly materials: NodeMaterial[] = [];
  private readonly banks: {
    x: number;
    s: number;
    mesh: Mesh;
    copy: number;
    kind: number;
  }[] = [];
  private readonly curvature = uniform(1 / radius);
  private readonly origin = uniform(new Vector3()).onObjectUpdate(
    ({ object, camera }) =>
      object!.worldToLocal(this.eye.copy(camera!.position)),
  );
  private readonly eye = new Vector3();
  private readonly extent = uniform(new Vector3()).onObjectUpdate(
    ({ object }) => object!.scale,
  );
  private readonly mirror = uniform(1).onObjectUpdate(
    ({ object }) => object!.userData['mirror'],
  );
  private readonly centre = uniform(0).onObjectUpdate(
    ({ object }) => object!.userData['station'],
  );
  private readonly strength = uniform(1).onObjectUpdate(
    ({ object }) => object!.userData['strength'],
  );
  private readonly skyColour = color('#a6d4f6');
  private readonly skyLut = daylight();
  private readonly up = uniform(new Vector3(0, 1, 0));

  constructor() {
    // Cache the underside once. All receiving surfaces need only a single
    // bilinear read, regardless of which bank is overhead.
    const shadow = this.volumes.map((v) => {
      const q = uv()
        .sub(0.5)
        .mul(vec2(footprint.x / v.size.x, footprint.z / v.size.z))
        .add(0.5);
      const depth = v.lightLayout.sample(
        v.lightTarget.texture,
        vec3(q.x, 0, q.y),
      );
      return depth.div(16).clamp();
    });
    (this.shadowPass.material as NodeMaterial).fragmentNode = vec4(
      shadow[0],
      shadow[1],
      shadow[2],
      shadow[3],
    );
    const dir = normalize(positionWorld.sub(cameraPosition));
    const elevation = dot(this.up, dir).clamp();
    const azimuth = dir.x.div(
      float(1).sub(elevation.mul(elevation)).max(1e-6).sqrt(),
    );
    const through = texture(
      this.skyLut,
      vec2(azimuth.mul(0.5).add(0.5), elevation),
    ).rgb;
    this.sky.material.colorNode = mix(color('#061326'), through, this.air);
    this.sky.renderOrder = 10;
    this.root.add(this.sky);
    for (const reference of [false, true])
      for (const v of this.volumes) {
        const material = new NodeMaterial();
        material.side = BackSide;
        material.transparent = true;
        material.premultipliedAlpha = true;
        material.depthWrite = false;
        material.fragmentNode = this.march(v, reference);
        this.materials.push(material);
      }
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++) {
        const { x, s, strength, kind, mirror } = weatherCell(i, j);
        if (!strength) continue;
        for (let copy = 0; copy < 2; copy++) {
          const mesh = new Mesh(this.geometry, this.materials[kind]);
          mesh.userData['mirror'] = mirror;
          mesh.userData['strength'] = strength;
          this.banks.push({ mesh, x, s, copy, kind });
          this.root.add(mesh);
        }
      }
  }
  haze(rgb: Node<'vec3'>, distance: Node<'float'>) {
    const transmission = extinction.mul(distance.min(13000)).negate().exp();
    return mix(rgb, mix(this.skyColour, rgb, transmission), this.air);
  }
  /** Sample optical depth at the underside of the very same volume. */
  light(p: Node<'vec3'>) {
    const at = p.x.sub(p.y.sub(base).mul(slope)).add(halfLength);
    const i = at.div(cellX).floor();
    const station = p.z
      .add(halfWrap)
      .sub(i.mul(13).add(1).sin().mul(1580))
      .div(cellS);
    const j = station.floor().add(6).mod(6);
    const u = at
      .div(cellX)
      .fract()
      .sub(0.5)
      .mul(cellX)
      .sub(i.mul(31).add(j.mul(17)).sin().mul(480))
      .div(footprint.x)
      .add(0.5);
    const v = station
      .fract()
      .sub(0.5)
      .mul(cellS)
      .sub(i.mul(11).add(j.mul(29)).sin().mul(430))
      .div(footprint.z)
      .mul(i.add(j.mul(3)).mod(5).lessThan(2).select(float(-1), float(1)))
      .add(0.5);
    const kind = i.mul(3).add(j.mul(5)).add(i.mul(j).mul(2)).mod(4);
    const depths = texture(this.shadows.texture, vec2(u, v)).level(float(0));
    const depth = kind
      .equal(0)
      .select(
        depths.r,
        kind
          .equal(1)
          .select(depths.g, kind.equal(2).select(depths.b, depths.a)),
      )
      .mul(16);
    const amount = i
      .mul(17)
      .add(j.mul(41))
      .sin()
      .mul(0.55)
      .add(0.45)
      .max(0)
      .mul(i.greaterThanEqual(0).and(i.lessThan(8)).select(float(1), float(0)));
    return mix(
      float(1),
      depth.mul(amount).negate().exp(),
      this.clouds.mul(0.38),
    );
  }
  // Trace the intersection with a conservative tangent box, then invert the
  // bend per sample. This also cuts *through* the density at a moving map lip.
  private march(volume: CloudVolume, reference: boolean) {
    const bank = volume.size,
      altitude = base + bank.y / 2;
    return Fn(() => {
      const scale = this.extent;
      const eye = this.origin.mul(scale);
      const dir = normalize(positionLocal.sub(this.origin).mul(scale));
      const reciprocal = (v: Node<'float'>) =>
        float(1).div(v.abs().lessThan(1e-7).select(float(1e-7), v));
      const inv = vec3(reciprocal(dir.x), reciprocal(dir.y), reciprocal(dir.z));
      const a = scale.mul(-0.5).sub(eye).mul(inv),
        b = scale.mul(0.5).sub(eye).mul(inv);
      const enter = min(a, b),
        exit = max(a, b);
      const lo = max(0, max(enter.x, max(enter.y, enter.z)));
      const hi = min(exit.x, min(exit.y, exit.z));
      const chord = length(dir.div(scale)).mul(hi.sub(lo).max(0));
      const budget = mix(float(21), float(10), smoothstep(2600, 7900, lo));
      const steps = reference
        ? lo.greaterThan(5500).select(float(12), float(26))
        : ceil(budget.mul(chord.min(1.22))).clamp(1, 26);
      const stride = hi.sub(lo).max(0).div(steps);
      const remain = float(1).toVar(),
        rgb = vec3(0).toVar();
      const k = this.curvature;
      Loop(26, ({ i }) => {
        If(float(i).greaterThanEqual(steps).or(remain.lessThan(0.02)), () => {
          Break();
        });
        const q = eye.add(dir.mul(lo.add(float(i).add(0.5).mul(stride))));
        const y = q.y.add(altitude),
          z = q.z;
        const dy = float(1).sub(k.mul(y));
        const h = y
          .mul(2)
          .sub(k.mul(y.mul(y).add(z.mul(z))))
          .div(length(vec3(0, dy, z.mul(k))).add(1));
        const s = k
          .lessThan(1e-8)
          .select(z, atan(z.mul(k), dy).div(k.max(1e-8)));
        const uvw = vec3(q.x, h.sub(altitude), s.mul(this.mirror))
          .div(vec3(bank))
          .add(0.5);
        const density = volume.densityLayout.sample(
          volume.densityTarget.texture,
          uvw,
        );
        If(
          density
            .greaterThan(0.001)
            .and(s.add(this.centre).abs().lessThanEqual(halfWrap)),
          () => {
            const depth = volume.lightLayout
              .sample(volume.lightTarget.texture, uvw)
              .mul(this.strength);
            const lit = vec3(0.27, 0.37, 0.51).add(
              vec3(0.87, 0.76, 0.61).mul(depth.mul(-0.86).exp()),
            );
            const opacity = float(1).sub(
              density
                .mul(stride)
                .mul(volume.uExtinction)
                .mul(this.strength)
                .negate()
                .exp(),
            );
            rgb.addAssign(lit.mul(remain).mul(opacity));
            remain.mulAssign(float(1).sub(opacity));
          },
        );
      });
      const alpha = float(1).sub(remain);
      return vec4(
        this.haze(rgb.div(alpha.max(0.001)), lo.add(hi).mul(0.5)).mul(alpha),
        alpha,
      );
    })();
  }
  update(
    renderer: WebGPURenderer,
    camera: Vector3,
    flat: number,
    shift: number,
    air: boolean,
    clouds: boolean,
  ) {
    this.air.value = air ? airWeight(camera, flat) : 0;
    this.sky.position.copy(camera);
    this.sky.visible = this.air.value > 0;
    this.clouds.value = +clouds;
    this.curvature.value = (1 - flat) / radius;
    const k = this.curvature.value;
    this.up.value.set(0, 1 - camera.y * k, -camera.z * k).normalize();
    if (!this.baked) {
      for (const volume of this.volumes) volume.update(renderer);
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(this.shadows);
        this.shadowPass.render(renderer);
        this.baked = true;
      } finally {
        renderer.setRenderTarget(previous);
      }
    }
    for (const { x, s, mesh, copy, kind } of this.banks) {
      const bank = profiles[kind].size,
        altitude = base + bank.y / 2;
      const centre = wrap(s - shift);
      const station = copy ? centre + (centre < 0 ? 2 : -2) * halfWrap : centre;
      mesh.visible = clouds && Math.abs(station) < halfWrap + bank.z * 0.53;
      if (!mesh.visible) continue;
      mesh.material =
        this.materials[kind + (this.reference ? profiles.length : 0)];
      if (this.reference) mesh.scale.set(bank.x, bank.y + 480, bank.z);
      else cloudBounds(bank, k, mesh.scale);
      mesh.userData['station'] = station;
      project({ x, s: station, h: altitude }, flat, mesh.position);
      mesh.rotation.x = -station * this.curvature.value;
    }
  }
  dispose() {
    for (const v of this.volumes) v.dispose();
    this.shadows.dispose();
    (this.shadowPass.material as NodeMaterial).dispose();
    this.skyLut.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
