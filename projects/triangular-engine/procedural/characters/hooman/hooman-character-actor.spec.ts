import { Box3 } from 'three';
import { HOOMAN_HEAD_ID } from './hooman-head';
import { CAPSULE_SPACESUIT_PRESETS } from './hooman-suit-presets';
import { HoomanCharacterActor } from './hooman-character-actor';

describe('HoomanCharacterActor', () => {
  it('assembles both suit presets with body, head and facial controller', () => {
    for (const { id: preset } of CAPSULE_SPACESUIT_PRESETS) {
      const actor = new HoomanCharacterActor({ preset });

      expect(actor.preset).toBe(preset);
      expect(actor.root.name).toBe(`hooman-character-actor-${preset}`);
      // The clay-lock head is parented inside the body's collar socket hierarchy.
      expect(actor.root.getObjectByName(HOOMAN_HEAD_ID)).toBe(actor.head);

      actor.update(0.016);
      actor.update(0.016);
      actor.dispose();
    }
  });

  it('sizes both presets to sit on the ground (sole min y = 0) and keeps root at origin', () => {
    for (const preset of ['orange-pigtails', 'shaggy'] as const) {
      const actor = new HoomanCharacterActor({ preset });
      actor.root.updateMatrixWorld(true);
      const box = new Box3().setFromObject(actor.root, true);
      expect(box.min.y).toBeCloseTo(0, 5);
      expect(box.min.x).toBeLessThan(0);
      expect(box.max.y).toBeGreaterThan(0);

      actor.dispose();
    }
  });

  it('applies a full-body pose without throwing and restores the rest silhouette', () => {
    const actor = new HoomanCharacterActor({ preset: 'orange-pigtails' });
    actor.setPose({
      torsoOffset: { x: 0, y: 0.05, z: 0 },
      torsoRotation: { pitch: 0.08, yaw: 0, roll: 0 },
      headOffset: { x: 0, y: 0, z: 0 },
      headRotation: { pitch: -0.1, yaw: 0.2, roll: 0 },
      leftFoot: { offset: { x: 0, y: 0.1, z: 0.2 }, rotation: { pitch: 0, yaw: 0, roll: 0 } },
      rightFoot: { offset: { x: 0, y: 0, z: 0 }, rotation: { pitch: 0, yaw: 0, roll: 0 } },
      leftHand: { offset: { x: 0, y: 0, z: -0.15 }, rotation: { pitch: 0, yaw: 0, roll: 0 } },
      rightHand: { offset: { x: 0, y: 0, z: 0.1 }, rotation: { pitch: 0, yaw: 0, roll: 0 } },
    });
    expect(() => actor.update(0.016)).not.toThrow();

    actor.setPose(); // rest pose restore
    actor.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(actor.root, true);
    expect(box.min.y).toBeCloseTo(0, 5);

    actor.dispose();
  });

  it('supports jetpack removal and hair restyling without throwing', () => {
    const actor = new HoomanCharacterActor({ preset: 'shaggy', jetpack: false });
    expect(actor.root.getObjectByName('pigtail-gear')).toBeUndefined();

    expect(() => {
      actor.setHair('pigtails', 1);
      actor.setHair('bob', 1);
      actor.setAwe(true);
      actor.update(0.05);
    }).not.toThrow();

    actor.dispose();
  });
});
