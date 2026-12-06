import { BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, SkinnedMesh } from 'three';
import { buildCapsuleSpaceCatBrepRig } from './capsule-space-cat-brep-rig';

describe('BREP cat attachment points', () => {
  it('places leg and tail bones on the supplied shape and assigns the moved paw to its leg', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-.21, -.395, -.524], 3));
    const parent = new Group();
    const material = new MeshStandardMaterial();
    const rig = buildCapsuleSpaceCatBrepRig(geometry, material, parent, {
      legs: [
        { ankle: [-.21, -.395, .329], hipHeight: .265 },
        { ankle: [.21, -.395, .329], hipHeight: .265 },
        { ankle: [-.21, -.395, -.524], hipHeight: .265 },
        { ankle: [.21, -.395, -.524], hipHeight: .265 },
      ],
      tail: [[0, .095, -.537], [0, .198, -.866], [0, .582, -.534], [0, .531, -.767]],
    });
    const mesh = rig.root.children[0] as SkinnedMesh;
    expect(mesh.skeleton.bones[7].position.x).toBeCloseTo(-.21);
    expect(mesh.skeleton.bones[7].position.z).toBeCloseTo(-.524);
    expect(mesh.skeleton.bones[13].position.z).toBeCloseTo(-.537);
    expect(geometry.getAttribute('skinIndex').getX(0)).toBe(7);
    expect(geometry.getAttribute('skinWeight').getZ(0)).toBeGreaterThan(.9);
    rig.dispose();
    material.dispose();
  });
});
