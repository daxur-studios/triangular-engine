import {
  BackSide,
  BoxGeometry,
  Group,
  Mesh,
  RenderTarget,
  AdditiveBlending,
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
  attribute,
  varying,
  output,
  cameraPosition,
  ceil,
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
  HabitatAirVolume,
  WorldAtmosphere,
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

/** The solar clock colours the sky, ground and clouds. Internal cloud shading
 * and shadow footprints stay baked in wall coordinates through the fold. */
export class Weather {
  readonly root = new Group();
  readonly atmosphere = new WorldAtmosphere({
    kind: 'cylinder',
    radiusM: radius,
  });
  readonly air = this.atmosphere.air;
  readonly volumeAir = new HabitatAirVolume(radius, halfLength);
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
    new BoxGeometry(),
    new MeshBasicNodeMaterial({
      side: BackSide,
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
    }),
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
  private readonly cut = uniform(0);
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
    // Back faces bound the cost to the habitat's screen footprint. Empty
    // rays contribute exactly zero over space, even just outside the lip.
    const delta = positionWorld.sub(cameraPosition);
    const dir = normalize(delta);
    const { path, midpoint } = this.volumeAir.segment(
      cameraPosition,
      dir,
      length(delta),
    );
    const sample = cameraPosition.add(dir.mul(midpoint));
    const k = this.curvature;
    const y = float(1).sub(k.mul(sample.y));
    const z = k.mul(sample.z);
    const radial = length(vec2(y, z));
    const angle = atan(z, y.add(1e-8));
    const station = k.lessThan(1e-8).select(sample.z, angle.div(k.max(1e-8)));
    const address = vec3(sample.x, 0, station.add(this.cut));
    // There is no preferred wall directly on the central axis.
    const wall = smoothstep(0.16, 0.81, radial);
    const elevation = this.atmosphere.elevation(address);
    const phase = dot(dir, this.atmosphere.wallSun(address, angle)).mul(wall);
    const depth = path.mul(2.35);
    // Near the axis, average the light of the opposing walls. The
    // exposed ceiling thins as the gameplay view becomes a planning map.
    const scattered = this.atmosphere.scatter(vec3(0), elevation, depth, phase);
    const axisLight = vec3(0.16, 0.33, 0.61).mul(
      float(1).sub(depth.mul(-0.000016).mul(this.atmosphere.density).exp()),
    );
    this.sky.material.colorNode = mix(axisLight, scattered, wall).mul(
      k.mul(radius).mul(0.92).add(0.08),
    );
    this.sky.renderOrder = -10;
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
  /** The dock and vehicles use station offsets relative to the moving
   * seam. Undo both transforms for the same clock as the ground. */
  objectLight(offset: Node<'float'>) {
    const local = varying(attribute('position', 'vec3'));
    const address = vec3(local.x, local.y, local.z.add(offset).add(this.cut));
    const lit = this.haze(
      output.rgb,
      length(positionWorld.sub(cameraPosition)),
      address,
    );
    return vec4(
      mix(output.rgb, lit, max(this.air, this.atmosphere.cycle)),
      output.a,
    );
  }

  hideSky(){this.sky.visible=false;}

  /** Keep trees and houses on the visible side of their supporting wall.
   * Evaluate at the base station, so a building disappears as one piece.
   * Half angles keep the signed distance finite at the plane endpoint. */
  facesCamera(station: Node<'float'>, k: Node<'float'> = this.curvature) {
    const a = station.mul(k);
    const sine = a.mul(0.5).sin();
    const rise = sine.mul(sine).mul(2).div(k.max(1e-12));
    return cameraPosition.y
      .mul(a.cos())
      .sub(cameraPosition.z.mul(a.sin()))
      .add(rise)
      .greaterThanEqual(0);
  }

  haze(rgb: Node<'vec3'>, distance: Node<'float'>, point: Node<'vec3'>) {
    const elevation = this.atmosphere.elevation(point);
    const lit = this.atmosphere.illuminate(rgb, elevation);
    const ray = normalize(positionWorld.sub(cameraPosition));
    const rotation = atan(
      positionWorld.z.mul(this.curvature),
      float(1).sub(positionWorld.y.mul(this.curvature)),
    );
    const phase = dot(ray, this.atmosphere.wallSun(point, rotation));
    const { path } = this.volumeAir.segment(cameraPosition, ray, distance);
    return this.atmosphere.scatter(lit, elevation, path.mul(2.35), phase);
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
        this.haze(
          rgb.div(alpha.max(0.001)),
          lo.add(hi).mul(0.5),
          vec3(positionWorld.x, 0, this.centre.add(this.cut)),
        ).mul(alpha),
        alpha,
      );
    })();
  }
  update(
    renderer: WebGPURenderer,
    flat: number,
    shift: number,
    air: boolean,
    clouds: boolean,
  ) {
    this.air.value = +air;
    this.volumeAir.setUnroll(flat);
    this.sky.visible = air && this.atmosphere.density.value > 0;
    const arc = Math.PI * (1 - flat);
    const reach =
      arc === 0
        ? halfWrap
        : (halfWrap * Math.sin(Math.min(arc, Math.PI / 2))) / arc;
    const top = project(
      { x: 0, s: halfWrap, h: arc > Math.PI / 2 ? 0 : radius },
      flat,
      this.eye,
    ).y;
    this.sky.position.y = top / 2;
    this.sky.scale.set(2 * halfLength + 2, top + 2, 2 * reach + 2);
    this.cut.value = shift;
    this.clouds.value = +clouds;
    this.curvature.value = (1 - flat) / radius;
    const k = this.curvature.value;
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
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
