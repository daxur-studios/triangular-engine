import { IcosahedronGeometry, PerspectiveCamera, Vector3 } from 'three';
import { buildDualCells, computeConvexHull3, type IPlanetGraphCore } from 'triangular-engine/worldgen';
import { createMorphMap, morphExtents } from 'triangular-engine/lod-surface/core';
import { RADIUS } from './inlet';

export const regularCount = 1002;

/** One site per vertex of a frequency-ten icosahedron. Keep the engine's
 * spherical Voronoi dual and cell IDs, including the twelve five-way joins. */
export function regularGrid(seed: number): IPlanetGraphCore {
  const sphere = new IcosahedronGeometry(1, 9);
  const vertices = sphere.getAttribute('position');
  const unique = new Map<string, Vector3>();
  for (let i = 0; i < vertices.count; ++i) {
    const point = new Vector3().fromBufferAttribute(vertices, i).normalize();
    const key = point.toArray().map(v => Math.round(v * 1e6)).join(',');
    unique.set(key, point);
  }
  sphere.dispose();
  const sites = [...unique.values()].sort((a,b) => b.y-a.y);
  if (sites.length !== regularCount) throw new Error('Unexpected geodesic site count');
  const { faces } = computeConvexHull3(sites);
  const { neighborsByVertex, cornersByVertex } = buildDualCells(sites.length, faces);
  const cells = sites.map(({x,y,z}, id) => ({
    id, center: {x,y,z}, neighbors: neighborsByVertex[id], corners: cornersByVertex[id],
  }));
  return { seed, cells };
}

export function crossingCentre(p: Vector3) {
  return { lonDeg: Math.atan2(p.x,p.z)*180/Math.PI, latDeg: Math.atan2(p.y,Math.hypot(p.x,p.z))*180/Math.PI };
}

export function wrapLongitude(deg: number) {
  return deg - 360 * Math.floor((deg + 180) / 360);
}

/** Aim down the common centre normal of the globe, bent surface and flat map. */
export function frameAtlas(camera: PerspectiveCamera, projectionCentre: ReturnType<typeof crossingCentre>,
  morph: number, zoom: number) {
  const map = createMorphMap({projectionCentre, morph, projection:'equal-earth'}, RADIUS);
  const { halfWidth, halfHeight } = morphExtents(map);
  camera.fov = 44;
  const tan = Math.tan(camera.fov*Math.PI/360);
  const globe = RADIUS * (Math.hypot(1, 1/(tan*Math.min(1,camera.aspect))) * 1.1 - 1);
  const flat = Math.max(halfHeight, halfWidth/camera.aspect)*1.09/tan;
  const range = (globe + (flat-globe)*morph) / zoom;
  camera.position.fromArray(map.basis.forward).multiplyScalar(map.shift + range);
  camera.up.fromArray(map.basis.up);
  camera.lookAt(0,0,0);
  camera.near = range*0.01;
  camera.far = range + 6*RADIUS;
  camera.updateProjectionMatrix();
  return map;
}
