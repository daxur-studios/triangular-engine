import {
  Bone,
  BufferGeometry,
  CubicBezierCurve3,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import {
  type CapsuleCatGaitMode,
  type CapsuleCatLocomotionSample,
} from 'triangular-engine/characters';
import {
  CapsuleCatLegMesh,
  capsuleCatLegSkinWeights,
} from './capsule-cat-leg-mesh';

const TAIL_SAMPLES = 72;
const TAIL_SEGMENTS = 8;
const TAIL_BASE = [0, 0.095, -0.337] as const;
const TAIL_CONTROL_1 = [0, 0.198, -0.666] as const;
const TAIL_CONTROL_2 = [0, 0.582, -0.334] as const;
const TAIL_TIP = [0, 0.531, -0.567] as const;
const ORIGINAL_LEGS = [
  { name: 'front-left', ankle: [-0.178, -0.395, 0.329] as const, hipHeight: 0.265 },
  { name: 'front-right', ankle: [0.178, -0.395, 0.329] as const, hipHeight: 0.265 },
  { name: 'back-left', ankle: [-0.178, -0.395, -0.324] as const, hipHeight: 0.265 },
  { name: 'back-right', ankle: [0.178, -0.395, -0.324] as const, hipHeight: 0.265 },
] as const;

/** Rest positions supplied by the shape generator, in torso-local metres. */
export interface CapsuleSpaceCatBrepAttachments {
  readonly legs: readonly { readonly ankle: readonly [number, number, number]; readonly hipHeight: number }[];
  readonly tail: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
}

export interface CapsuleSpaceCatBrepRig {
  readonly root: Group;
  update(sample: CapsuleCatLocomotionSample, gait: CapsuleCatGaitMode, bodyRadius: number, tailCurl: number): void;
  dispose(): void;
}

/** Adds the study's four leg chains and eight-segment tail rig to its fused BREP body. */
export function buildCapsuleSpaceCatBrepRig(
  geometry: BufferGeometry,
  material: MeshStandardMaterial,
  torsoGroup: Group,
  attachments?: CapsuleSpaceCatBrepAttachments,
): CapsuleSpaceCatBrepRig {
  const legRest = ORIGINAL_LEGS.map((leg, index) => ({ ...leg, ...attachments?.legs[index] }));
  const tailRest = attachments?.tail ?? [TAIL_BASE, TAIL_CONTROL_1, TAIL_CONTROL_2, TAIL_TIP];
  const rearOffset = tailRest[0][2] - TAIL_BASE[2];
  const root = new Group();
  root.name = 'capsule-space-cat-fused-brep-rig';
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = 'space-cat-fused-legs-and-tail';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);

  const torsoBone = new Bone();
  torsoBone.name = 'torso';
  mesh.add(torsoBone);
  const bones = [torsoBone];
  const chains: CapsuleCatLegMesh[] = [];
  const legMatrix = new Matrix4();
  const shoulder = new Vector3();
  const knee = new Vector3();
  const ankle = new Vector3();
  for (const rest of legRest) {
    const chain = new CapsuleCatLegMesh({
      geometry: new BufferGeometry().setAttribute('position', new Float32BufferAttribute([], 3)),
      material,
      rest,
      name: `space-cat-fused-${rest.name}-rig`,
    });
    const [hip] = chain.mesh.skeleton.bones;
    hip.position.add(new Vector3(...rest.ankle));
    mesh.add(hip);
    bones.push(...chain.mesh.skeleton.bones);
    chains.push(chain);
    chain.mesh.skeleton.dispose();
  }

  const tailCurveRest = new CubicBezierCurve3(
    new Vector3(...tailRest[0]),
    new Vector3(...tailRest[1]),
    new Vector3(...tailRest[2]),
    new Vector3(...tailRest[3]),
  );
  const tailSamples = Array.from({ length: TAIL_SAMPLES + 1 }, (_, index) =>
    tailCurveRest.getPoint(index / TAIL_SAMPLES),
  );
  const firstTailBone = bones.length;
  const tailBones: Bone[] = [];
  const previousCenter = new Vector3();
  const center = new Vector3();
  for (let index = 0; index <= TAIL_SEGMENTS; index += 1) {
    const bone = new Bone();
    bone.name = `tail-${index}`;
    tailCurveRest.getPoint(index / TAIL_SEGMENTS, center);
    bone.position.copy(center).sub(previousCenter);
    (tailBones[index - 1] ?? mesh).add(bone);
    bones.push(bone);
    tailBones.push(bone);
    previousCenter.copy(center);
  }

  const weightGeometry = new BufferGeometry().setAttribute(
    'position',
    geometry.getAttribute('position').clone(),
  );
  weightGeometry.translate(0, -ORIGINAL_LEGS[0].ankle[1], 0);
  const legWeights = capsuleCatLegSkinWeights(weightGeometry, ORIGINAL_LEGS[0]).weights;
  weightGeometry.dispose();

  const positions = geometry.getAttribute('position');
  const skinIndex = new Uint16BufferAttribute(positions.count * 4, 4);
  const skinWeight = new Float32BufferAttribute(positions.count * 4, 4);
  const point = new Vector3();
  for (let index = 0; index < positions.count; index += 1) {
    point.fromBufferAttribute(positions, index);
    const { x, y, z } = point;
    if (z < -0.37 + rearOffset && y > 0.07 && Math.abs(x) < 0.12) {
      let nearest = 0;
      let distance = Infinity;
      let weightedSample = 0;
      let totalWeight = 0;
      tailSamples.forEach((sample, sampleIndex) => {
        const candidate = sample.distanceToSquared(point);
        if (candidate < distance) {
          nearest = sampleIndex;
          distance = candidate;
        }
        const weight = Math.exp(-candidate / (2 * 0.04 ** 2));
        weightedSample += sampleIndex * weight;
        totalWeight += weight;
      });
      const t = (totalWeight > 0 ? weightedSample / totalWeight : nearest) / TAIL_SAMPLES;
      const segment = Math.min(TAIL_SEGMENTS - 1, Math.floor(t * TAIL_SEGMENTS));
      const next = t * TAIL_SEGMENTS - segment;
      const radius = Math.sqrt(distance);
      const blend = MathUtils.smoothstep(t, 0.23, 0.48) * (1 - MathUtils.smoothstep(radius, 0.072, 0.12));
      skinIndex.setXYZW(index, firstTailBone + segment, firstTailBone + segment + 1, 0, 0);
      skinWeight.setXYZW(index, (1 - next) * blend, next * blend, 1 - blend, 0);
      continue;
    }

    const legIndex = (z > 0 ? 0 : 2) + (x > 0 ? 1 : 0);
    const [legX, , legZ] = legRest[legIndex].ankle;
    const distance = Math.hypot(x - legX, z - legZ);
    const front = legIndex < 2;
    const alongLeg = 1 - MathUtils.smoothstep(y, front ? -0.255 : -0.325, front ? -0.178 : -0.165);
    const nearLeg = 1 - MathUtils.smoothstep(distance, front ? 0.112 : 0.095, front ? 0.15 : 0.185);
    const blend = alongLeg * nearLeg;
    const firstBone = 1 + legIndex * 3;
    skinIndex.setXYZW(index, firstBone, firstBone + 1, firstBone + 2, 0);
    skinWeight.setXYZW(
      index,
      legWeights[index * 4] * blend,
      legWeights[index * 4 + 1] * blend,
      legWeights[index * 4 + 2] * blend,
      1 - blend,
    );
  }
  geometry.setAttribute('skinIndex', skinIndex);
  geometry.setAttribute('skinWeight', skinWeight);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones), new Matrix4());
  torsoGroup.add(root);

  const tailRestTangents = tailBones.map((_, index) => tailCurveRest.getTangent(index / TAIL_SEGMENTS));
  const tailCurve = new CubicBezierCurve3(new Vector3(), new Vector3(), new Vector3(), new Vector3());
  const controls = [tailCurve.v0, tailCurve.v1, tailCurve.v2, tailCurve.v3];
  const tangent = new Vector3();
  const rotation = new Quaternion();
  const inverseParentRotation = new Quaternion();
  const tailPoseVectors = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const socketOffset = new Vector3();
  const priorCenter = new Vector3();

  return {
    root,
    update(sample, gait, bodyRadius, tailCurl) {
      const parent = root.parent;
      if (!parent) return;
      parent.updateMatrix();
      legMatrix.copy(parent.matrix).invert();
      const legSamples = [sample.frontLeft, sample.frontRight, sample.backLeft, sample.backRight];
      const pawPitches = [
        sample.frontLeftPawPitch,
        sample.frontRightPawPitch,
        sample.backLeftPawPitch,
        sample.backRightPawPitch,
      ];
      legRest.forEach((rest, index) => {
        const solution = legSamples[index];
        const front = index < 2;
        const zOffset = front ? 0.112 : -0.104;
        const ankleOffset = front ? 0.183 : -0.168;
        socketOffset.set(0, 0.006, zOffset).applyQuaternion(torsoGroup.quaternion);
        shoulder.set(solution.p0.x, solution.p0.y, solution.p0.z).add(socketOffset);
        ankle.set(solution.p2.x * 1.06, solution.p2.y + 0.023, solution.p2.z + ankleOffset);
        const original = ORIGINAL_LEGS[index].ankle;
        const dx = rest.ankle[0] - original[0];
        const dz = rest.ankle[2] - original[2];
        knee.copy(shoulder).lerp(ankle, 0.5);
        knee.z += front ? -0.0165 : 0.025;
        shoulder.applyMatrix4(legMatrix);
        knee.applyMatrix4(legMatrix);
        ankle.applyMatrix4(legMatrix);
        for (const joint of [shoulder, knee, ankle]) {
          joint.x += dx;
          joint.z += dz;
        }
        chains[index].pose(shoulder, knee, ankle, pawPitches[index]);
      });

      const swing = sample.tail;
      const tipLift = swing.tip.y - bodyRadius * (1.78 + tailCurl * 0.6);
      const streaming = gait === 'bound_run' ? -0.035 : 0;
      tailPoseVectors[0].set(swing.base.x, tailRest[0][1], tailRest[0][2]);
      tailPoseVectors[1].set(swing.control1.x * 1.15, tailRest[1][1] + tipLift * 0.3, tailRest[1][2]);
      tailPoseVectors[2].set(swing.control2.x * 1.3, tailRest[2][1] + tipLift * 0.7, tailRest[2][2] + streaming);
      tailPoseVectors[3].set(swing.tip.x * 1.3, tailRest[3][1] + tipLift, tailRest[3][2] + streaming);
      controls.forEach((control, index) => control.copy(tailPoseVectors[index]));

      priorCenter.set(0, 0, 0);
      inverseParentRotation.identity();
      tailBones.forEach((bone, index) => {
        const t = index / TAIL_SEGMENTS;
        tailCurve.getPoint(t, center);
        tailCurve.getTangent(t, tangent);
        rotation.setFromUnitVectors(tailRestTangents[index], tangent);
        bone.position.copy(center).sub(priorCenter).applyQuaternion(inverseParentRotation);
        bone.quaternion.multiplyQuaternions(inverseParentRotation, rotation);
        priorCenter.copy(center);
        inverseParentRotation.copy(rotation).invert();
      });
    },
    dispose() {
      mesh.skeleton.dispose();
      for (const chain of chains) chain.dispose();
      geometry.dispose();
    },
  };
}
