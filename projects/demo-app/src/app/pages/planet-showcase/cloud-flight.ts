import { Mesh, PlaneGeometry, Vector3 } from 'three';
import { cameraPosition, cameraProjectionMatrixInverse, cameraWorldMatrix, clamp, dot, float, Fn, If, int, length, Loop, mix, mx_fractal_noise_float, normalize, positionGeometry, smoothstep, sqrt, uniform, varying, vec3, vec4 } from 'three/tsl';
import { NodeMaterial } from 'three/webgpu';
import { cloudShellCameraFade, type PlanetCloudShell } from 'triangular-engine/cloud-volumes';
import { RADIUS } from './inlet';

export const CLOUD_HEIGHT = 11500;
const MID = RADIUS + CLOUD_HEIGHT;
const HALF = 3300;
const STEPS = 10;

/** Integrate on a fixed screen grid so the cost of the march is independent of display resolution.
 * The ordinary shell fades around MID. Only draw the missing part of the band on the globe. */
export class CloudFlight {
  private readonly material = new NodeMaterial();
  readonly mesh = new Mesh(new PlaneGeometry(2, 2, 144, 81), this.material);
  private readonly weight = uniform(0);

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
      const end = hitBase.select(inner.negate(), outer).sub(b).min(48000);
      const stride = end.sub(start).max(0).div(STEPS);
      const up = normalize(cameraPosition);
      const elevation = dot(up, light);
      const day = smoothstep(-0.19, 0.12, elevation);
      const tint = mix(vec3(1, 0.32, 0.12), vec3(1, 0.97, 0.92), smoothstep(-0.02, 0.38, elevation));
      const ambient = vec3(0.12, 0.17, 0.26).mul(day.mul(0.85).add(0.15));
      const remaining = float(1).toVar();
      const radiance = float(0).toVar();
      If(stride.greaterThan(0), () => {
        Loop(STEPS, ({ i }) => {
          const point = cameraPosition.add(ray.mul(start.add(stride.mul(float(i).add(0.5)))));
          const height = length(point).sub(MID).div(HALF);
          const cover = float(weather.coverageAt(point));
          const detail = mx_fractal_noise_float(point.div(2900), int(3), float(2), float(0.5));
          const body = cover.add(detail.mul(0.37)).sub(height.mul(height).mul(0.8));
          const density = smoothstep(0.02, 0.83, body).mul(smoothstep(0, 0.24, cover));
          const opacity = float(1).sub(density.mul(stride).mul(-0.00065).exp());
          const lighting = clamp(height.mul(0.37).add(0.74).sub(density.mul(0.31)), 0.16, 1);
          radiance.addAssign(remaining.mul(opacity).mul(lighting));
          remaining.mulAssign(float(1).sub(opacity));
        });
      });
      const alpha = float(1).sub(remaining);
      return vec4(ambient.mul(alpha).add(tint.mul(day).mul(radiance)), alpha);
    })());
    this.material.fragmentNode = vec4(integrated.rgb.div(integrated.a.max(0.0001)), integrated.a.mul(this.weight));
  }

  update(eye: Vector3, enabled: boolean): void {
    this.weight.value = enabled ? 1 - cloudShellCameraFade(eye.length(), MID, CLOUD_HEIGHT) : 0;
    this.mesh.visible = this.weight.value > 0;

  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
