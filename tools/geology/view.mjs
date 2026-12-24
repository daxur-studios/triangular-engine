// CPU pictures of a height function, for judging shapes without any game renderer, level of detail or material.
import sharp from 'sharp';

const add = (a, b, s = 1) => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (a) => { const k = 1 / Math.sqrt(dot(a, a)); return { x: a.x * k, y: a.y * k, z: a.z * k }; };
export const tangents = (g) => {
  const east = unit(cross(Math.abs(g.y) < 0.95 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }, g));
  return { east, north: cross(g, east) };
};
/** Direction reached from `g` after `angle` radians at a compass bearing (0 north, clockwise). */
export const travel = (g, bearing, angle) => {
  const { east, north } = tangents(g);
  return unit(add(add({ x: g.x * Math.cos(angle), y: g.y * Math.cos(angle), z: g.z * Math.cos(angle) }, east, Math.sin(bearing) * Math.sin(angle)), north, Math.cos(bearing) * Math.sin(angle)));
};

/** Dusty airless ground: a blend of lunar (Lommel-Seeliger) and Lambert reflection. */
function shade(albedo, n, sun, eye) {
  const mu0 = dot(n, sun);
  if (mu0 <= 0) return 0;
  const mu = Math.max(0.02, dot(n, eye));
  return albedo * (0.65 * 2 * mu0 / (mu0 + mu) + 0.35 * mu0);
}
const tone = (v, exposure) => Math.round(255 * Math.min(1, Math.max(0, 1 - Math.exp(-v * exposure))) ** (1 / 2.2));

/**
 * @param ground  (direction, footprintM, out) => writes out.elevationM and out.albedo
 * @param camera  { at, altitudeM, bearing, pitch (down is negative), fov (vertical, radians) }, optionally
 *   baseM (ground height below the camera), far (draw as a distant globe) and rows (detail with distance)
 */
