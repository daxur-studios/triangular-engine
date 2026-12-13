import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { chooseDemoAngle, DemoSightLines } from './demo-visibility';

describe('demo camera visibility', () => {
  const eye = new Vector3(0, 0, 5);
  const points = [new Vector3(), new Vector3(2, 0, 0)];
  const lines = new DemoSightLines();
  const angles = ['side', 'high', 'reverse'] as const;
  const scenery = new Group();
  const wall = new Mesh(new BoxGeometry(1, 2, 0.5), new MeshBasicMaterial());
  scenery.add(wall);

  beforeEach(() => {
    scenery.visible = wall.visible = wall.material.visible = true;
    scenery.position.set(0, 0, 2);
    wall.scale.x = 1;
    lines.prepare([scenery]);
  });

  it('separates partial and complete cover and refreshes transforms', () => {
    expect(lines.visibility(eye, points)).toBe(0.5);
    wall.scale.x = 5;
    lines.prepare([scenery]);
    expect(lines.visibility(eye, points)).toBe(0);
    expect(lines.visibility(new Vector3(0, 0, -5), points)).toBe(1);
    expect(lines.visibility(eye, [])).toBe(0);
  });

  it('ignores obstructions beyond either end and handles coincident points', () => {
    for (const z of [-1, 6]) {
      scenery.position.z = z;
      lines.prepare([scenery]);
      expect(lines.visibility(eye, points)).toBe(1);
    }
    expect(lines.blocked(eye, eye)).toBeFalse();
  });

  it('excludes invisible parents, meshes and proxy materials', () => {
    for (const item of [scenery, wall, wall.material]) {
      item.visible = false;
      lines.prepare([wall]);
      expect(lines.visibility(eye, points)).toBe(1);
      item.visible = true;
    }
  });

  it('finds a clear angle, holds it on ties and reports total obstruction', () => {
    const pick = chooseDemoAngle(angles, 'side', angle => angle === 'reverse' ? 1 : 0.5);
    expect(pick.angle).toBe('reverse');
    expect(chooseDemoAngle(angles, pick.angle, () => 1).angle).toBe('reverse');
    expect(chooseDemoAngle(angles, 'high', () => 0)).toEqual({ angle: 'high', visibility: 0 });
  });

  it('avoids small changes between partial views but accepts a clear view', () => {
    expect(chooseDemoAngle(angles, 'side', a => a === 'side' ? 0.8 : 0.9).angle).toBe('side');
    expect(chooseDemoAngle(angles, 'side', a => a === 'side' ? 0.9 : 1).angle).toBe('high');
    expect(chooseDemoAngle(angles, undefined, a => a === 'side' ? 0 : 0.6).angle).toBe('high');
  });
});
