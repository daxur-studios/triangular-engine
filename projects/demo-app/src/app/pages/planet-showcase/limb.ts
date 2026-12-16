import { BackSide, Mesh, SphereGeometry, Vector3 } from 'three';
import {
  cameraPosition,
  color,
  dot,
  float,
  length,
  mix,
  normalize,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { RADIUS } from './inlet';

/** Stylised sky behind the terrain. Distance of the view ray from the limb controls the blue falloff. */
export function makeLimb(sun: Vector3, liveSun?: import('./world-sun').WorldSun) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, transparent: true });
  const ray = normalize(positionWorld.sub(cameraPosition));
  const nearest = cameraPosition.add(ray.mul(dot(cameraPosition, ray).negate().max(0)));
  const up = normalize(nearest);
  const elevation = liveSun?.elevation(up) ?? dot(up, vec3(sun.normalize()));
  const daylight = smoothstep(-0.24, 0.38, elevation);
  const height = length(nearest).sub(RADIUS).max(0);
  const horizon = float(1).sub(smoothstep(0, 43000, height));
  const overhead = smoothstep(0, 0.55, dot(ray, up));
  const rim = float(1)
    .sub(smoothstep(0, 21000, height))
    .mul(float(1).sub(overhead));
  const sky = mix(color('#172949'), mix(color('#649fdc'), color('#285ba1'), overhead), daylight);
  const air = mix(sky, color('#d6edff'), rim.mul(daylight).mul(0.61));
  const twilight = float(1).sub(smoothstep(0, 0.24, elevation.abs()));
  const sunset = mix(color('#ce5350'), color('#ffbe71'), rim);
  material.colorNode = mix(air, sunset, twilight.mul(horizon).mul(0.91));
  material.opacityNode = horizon.mul(horizon).mul(0.88);
  if (liveSun) {
    const sky = liveSun.rim(elevation, height, dot(ray, liveSun.direction), dot(ray, up));
    const phase = dot(ray, liveSun.direction).clamp(0, 1);
    const disc = smoothstep(0.99994, 0.999975, phase).mul(4).add(phase.pow(850).mul(0.42));
    material.colorNode = sky.color.add(vec3(1, 0.72, 0.41).mul(disc).mul(liveSun.cycle));
    material.opacityNode = sky.opacity.mul(float(1).sub(smoothstep(35000, 51000, height)));
  }
  const mesh = new Mesh(new SphereGeometry(RADIUS + 52000, 128, 64), material);
  mesh.renderOrder = -1;
  return mesh;
}
