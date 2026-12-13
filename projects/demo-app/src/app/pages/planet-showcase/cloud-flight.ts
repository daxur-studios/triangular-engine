import { Mesh, PlaneGeometry, Vector3 } from 'three';
import { Break, cameraNear, cameraPosition, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraWorldMatrix, dot, float, Fn, If, int, length, Loop, mix, mx_fractal_noise_float, normalize, positionGeometry, smoothstep, sqrt, uniform, varyingProperty, vec3, vec4 } from 'three/tsl';
import { NodeMaterial } from 'three/webgpu';
import type { PlanetCloudShell } from 'triangular-engine/cloud-volumes';
import { RADIUS } from './inlet';

export const CLOUD_HEIGHT = 11500;
const MID = RADIUS + CLOUD_HEIGHT;
const HALF = 3300;
const RANGE = 64000;
const STRIDE = 750;
const STEPS = Math.ceil(RANGE / STRIDE) + 1;
export const WEATHER_SCALE = 18;
export const WEATHER_DRIFT = 0.008;

/** Integrate on a fixed screen grid so the cost of the march is independent of display resolution.
 * Fade by sample distance so a close cloud and a distant bank can share the same frame. */
export class CloudFlight {
  private readonly material = new NodeMaterial();
  readonly mesh = new Mesh(new PlaneGeometry(2, 2, 192, 108), this.material);
  private readonly wind = uniform(0);