export function renderView(ground, radiusM, camera, sun, width, height, exposure = 4.2) {
  const pixels = Buffer.alloc(width * height);
  const out = { elevationM: 0, albedo: 0 };
  const start = performance.now();
  const { at, altitudeM, bearing, pitch, fov } = camera;
  let samples = 0;
  const heightAt = (d, f) => { samples++; ground(d, f, out); return out.elevationM; };
  const base = camera.baseM ?? heightAt(at, Math.max(0.2, altitudeM * 0.002));
  const eye = { x: at.x * (radiusM + base + altitudeM), y: at.y * (radiusM + base + altitudeM), z: at.z * (radiusM + base + altitudeM) };
  const { east, north } = tangents(at);
  const ahead = unit(add({ x: east.x * Math.sin(bearing), y: east.y * Math.sin(bearing), z: east.z * Math.sin(bearing) }, north, Math.cos(bearing)));
  const forward = unit(add({ x: ahead.x * Math.cos(pitch), y: ahead.y * Math.cos(pitch), z: ahead.z * Math.cos(pitch) }, at, Math.sin(pitch)));
  const right = unit(cross(forward, at)).x === undefined ? east : unit(cross(forward, Math.abs(pitch) > 1.55 ? ahead : at));
  const up = cross(right, forward);
  const focal = height / 2 / Math.tan(fov / 2);

  if (camera.far ?? altitudeM > radiusM * 0.25) {
    // From far away relief barely shifts the outline, so shade the datum sphere per pixel with true surface normals.
    const c = dot(eye, eye) - radiusM * radiusM;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const ray = unit(add(add(forward, right, (i + 0.5 - width / 2) / focal), up, (height / 2 - j - 0.5) / focal));
      const b = dot(eye, ray), disc = b * b - c;
      if (disc < 0) continue;
      const distance = -b - Math.sqrt(disc), hit = unit(add(eye, ray, distance));
      const step = Math.max(1, distance / focal), t = tangents(hit), a = step / radiusM;
      const he = heightAt(unit(add(hit, t.east, a)), step), hn = heightAt(unit(add(hit, t.north, a)), step), h0 = heightAt(hit, step);
      const n = unit(add(add(hit, t.east, (h0 - he) / step), t.north, (h0 - hn) / step));
      pixels[j * width + i] = tone(shade(out.albedo, n, sun, { x: -ray.x, y: -ray.y, z: -ray.z }), exposure);
    }
    return { pixels, width, height, samples, ms: performance.now() - start };
  }

  // Near the ground, rasterise a fan of vertices whose spacing grows with distance from the camera.
  const horizon = Math.acos(radiusM / (radiusM + altitudeM + 1500)) + Math.acos(radiusM / (radiusM + 5000));
  const halfWidth = Math.atan((width / 2 / focal) / Math.max(0.2, Math.cos(Math.min(0, pitch) - fov / 2)));
  const full = -pitch - fov / 2 > 1.0 || -pitch + fov / 2 > 1.5;
  const spread = full ? Math.PI : Math.min(Math.PI, halfWidth * 1.15 + 0.5);
  const columns = Math.min(1500, Math.round((2 * spread) * focal * 0.75)), rows = camera.rows ?? 760;
  const nearest = Math.max(0.3, altitudeM * (camera.baseM === undefined ? 1 : 0.5) * (full ? 0.01 : 0.5 / Math.tan(Math.min(1.45, -pitch + fov / 2)))) / radiusM;
  const growth = Math.log(horizon / nearest) / (rows - 1);
  const count = (columns + 1) * rows;
  const px = new Float64Array(count), py = new Float64Array(count), pz = new Float64Array(count);
  const elevation = new Float32Array(count), albedo = new Float32Array(count), light = new Float32Array(count);
  const id = (r, k) => r * (columns + 1) + k;
  for (let r = 0; r < rows; r++) {
    const angle = nearest * Math.exp(growth * r), footprint = angle * radiusM * Math.max(growth, (2 * spread) / columns);
    for (let k = 0; k <= columns; k++) {
      const v = id(r, k), d = travel(at, bearing - spread + (2 * spread * k) / columns, angle);
      const e = heightAt(d, footprint), s = radiusM + e;
      elevation[v] = e; albedo[v] = out.albedo;
      px[v] = d.x * s; py[v] = d.y * s; pz[v] = d.z * s;
    }
  }
  // Shadows: walk from each vertex towards the sun across the same fan.
  const lookup = (x, y, z) => {
    const l = Math.sqrt(x * x + y * y + z * z), e = (x * east.x + y * east.y + z * east.z) / l, n = (x * north.x + y * north.y + z * north.z) / l;
    const angle = Math.asin(Math.min(1, Math.hypot(e, n)));
    const r = Math.log(Math.max(nearest, angle) / nearest) / growth;
    let turn = Math.atan2(e, n) - bearing; turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    const k = ((turn + spread) / (2 * spread)) * columns;
    if (r >= rows - 1 || k < 0 || k >= columns) return -Infinity;
    const r0 = Math.floor(r), k0 = Math.floor(k), fr = r - r0, fk = k - k0, v = id(r0, k0), w = v + columns + 1;
    return (elevation[v] * (1 - fk) + elevation[v + 1] * fk) * (1 - fr) + (elevation[w] * (1 - fk) + elevation[w + 1] * fk) * fr - (l - radiusM);
  };
  for (let r = 0; r < rows; r++) for (let k = 0; k <= columns; k++) {
    const v = id(r, k), a = id(Math.max(0, r - 1), k), b = id(Math.min(rows - 1, r + 1), k), c = id(r, Math.max(0, k - 1)), d = id(r, Math.min(columns, k + 1));
    let n = unit(cross({ x: px[b] - px[a], y: py[b] - py[a], z: pz[b] - pz[a] }, { x: px[d] - px[c], y: py[d] - py[c], z: pz[d] - pz[c] }));
    const p = { x: px[v], y: py[v], z: pz[v] };
    if (dot(n, p) < 0) n = { x: -n.x, y: -n.y, z: -n.z };
    let value = shade(albedo[v], n, sun, unit(add(eye, p, -1)));
    if (value > 0) {
      const cell = nearest * Math.exp(growth * r) * radiusM * growth;
      let clear = 1;
      for (let s = cell * 1.5; s < 40000 && clear > 0; s *= 1.16) {
        const over = lookup(p.x + sun.x * s, p.y + sun.y * s, p.z + sun.z * s);
        clear = Math.min(clear, 1 - over / (s * 0.012 + cell * 0.15));
      }
      value *= Math.max(0, Math.min(1, clear));
    }
    light[v] = value + albedo[v] * 0.006;
  }
  const depth = new Float32Array(width * height).fill(Infinity);
  const sx = new Float64Array(count), sy = new Float64Array(count), sz = new Float64Array(count);
  for (let v = 0; v < count; v++) {
    const q = { x: px[v] - eye.x, y: py[v] - eye.y, z: pz[v] - eye.z };
    sz[v] = dot(q, forward);
    sx[v] = width / 2 + (focal * dot(q, right)) / sz[v]; sy[v] = height / 2 - (focal * dot(q, up)) / sz[v];
  }
  const triangle = (a, b, c) => {
    if (sz[a] <= 0.05 || sz[b] <= 0.05 || sz[c] <= 0.05) return;
    const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]);
    if (Math.abs(area) < 1e-12) return;
    const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c]))), x1 = Math.min(width - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c])));
    const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c]))), y1 = Math.min(height - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const wb = ((x + 0.5 - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (y + 0.5 - sy[a])) / area;
      const wc = ((sx[b] - sx[a]) * (y + 0.5 - sy[a]) - (x + 0.5 - sx[a]) * (sy[b] - sy[a])) / area;
      const wa = 1 - wb - wc;
      if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
      const w = 1 / (wa / sz[a] + wb / sz[b] + wc / sz[c]), o = y * width + x;
      if (w >= depth[o]) continue;
      depth[o] = w;
      pixels[o] = tone(w * ((wa * light[a]) / sz[a] + (wb * light[b]) / sz[b] + (wc * light[c]) / sz[c]), exposure);
    }
  };
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < columns; k++) {
    const a = id(r, k), b = a + 1, c = a + columns + 1, d = c + 1;
    triangle(a, b, c); triangle(b, d, c);
  }
  return { pixels, width, height, samples, ms: performance.now() - start };
}

export const image = ({ pixels, width, height }) => sharp(pixels, { raw: { width, height, channels: 1 } });

/** Lays out labelled pictures in a grid. */
export async function sheet(cells, columns, file) {
  const { width, height } = cells[0].view, bar = 26, rows = Math.ceil(cells.length / columns);
  const layers = [];
  for (const [i, { view, label }] of cells.entries()) {
    const left = (i % columns) * width, top = Math.floor(i / columns) * (height + bar);
    layers.push({ input: await image(view).png().toBuffer(), left, top: top + bar });
    layers.push({ input: Buffer.from(`<svg width="${width}" height="${bar}"><text x="8" y="18" font-family="Arial" font-size="15" fill="#fff">${label}</text></svg>`), left, top });
  }
  await sharp({ create: { width: width * columns, height: rows * (height + bar), channels: 3, background: '#223' } }).composite(layers).webp({ quality: 82 }).toFile(file);
}
