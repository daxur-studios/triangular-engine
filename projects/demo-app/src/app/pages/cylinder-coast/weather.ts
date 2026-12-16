import {
  BackSide,
  BoxGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  MeshBasicNodeMaterial,
  NodeMaterial,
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
  texture,
  uniform,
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
const bank = new Vector3(3000, 1200, 2400),
  altitude = 1250;
// Extra height for the arc above the tangent plane at either edge.
const box = new Vector3(bank.x, bank.y + 480, bank.z);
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
  readonly volume = new CloudVolume({
    size: bank,
    densitySize: 80,
    lightSize: 40,
    lightSteps: 20,
    extinction: 0.009,
  });
  private readonly sky = new Mesh(
    new SphereGeometry(85000, 24, 16),
    new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }),
  );
  private readonly geometry = new BoxGeometry();
  private readonly material = new NodeMaterial();
  private readonly banks: { x: number; s: number; mesh: Mesh; copy: number }[] =
    [];
  private readonly curvature = uniform(1 / radius);
  private readonly origin = uniform(new Vector3()).onObjectUpdate(
    ({ object, camera }) =>
      object!.worldToLocal(this.eye.copy(camera!.position)),
  );
  private readonly eye = new Vector3();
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
    this.volume.uNoiseFrequency.value = 4.2;
    this.volume.uNoiseThreshold.value = 0.345;
    this.volume.setSunDirection(slope, 1, 0);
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
    this.material.side = BackSide;
    this.material.transparent = true;
    this.material.premultipliedAlpha = true;
    this.material.depthWrite = false;
    this.material.fragmentNode = this.march();
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++) {
        const { x, s, strength } = weatherCell(i, j);
        if (!strength) continue;
        for (let copy = 0; copy < 2; copy++) {
          const mesh = new Mesh(this.geometry, this.material);
          mesh.scale.copy(box);
          mesh.userData['strength'] = strength;
          this.banks.push({ mesh, x, s, copy });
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
    const at = p.x
      .sub(p.y.sub(altitude - bank.y / 2).mul(slope))
      .add(halfLength);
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
      .div(bank.x)
      .add(0.5);
    const v = station
      .fract()
      .sub(0.5)
      .mul(cellS)
      .sub(i.mul(11).add(j.mul(29)).sin().mul(430))
      .div(bank.z)
      .add(0.5);
    const depth = this.volume.lightLayout.sample(
      this.volume.lightTarget.texture,
      vec3(u, 0, v),
    );
    const amount = i.mul(17).add(j.mul(41)).sin().mul(0.55).add(0.45).max(0);
    return mix(
      float(1),
      depth.mul(amount).negate().exp(),
      this.clouds.mul(0.38),
    );
  }
  // Trace the intersection with a conservative tangent box, then invert the
  // bend per sample. This also cuts *through* the density at a moving map lip.
  private march() {
    const volume = this.volume;
    return Fn(() => {
      const scale = vec3(box);
      const eye = this.origin.mul(scale);
      const dir = normalize(positionLocal.sub(this.origin).mul(scale));
      const inv = float(1).div(dir.abs().max(1e-6)).mul(dir.sign());
      const a = scale.mul(-0.5).sub(eye).mul(inv),
        b = scale.mul(0.5).sub(eye).mul(inv);
      const enter = min(a, b),
        exit = max(a, b);
      const lo = max(0, max(enter.x, max(enter.y, enter.z)));
      const hi = min(exit.x, min(exit.y, exit.z));
      const steps = lo.greaterThan(5500).select(float(12), float(26));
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
        const uvw = vec3(q.x, h.sub(altitude), s).div(vec3(bank)).add(0.5);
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
    if (!this.volume.lightBakes) this.volume.update(renderer);
    for (const { x, s, mesh, copy } of this.banks) {
      const centre = wrap(s - shift);
      const station = copy ? centre + (centre < 0 ? 2 : -2) * halfWrap : centre;
      mesh.visible = clouds && Math.abs(station) < halfWrap + bank.z / 2;
      if (!mesh.visible) continue;
      mesh.userData['station'] = station;
      project({ x, s: station, h: altitude }, flat, mesh.position);
      mesh.rotation.x = -station * this.curvature.value;
    }
  }
  dispose() {
    this.volume.dispose();
    this.skyLut.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