  constructor(private readonly shell: () => PlanetCloudShell | undefined, sun: Vector3) {
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.mesh.frustumCulled = false;
    this.material.depthTest = true;
    const light = vec3(sun.normalize());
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
    const integrated = varyingProperty('vec4');
    this.material.vertexNode = Fn(() => {
      const weather = shell();
      if (!weather) return vec4(positionGeometry.xy, 0.5, 1);
      // Accumulate the same front-to-back weights as colour. A mountain
      // can enter the cloud band well before the first visible cloud.
      const weightedRange = float(0).toVar();
      // Limit absolute range, including the clear distance to the cloud base.
      // The range is shorter than the tangent from sea level to the cloud base.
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
        const billows = mx_fractal_noise_float(drifted.div(3850), int(octaves), float(2), float(0.46));
        const envelope = smoothstep(-0.94, -0.48, h).mul(float(1).sub(smoothstep(0.72, 1, h)));
        // Let dense weather build taller towers. Thin banks break up sooner.
        const rise = h.add(0.22).max(0);
        const body = cover.mul(0.72).add(billows.mul(0.94)).sub(rise.mul(mix(0.78, 0.44, cover)));
        return smoothstep(0.30, 0.53, body).mul(smoothstep(0.12, 0.43, cover)).mul(envelope);
      };
      const remaining = float(1).toVar();
      const radiance = float(0).toVar();
      If(end.greaterThan(start), () => {
        Loop(STEPS, ({ i }) => {
          const at = first.add(float(i).mul(STRIDE));
          If(at.greaterThanEqual(end).or(remaining.lessThan(0.01)), () => { Break(); });
          const entry = at.max(start);
          const stride = at.add(STRIDE).min(end).sub(entry);
          const travel = entry.add(stride.mul(0.5));
          const point = cameraPosition.add(ray.mul(travel));
          const density = densityAt(point, 3);
          If(density.greaterThan(0.001), () => {
            // Estimate optical depth through the near lobe and the next bank toward the sun.
            const near = densityAt(point.add(light.mul(900)), 2);
            const far = densityAt(point.add(light.mul(3100)), 2);
            const depth = density.mul(0.38).add(near.mul(1.55)).add(far.mul(1.85));
            const lighting = depth.negate().exp().mul(1.08).add(0.07);
            // Fade extinction before integration to preserve dense silhouettes through the overlap.
            const local = float(1).sub(weather.distantWeight(travel));
            const opacity = float(1).sub(density.mul(stride).mul(local).mul(-0.00128).exp());
            radiance.addAssign(remaining.mul(opacity).mul(lighting));
            weightedRange.addAssign(remaining.mul(opacity).mul(travel));
            remaining.mulAssign(float(1).sub(opacity));
          });
        });
      });
      const localAlpha = float(1).sub(remaining);
      const rgb = ambient.mul(localAlpha).add(tint.mul(day).mul(radiance)).toVar();
      // Haze the far side of the local march before adding the horizon.
      const mist = smoothstep(12000, RANGE, weightedRange.div(localAlpha.max(0.0001))).mul(0.32);
      rgb.assign(mix(rgb, ambient.mul(2.2).add(tint.mul(day).mul(0.32)).mul(localAlpha), mist));
      // Grazing rays cross many kilometres of weather. Integrate broad lobes
      // beyond the near march, with the same angular blend as the shell.
      // A downward ray switches to the far side of the band as the eye
      // drops below its base. Reveal that second crossing over 1.2 km.
      const reveal = smoothstep(0, 1200, float(MID - HALF).sub(length(cameraPosition)));
      const handoff = below.select(mix(reveal, float(1), smoothstep(-0.01, 0, dot(up, ray))), float(1));
      const grazing = weather.horizonWeight(sqrt(chord(MID).max(0)).div(MID)).mul(handoff);
      const from = start.max(RANGE * 0.5);
      const to = hitBase.select(inner.negate(), outer).sub(b);
      If(grazing.greaterThan(0).and(to.greaterThan(from)).and(chord(MID + HALF).greaterThan(0)), () => {
        const stride = to.sub(from).div(16);
        Loop(16, ({ i }) => {
          If(remaining.lessThan(0.01), () => { Break(); });
          const travel = from.add(float(i).add(0.5).mul(stride));
          const point = cameraPosition.add(ray.mul(travel));
          const h = length(point).sub(MID).div(HALF);
          const cover = float(weather.coverageAt(point));
          const lobe = cover.sub(h.add(0.12).max(0).mul(0.92));
          const profile = smoothstep(-1, -0.28, h).mul(float(1).sub(smoothstep(0.22, 1, h)));
          const depth = smoothstep(0.04, 0.87, lobe).mul(profile).mul(stride.min(7000)).mul(0.000115);
          const opacity = float(1).sub(depth.negate().exp()).mul(weather.distantWeight(travel)).mul(grazing);
          const sunDot = dot(normalize(point), light);
          const dusk = smoothstep(-0.2, 0.08, sunDot);
          const direct = mix(vec3(1, 0.27, 0.085), vec3(1, 0.97, 0.91), smoothstep(-0.04, 0.32, sunDot));
          const top = smoothstep(-0.65, 0.58, h.sub(cover.mul(0.24)));
          const lit = direct.mul(dusk).mul(top.mul(0.76).add(0.21));
          const sky = vec3(0.14, 0.21, 0.34).mul(dusk.mul(0.84).add(0.16));
          const haze = smoothstep(70000, 410000, travel).mul(0.45);
          const colour = mix(lit.add(sky), sky.mul(2).add(direct.mul(dusk).mul(0.33)), haze);
          rgb.addAssign(colour.mul(remaining).mul(opacity));
          weightedRange.addAssign(remaining.mul(opacity).mul(travel));
          remaining.mulAssign(float(1).sub(opacity));
        });
      });
      const alpha = float(1).sub(remaining);
      integrated.assign(vec4(rgb, alpha));
      // Empty vertices use a distant point so interpolation at the edge of
      // a cloud cannot pull it in front of nearby opaque geometry.
      const range = alpha.greaterThan(0.0001).select(weightedRange.div(alpha.max(0.0001)), float(2 * MID));
      const viewPoint = normalize(view.xyz).mul(range.max(cameraNear.mul(2)));
      const clip = cameraProjectionMatrix.mul(vec4(viewPoint, 1));
      return vec4(positionGeometry.xy, clip.z.div(clip.w), 1);
    })();
    // Tighten the interpolated silhouette without losing thin wisps or
    // changing the premultiplied colour reconstruction.
    const edge = mix(integrated.a, smoothstep(0.17, 0.78, integrated.a), 0.72);
    this.material.fragmentNode = vec4(integrated.rgb.div(integrated.a.max(0.0001)), edge);
  }

  update(eye: Vector3, enabled: boolean, seconds = performance.now() / 1000): void {
    this.wind.value = seconds * WEATHER_DRIFT * MID / WEATHER_SCALE;
    const weather = this.shell();
    const height = eye.length() - RADIUS;
    this.mesh.visible = enabled && height < 245000;
    if (weather) {
      weather.localVolumeRange = enabled && height < CLOUD_HEIGHT + HALF + RANGE ? RANGE : 0;
      weather.horizonVolumeWeight = enabled ? (245000 - height) / 75000 : 0;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
