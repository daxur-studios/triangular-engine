import { Ray, Vector3 } from 'three';
import {
  Address,
  dx,
  dz,
  halfLength,
  halfWrap,
  height,
  radius,
} from './habitat';

// Reference metres. Dock 01 is a deliberately large hall, visible even at map scale.
export const width = 1320,
  depth = 960,
  roof = 220;
const circumference = 2 * halfWrap;

export function wrap(s: number) {
  return s - circumference * Math.floor((s + halfWrap) / circumference);
}

export function berth(
  x = 0,
  s = -halfWrap,
  sample = (i: number, j: number) => height(i * dx, j * dz),
): Address {
  x = Math.max(-halfLength + width / 2, Math.min(halfLength - width / 2, x));
  s = wrap(s);
  // Clear both detail levels, including coarse triangles reaching in from outside.
  let top = 0;
  const i0 = Math.floor((x - width / 2) / dx) - 1;
  const reach = radius * Math.atan2(depth / 2, radius - 1100);
  const j0 = Math.floor((s - reach) / dz) - 1;
  for (let i = i0; i <= Math.ceil((x + width / 2) / dx) + 1; i++)
    for (let j = j0; j <= Math.ceil((s + reach) / dz) + 1; j++)
      top = Math.max(top, sample(i, j));
  return { x, s, h: top + 55 };
}

/** Local rigid coordinates to continuous wall coordinates, before cutting the map. */
export function local(site: Address, x: number, y: number, z: number): Address {
  const r = radius - site.h - y;
  return {
    x: site.x + x,
    s: site.s + radius * Math.atan2(z, r),
    h: radius - Math.hypot(r, z),
  };
}

/** Corners of the attached frame. No map coordinates or camera in the solver. */
export function corners(site: Address) {
  return Array.from({ length: 8 }, (_, i) =>
    local(
      site,
      ((i & 1 ? 1 : -1) * width) / 2,
      i & 4 ? roof : 0,
      ((i & 2 ? 1 : -1) * depth) / 2,
    ),
  );
}

export function inertial(p: Address, spin: number, scale: number) {
  const a = p.s / radius + spin,
    r = (radius - p.h) * scale;
  return new Vector3(p.x * scale, -r * Math.cos(a), r * Math.sin(a));
}

/** Invert the same arc used for drawing. Solve k(y²+z²-h²) - 2R(y-h)=0
 * without subtracting a distant centre as k tends to zero. Prefer the
 * intersection on the grabbed side when looking through both walls.
 */
export function onShell(ray: Ray, flat: number, h: number, near: number) {
  const k = 1 - flat,
    o = ray.origin,
    d = ray.direction;
  const a = k * (d.y * d.y + d.z * d.z);
  const b = k * (o.y * d.y + o.z * d.z) - radius * d.y;
  const c = k * (o.y * o.y + o.z * o.z - h * h) - 2 * radius * (o.y - h);
  const det = b * b - a * c;
  if (det < 0) return;
  const q = -b - Math.sign(b || 1) * Math.sqrt(det);
  let best: { x: number; s: number; distance: number } | undefined;
  for (const distance of [c / q, q / a]) {
    if (!Number.isFinite(distance) || distance <= 0) continue;
    const { x, y, z } = ray.at(distance, new Vector3());
    const s = k ? (radius * Math.atan2(k * z, radius - k * y)) / k : z;
    if (Math.abs(s) > halfWrap + 1e-5) continue;
    if (!best || Math.abs(distance - near) < Math.abs(best.distance - near))
      best = { x, s, distance };
  }
  return best;
}
