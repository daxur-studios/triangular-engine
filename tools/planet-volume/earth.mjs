import { LodSelector, cubePoint, groundFrame } from '../../dist/triangular-engine/fesm2022/triangular-engine-lod-surface-core.mjs';
import { editedTerrainField } from '../../dist/triangular-engine/fesm2022/triangular-engine-terrain-core.mjs';
import { landform } from './landscape.mjs';

export const R = 6371000;
export const cells = 8, layers = 32, domain = { kind: 'sphere', sizeM: R, warp: 'equal-angle' };
const { sin, cos, min, max, abs, round, sqrt, fround } = Math;
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const clamp = t => min(1, max(0, t));
export const regions = [[0,0,1],[1,0,1],[0,1,0],[1,1,1],[1,0,0],[0,-1,0],[-1,0,0],[0,0,-1]]
  .map(p => groundFrame('sphere', p));
export function eye(site, x, y, h) {
  const { up, east, north } = regions[site];
  return up.map((v, k) => v * (R + h) + east[k] * x + north[k] * y);
}
export const tunnel = { mode: 'cut', fromM: eye(1, -76, 0, 27), toM: eye(1, 76, 0, 27), radiusM: 15 };

// Only this trial's horizontal bore. Outside its projected box plus a
// 128 m margin even the most negative shell sample cannot change under max().
// Each equal-angle slope varies by <= pi/(2*2^level) from the centre.
// Normalizing on a cube face is non-expansive. Include all shell radii.
export function nearBore({root,level,i,j}) {
  if (level<=14) return false;
  const n=2**level, d=cubePoint(root,(i+0.5)/n,(j+0.5)/n,domain.warp);
  const scale=(R-1600)/Math.hypot(...d);
  const margin=128+tunnel.radiusM+(R+1600)*Math.SQRT2*Math.PI/(2*n);
  return abs(dot(d,regions[1].east)*scale)<=76+margin && abs(dot(d,regions[1].north)*scale)<=margin;
}

// Use the engine's balanced selection across all six faces. The selector's
// 16-cell screen estimate is halved here for eight-cell experimental tiles.
export function selector(reuse=false) {
  const tree = new LodSelector({ domain, patchCells: 16, mode: 'distance', fixedLevel: 0,
    cellPixels: 24, leafCap: 768, heightBoundM: 0, hysteresis: 0.12, cull: false });
  // Keep only the last cover. Node slots can be recycled as the eye moves.
  let previous = new Map();
  const rims = [9,3,12,6];
  return camera => {
    const altitude = Math.hypot(...camera) - R;
    tree.select({ camera, pixelAngle: 0.00136 / (1 + 3*clamp(altitude/5000000)), frustum: new Float64Array(12) });
    const corners = new Map(), current = new Map();
    const leaves = Array.from(tree.leaves.subarray(0, tree.stats.leaves), (id, k) => {
      const root = tree.root[id], level = tree.level[id], i = tree.i[id], j = tree.j[id], mask = tree.masks[k];
      let entry = reuse && previous.get(id);
      if (!entry || entry.root!==root || entry.level!==level || entry.i!==i || entry.j!==j || entry.mask!==mask) {
        const ids = rims.map((_,n) =>
          cubePoint(root, (i+(n&1))/2**level, (j+(n>>1))/2**level, 'none').join('/'));
        entry = { root, level, i, j, mask, ids };
      }
      for (let n=0;n<4;n++) {
        const key=entry.ids[n];
        corners.set(key, min(corners.get(key) ?? 30, level - Number(!!(rims[n] & mask))));
      }
      if (reuse) current.set(id,entry);
      return entry;
    });
    previous=current;
    // A diagonal neighbour can be coarser than both edge neighbours.
    return leaves.map(entry => {
      const {root,level,i,j,mask,ids, tile} = entry;
      if (tile && ids.every((id,k)=>corners.get(id)===tile.levels[k])) return tile;
      const levels = ids.map(id => corners.get(id));
      return entry.tile = { root, level, i, j, mask, levels, key: [root,level,i,j,mask,...levels].join('/') };
    });
  };
}

// Each region repeats a motif in a tangent chart. Fade before chart borders.
// Radial layers follow long-wavelength relief, including far from the stops.
export function profile(direction, detail) {
  let best = -2, second = -2, site;
  for (let i = 0; i < regions.length; i++) {
    const score = dot(direction, regions[i].up);
    if (score > best) { second = best; best = score; site = i; }
    else second = max(second, score);
  }
  const s = regions[site], x = dot(direction, s.east) * R, y = dot(direction, s.north) * R;
  const a = round(x / 320), b = round(y / 320), u = x - 320 * a, v = y - 320 * b;
  const type = (([0,3,5,1,4,2,6,3][site] + a + 3 * b) % 7 + 7) % 7;
  const fade = clamp((best - second) * 20);
  const w = detail * fade * clamp((106 - sqrt(u*u + v*v)) / 21);
  const base = fade * (1250*sin(x/22000)*sin(y/36000) + 215*sin(x/1600)*sin(y/1800)
    + detail*22*sin(x/91)*sin(y/112));
  const rough = detail*(1.4*sin(x/9 + y/12)*cos(y/7 - x/13) + 0.6*sin(y/5));
  return { base, value(h) {
    const flat = h - 2.5 + rough;
    return w ? flat + w * (landform(type, u, v, h, rough) - flat) : flat;
  }};
}

