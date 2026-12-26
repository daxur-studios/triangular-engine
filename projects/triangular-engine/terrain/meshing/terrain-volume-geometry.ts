import { BufferAttribute, BufferGeometry } from 'three';
import type { ITerrainVolumeMesh } from 'triangular-engine/terrain/core';

/**
 * Wrap a local replacement without copying or reordering its collision triangles.
 * Place the mesh at the rebased anchor. Keep the arrays attached and immutable
 * while the geometry is live. Dispose the geometry after replacing it.
 */
export function createTerrainVolumeGeometry(
  mesh: Pick<ITerrainVolumeMesh, 'positions' | 'indices'> & { readonly normals?: Float32Array },
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  if (mesh.normals) geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  else geometry.computeVertexNormals();
  return geometry;
}
