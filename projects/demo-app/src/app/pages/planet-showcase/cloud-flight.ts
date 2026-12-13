import { Mesh, PlaneGeometry, Vector3 } from 'three';
import { Break, cameraPosition, cameraProjectionMatrixInverse, cameraWorldMatrix, dot, float, Fn, If, int, length, Loop, mix, mx_fractal_noise_float, normalize, positionGeometry, smoothstep, sqrt, uniform, varying, vec3, vec4 } from 'three/tsl';
import { NodeMaterial } from 'three/webgpu';
import { cloudShellCameraFade, type PlanetCloudShell } from 'triangular-engine/cloud-volumes';
import { RADIUS } from './inlet';

export const CLOUD_HEIGHT = 11500;
const MID = RADIUS + CLOUD_HEIGHT;
const HALF = 3300;
const RANGE = 48000;
const STRIDE = 750;
const STEPS = Math.ceil(RANGE / STRIDE) + 1;
export const WEATHER_SCALE = 18;
export const WEATHER_DRIFT = 0.008;

/** Integrate on a fixed screen grid so the cost of the march is independent of display resolution.
 * The ordinary shell fades around MID. Only draw the missing part of the band on the globe. */
export class CloudFlight {
  private readonly material = new NodeMaterial();
  readonly mesh = new Mesh(new PlaneGeometry(2, 2, 144, 81), this.material);
  private readonly weight = uniform(0);
  private readonly wind = uniform(0);

  constructor(shell: () => PlanetCloudShell | undefined, sun: Vector3) {
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.mesh.frustumCulled = false;
    this.material.depthTest = false;
    this.material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    const light = vec3(sun.normalize());
    const integrated = varying(Fn(() => {
      const weather = shell();
      if (!weather) return vec4(0);
      const view = cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0.5, 1));
      const ray = normalize(cameraWorldMatrix.mul(vec4(view.xyz, 0)).xyz);
      const b = dot(cameraPosition, ray);
      const rr = dot(cameraPosition, cameraPosition);
      const chord = (radius: number) => b.mul(b).add(radius ** 2).sub(rr);
      const outer = sqrt(chord(MID + HALF).max(0));
      const inner = sqrt(chord(MID - HALF).max(0));
      // First visible interval only. Stop at the lower boundary before reaching terrain.
      const below = rr.lessThan((MID - HALF) ** 2);
      const hitBase = chord(MID - HALF).greaterThan(0).and(b.lessThan(0)).and(below.not());
      const start = below.select(inner, outer.negate()).sub(b).max(0);
      // Limit absolute range, including the clear distance to the cloud base.
      // Even at sea level a 48 km chord cannot pass through the planet and reach the far bank.
      const end = hitBase.select(inner.negate(), outer).sub(b).min(RANGE);
      // Anchor samples to camera distance. Scaling step length by the chord
      // turns the fast change in chord length at the horizon into stripes.
      const first = start.div(STRIDE).floor().mul(STRIDE);
      const up = normalize(cameraPosition);
      const elevation = dot(up, light);
      const day = smoothstep(-0.19, 0.12, elevation);
      const tint = mix(vec3(1, 0.32, 0.12), vec3(1, 0.97, 0.92), smoothstep(-0.02, 0.38, elevation));
      const ambient = vec3(0.085, 0.135, 0.225).mul(day.mul(0.85).add(0.15));
      // A flatter base and wind-driven lobes above it. Fade out at both ends
      // of the analytic band so grazing rays never see a sliced top.
      const densityAt = (p: typeof ray, octaves: number) => {
        const h = length(p).sub(MID).div(HALF);
        const cover = float(weather.coverageAt(p));
        const drifted = p.add(vec3(this.wind, 0, 0));
        const billows = mx_fractal_noise_float(drifted.div(4300), int(octaves), float(2), float(0.48));
        const envelope = smoothstep(-0.94, -0.48, h).mul(float(1).sub(smoothstep(0.72, 1, h)));
        const body = cover.mul(0.68).add(billows.mul(0.86)).sub(h.add(0.22).max(0).mul(0.48));
        return smoothstep(0.19, 0.65, body).mul(smoothstep(0.02, 0.36, cover)).mul(envelope);
      };
      const remaining = float(1).toVar();
      const radiance = float(0).toVar();
      If(end.greaterThan(start), () => {
        Loop(STEPS, ({ i }) => {
          const at = first.add(float(i).mul(STRIDE));
          If(at.greaterThanEqual(end).or(remaining.lessThan(0.01)), () => { Break(); });
          const entry = at.max(start);
          const stride = at.add(STRIDE).min(end).sub(entry);
          const point = cameraPosition.add(ray.mul(entry.add(stride.mul(0.5))));
          const density = densityAt(point, 3);
          If(density.greaterThan(0.001), () => {
            // Estimate optical depth through the near lobe and the next bank toward the sun.
            const near = densityAt(point.add(light.mul(900)), 2);
            const far = densityAt(point.add(light.mul(3100)), 2);
            const depth = density.mul(0.38).add(near.mul(1.55)).add(far.mul(1.85));
            const lighting = depth.negate().exp().mul(1.08).add(0.07);
            const opacity = float(1).sub(density.mul(stride).mul(-0.00115).exp());
            radiance.addAssign(remaining.mul(opacity).mul(lighting));
            remaining.mulAssign(float(1).sub(opacity));
          });
        });
      });
      const alpha = float(1).sub(remaining);
      return vec4(ambient.mul(alpha).add(tint.mul(day).mul(radiance)), alpha);
    })());
    this.material.fragmentNode = vec4(integrated.rgb.div(integrated.a.max(0.0001)), integrated.a.mul(this.weight));
  }

  update(eye: Vector3, enabled: boolean, seconds = performance.now() / 1000): void {
    this.wind.value = seconds * WEATHER_DRIFT * MID / WEATHER_SCALE;
    this.weight.value = enabled ? 1 - cloudShellCameraFade(eye.length(), MID, CLOUD_HEIGHT) : 0;
    this.mesh.visible = this.weight.value > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
