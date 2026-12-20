import { Vector3 } from 'three';
import type { DemoCameraFrame } from 'triangular-engine/demo-kit';

// The scene uses reference metres. The large fixture scales all three axes together.
export const radius = 3200,
  halfLength = 16000,
  halfWrap = Math.PI * radius;
export const nx = 768,
  nz = 480;
export const dx = (2 * halfLength) / nx,
  dz = (2 * halfWrap) / nz;

/** Body-fixed axial distance, distance around the wall and inward altitude. */
export interface Address {
  x: number;
  s: number;
  h: number;
}

/** Unroll without stretching sea level. The half-angle form avoids subtracting near-equal radii. */
export function project(
  { x, s, h }: Address,
  flat: number,
  out = new Vector3(),
) {
  const k = 1 - flat;
  if (!k) return out.set(x, h, s);
  const a = (k * s) / radius;
  return out.set(
    x,
    ((2 * radius) / k) * Math.sin(a / 2) ** 2 + h * Math.cos(a),
    (radius / k - h) * Math.sin(a),
  );
}

/** Inward normal and tangent along increasing wrapped station in the displayed projection. */
export function wallCameraFrame(frame: DemoCameraFrame, s: number, flat: number) {
  const a = ((1 - flat) * s) / radius;
  const c = Math.cos(a), t = Math.sin(a);
  return frame.set(new Vector3(0, c, -t), new Vector3(0, t, c));
}

/** A point in the inertial YZ plane, observed from the spinning habitat. */
export function fromFlight(
  x: number,
  y: number,
  z: number,
  spin: number,
  scale: number,
): Address {
  const a = Math.atan2(z, -y) - spin;
  return {
    x: x / scale,
    s: radius * Math.atan2(Math.sin(a), Math.cos(a)),
    h: radius - Math.hypot(y, z) / scale,
  };
}

const { sin, cos, abs, max } = Math;
/** Two tidal channels connect through the map cut. All angular frequencies are integral. */
export function height(x: number, s: number) {
  const t = s / radius,
    u = x / 1000;
  const inlet =
    sin(0.46 * u + 0.9 * sin(3 * t)) +
    0.62 * cos(3 * t - 0.22 * u) +
    0.29 * sin(7 * t + 1.23 * u) +
    0.17 * cos(11 * t - 2.6 * u) +
    0.09 * sin(21 * t + 4.1 * u) +
    0.044 * cos(43 * t + 9 * u) +
    0.025 * sin(83 * t - 16 * u);
  const river =
    abs(sin(t + 0.18 * sin(u) + 0.065 * sin(2.2 * u))) -
    0.043 -
    0.024 * cos(u * 0.64);
  const land = Math.min(inlet + 0.16, river * 5);
  const ridge = 0.45 + 0.35 * sin(5 * t + u) + 0.2 * cos(9 * t - 1.5 * u);
  return 105 * land + max(0, land - 0.34) ** 1.5 * (88 + 185 * ridge);
}

/** A shared vertex for every detail level. */
export function site(i: number, j: number): Address {
  const x = i * dx - halfLength,
    s = j * dz - halfWrap;
  return { x, s, h: max(0, height(x, s)) };
}