// Prototype: march tetrahedra through a conforming set of triangular prisms.
// A fine rim omits its odd columns. Both tiles then see the SAME radial faces,
// even when one column has several crossings (floor, ceiling and roof).
export function generate(tile, edits = []) {
  const { root, i, j, level, mask } = tile;
  const side = cells + 1, count = side * side * (layers+1);
  const points = [], values = new Float64Array(count);
  function column(x, y) {
    const index = (x + y * side) * (layers+1);
    if (points[index]) return index;
    const d = cubePoint(root, (i+x/cells)/2**level, (j+y/cells)/2**level, domain.warp);
    const scale = 1/sqrt(dot(d,d));
    for (let k = 0; k < 3; k++) d[k] *= scale;
    const xEdge = x===0 || x===cells, yEdge = y===0 || y===cells;
    const edge = (x===0 ? 8 : x===cells ? 2 : 0) | (y===0 ? 1 : y===cells ? 4 : 0);
    const lod = xEdge && yEdge ? tile.levels[Number(x>0)+2*Number(y>0)] : level-Number(!!(mask&edge));
    const detail = clamp((lod-14)/2);
    const { base, value } = profile(d, detail);
    let sample;
    const edited = edits.length && detail && editedTerrainField(() => sample, edits);
    // Flat columns cross only layer six. Their other points may still be
    // needed by neighbouring detailed columns at a transition.
    for (let k = 0; k <= (level<=14 ? 1 : layers); k++) {
      const h = -24.25 + 4*(level<=14 ? k+6 : k), r = R + base + h;
      const p = points[index+k] = [d[0]*r, d[1]*r, d[2]*r];
      sample = value(h);
      const v = edited ? sample + detail*(edited(...p)-sample) : sample;
      if (!Number.isFinite(v) || (!k && v >= 0) || (k === layers && v < 0)) throw Error('Open shell');
      values[index+k] = abs(v) < 1e-6 ? 1e-6 : v;
    }
    return index;
  }
  const cache = new Map(), high = [], low = [], indices = [];
  function cross(a,b) {
    // Always interpolate solid to air, even on another face.
    const key = a*count+b;
    if (cache.has(key)) return cache.get(key);
    const t = values[a] / (values[a]-values[b]), id = high.length/3;
    for (let k = 0; k < 3; k++) {
      const x = points[a][k] + (points[b][k]-points[a][k])*t;
      high.push(fround(x));
      low.push(x-fround(x));
    }
    cache.set(key,id);
    return id;
  }
  function tetra(a,b,c,d) {
    const solid = [], air = [];
    for (const id of [a,b,c,d]) (values[id] < 0 ? solid : air).push(id);
    if (!solid.length || !air.length) return;
    const [s,t,u] = solid, [p,q,r] = air;
    const x = cross(s,p), y = q === undefined ? cross(t,p) : cross(s,q);
    const z = r !== undefined ? cross(s,r) : u !== undefined ? cross(u,p) : cross(t,q);
    // Orient with the vector from solid to air. Use doubles before rounding.
    const diff = (i,j,k) => high[i*3+k]-high[j*3+k]+(low[i*3+k]-low[j*3+k]);
    const ax = diff(y,x,0), ay = diff(y,x,1), az = diff(y,x,2);
    const bx = diff(z,x,0), by = diff(z,x,1), bz = diff(z,x,2);
    const inside = points[s], outside = points[p];
    const flip = (ay*bz-az*by)*(outside[0]-inside[0]) + (az*bx-ax*bz)*(outside[1]-inside[1])
      + (ax*by-ay*bx)*(outside[2]-inside[2]) < 0;
    if (flip) indices.push(x,z,y);
    else indices.push(x,y,z);
    if (solid.length === 2) {
      const w = cross(t,p);
      if (flip) indices.push(x,w,z);
      else indices.push(x,z,w);
    }
  }
  function prism(cols) {
    // Lexicographic body-space order fixes the diagonal of every radial quad
    // independent of face rotations, triangle winding and generation order.
    const order = level<=14 ? 0 : 6;
    cols.sort((a,b) => points[a+order][0]-points[b+order][0] || points[a+order][1]-points[b+order][1] || points[a+order][2]-points[b+order][2]);
    let [a,b,c] = cols;
    for (let k=0; k<(level<=14 ? 1 : layers); k++,a++,b++,c++) {
      const sign = values[a]<0;
      if ((values[b]<0)===sign && (values[c]<0)===sign && (values[a+1]<0)===sign
        && (values[b+1]<0)===sign && (values[c+1]<0)===sign) continue;
      tetra(a,b,c,c+1);
      tetra(a,b,b+1,c+1);
      tetra(a,a+1,b+1,c+1);
    }
  }
  for (let x=0; x<cells; x+=2) for (let y=0; y<cells; y+=2) {
    const rim = [column(x,y)];
    if (!(y===0 && (mask&1))) rim.push(column(x+1,y));
    rim.push(column(x+2,y));
    if (!(x+2===cells && (mask&2))) rim.push(column(x+2,y+1));
    rim.push(column(x+2,y+2));
    if (!(y+2===cells && (mask&4))) rim.push(column(x+1,y+2));
    rim.push(column(x,y+2));
    if (!(x===0 && (mask&8))) rim.push(column(x,y+1));
    const mid = column(x+1,y+1);
    rim.forEach((a,n) => prism([mid,a,rim[(n+1)%rim.length]]));
  }
  return { high: new Float32Array(high), low: new Float32Array(low), indices: new Uint32Array(indices) };
}
