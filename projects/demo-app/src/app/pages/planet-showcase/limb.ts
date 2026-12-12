import { BackSide, Mesh, SphereGeometry, Vector3 } from 'three';
import { cameraPosition, color, dot, float, length, mix, normalize, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { RADIUS } from './inlet';

/** Stylised sky behind the terrain. Distance of the view ray from the limb controls the blue falloff. */
export function makeLimb(sun: Vector3) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, transparent: true });
  const ray = normalize(positionWorld.sub(cameraPosition));
  const nearest = cameraPosition.add(ray.mul(dot(cameraPosition, ray).negate().max(0)));
  const up = normalize(nearest);
  const elevation = dot(up, vec3(sun.normalize()));
  const daylight = smoothstep(-0.24, 0.38, elevation);
  const height = length(nearest).sub(RADIUS).max(0);
  const horizon = float(1).sub(smoothstep(0, 43000, height));
  const overhead = smoothstep(0, 0.55, dot(ray, up));
  const sky = mix(color('#172949'), mix(color('#88bfea'), color('#285ba1'), overhead), daylight);
  const twilight = float(1).sub(smoothstep(0, 0.24, elevation.abs()));
  material.colorNode = mix(sky, color('#ff945f'), twilight.mul(horizon).mul(0.85));
  material.opacityNode = horizon.mul(horizon).mul(0.88);
  const mesh = new Mesh(new SphereGeometry(RADIUS + 52000, 128, 64), material);
  mesh.renderOrder = -1;
  return mesh;
}
