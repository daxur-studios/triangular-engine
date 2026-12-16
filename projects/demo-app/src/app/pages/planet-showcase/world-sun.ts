import { Vector3 } from 'three';
import { cameraPosition, dot, float, normalize, positionWorld, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { LightingStage } from 'triangular-engine/planet-material';
import { RADIUS } from './inlet';

import { WorldAtmosphere } from 'triangular-engine/atmosphere';

/** One minute per day. Keep the time independent of frame rate and projection. */
export function advanceHour(hour: number, elapsedMs: number) {
  return (hour + elapsedMs / 2500) % 24;
}

/** Evening hour when the sun is just above the geometric horizon seen
 * from altitude. Clamp at the nearest daily extreme in polar regions. */
export function eveningHour(up: Vector3, altitude: number, declinationDeg = 18) {
  const lat = Math.asin(up.y);
  const declination = (declinationDeg * Math.PI) / 180;
  const horizon = Math.acos(RADIUS / (RADIUS + altitude));
  const cosine =
    (Math.sin(0.015 - horizon) - Math.sin(lat) * Math.sin(declination)) /
    Math.max(1e-9, Math.cos(lat) * Math.cos(declination));
  const phase = Math.acos(Math.max(-1, Math.min(1, cosine))) - Math.atan2(up.x, up.z);
  return (36 + (phase * 12) / Math.PI) % 24;
}

/** A single sun for the painted world, water, sky and 3D buildings. */
export class WorldSun extends WorldAtmosphere {
  constructor() {
    super({ kind: 'sphere' });
  }
  readonly bend = uniform(0);
  readonly forward = uniform(new Vector3(0, 0, 1));
  readonly north = uniform(new Vector3(0, 1, 0));

  // The tiny triangles closing each pole have no terrain sample. Use the
  // projection pole's solar elevation in place of the default cyan cap.
  polarWater() {
    const up = this.north.mul(dot(positionWorld, this.north).sign());
    return this.surface(vec3(0.035, 0.38, 0.45), up, positionWorld.sub(cameraPosition));
  }

  readonly land: LightingStage = (ctx, input) => {
    const up = normalize(vec3(ctx.radialDirection));
    const slope = normalize(vec3(ctx.terrainNormal ?? ctx.sphereNormal));
    const relief = dot(slope.sub(up), this.direction).mul(1.4).clamp(-0.5, 0.45);
    const base = vec3(input.surface.albedo).mul(relief.add(1)).mul(input.sunVisibility);
    const lit = this.surface(base, up, vec3(ctx.morphedPosition));
    return input.emissive ? lit.add(input.emissive) : lit;
  };

  /** Air at the closest approach to the globe, or its projected map edge. */
  rim(elevation: Node<'float'>, height: Node<'float'>, phase: Node<'float'>, overhead: Node<'float'>) {
    const vertical = height.max(0);
    const falloff = vertical.div(-6200).exp();
    const path = float(10900).div(overhead.max(0).add(0.092)).mul(falloff);
    const reference = this.referenceHeight(vertical, RADIUS);
    const sunlight = elevation.add(phase.mul(0.054).mul(float(1).sub(overhead.max(0))));
    const radiance = this.scatter(vec3(0), sunlight, path, phase, reference);
    // Fade alpha with the same column so even a transparent canvas has
    // no dark outer ring when composited over the viewer background.
    const opacity = float(1).sub(path.mul(-0.000034).mul(this.air).mul(this.density.max(0)).exp());
    return { color: radiance.div(opacity.max(0.001)), opacity };
  }

  /** Solar elevation always uses geographic up. Only the length of the
   * sightline through the air changes as the ground bends toward the viewer. */
  surface(base: Node<'vec3'>, up: Node<'vec3'>, position: Node<'vec3'>) {
    const sun = this.elevation(up);
    return this.aerial(this.illuminate(base, sun), up, position);
  }

  /** Apply the terrain air column to already lit geometry as well. */
  aerial(surface: Node<'vec3'>, up: Node<'vec3'>, position: Node<'vec3'>) {
    const sun = this.elevation(up);
    // Bent sphere centre = forward * (shift - 1/k). Scale by k first
    // to keep the flat endpoint finite, with the normal exactly forward.
    const curve = float(1).sub(this.bend);
    const axis = cameraPosition
      .add(position)
      .mul(curve.div(RADIUS))
      .add(this.forward.mul(float(1).sub(curve.mul(curve))));
    const path = this.spherePath(normalize(axis), position);
    const phase = dot(normalize(position), this.direction).mul(curve);
    return this.scatter(surface, sun, path, phase);
  }
}
