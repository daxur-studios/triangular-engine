import { IcosahedronGeometry, PerspectiveCamera, Vector3 } from 'three';
import { buildDualCells, computeConvexHull3, type IPlanetGraphCore } from 'triangular-engine/worldgen';
import { createMorphMap, morphExtents, LodSelector, type LodTerrainBody } from 'triangular-engine/lod-surface/core';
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

/** Draw the sea on the very same triangles as the ground. Even a perfectly
 * flat sea bed can poke through coarser water chords. Matching the pixel
 * target alone leaves two independent hysteresis histories.
 *
 * Both bodies select from the same camera with stretch disabled. The second
 * select reuses the first view. Include zero in the bounds or the seabed
 * could leave the frustum before the water above it. */
export function shareShoreline(land: LodTerrainBody, sea: LodTerrainBody) {
  land.setMorphMetric(false);
  sea.setMorphMetric(false);
  // Save only the settings for the optional clipmap experiment. Keeping
  // both inactive node pools alive here would roughly triple selector memory.
  const settings = land.selector.settings;
  const seaSettings = sea.selector.settings;
  if (seaSettings.leafCap < settings.leafCap || seaSettings.patchCells !== settings.patchCells) {
    throw new Error('The sea mesh must fit the terrain patches');
  }
  const ranges = settings.heightRanges;
  const shared = new LodSelector({
    ...settings,
    heightRanges: ranges && {
      nodeRange(root, level, i, j, out) {
        ranges.nodeRange(root, level, i, j, out);
        out[0] = Math.min(0, out[0]);
        out[1] = Math.max(0, out[1]);
      },
    },
  });
  land.selector = sea.selector = shared;
  // At exact equality the ocean owns the pixel unless the ice mask discards it.
  const seaMesh = sea.surface.mesh;
  const order = seaMesh.renderOrder;
  seaMesh.renderOrder = land.surface.mesh.renderOrder + 1;
  return () => {
    // A quality change can already have installed a new selector on either body.
    if (land.selector === shared) land.selector = new LodSelector(settings);
    if (sea.selector === shared) sea.selector = new LodSelector(seaSettings);
    seaMesh.renderOrder = order;
  };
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
