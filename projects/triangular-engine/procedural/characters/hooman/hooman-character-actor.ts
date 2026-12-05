/**
 * High-level Hooman Character Actor — the promoted V2 "clay-lock" capsule human rig
 * (orange pigtails, shaggy) from the Character Studio, as one reusable scene object.
 *
 * Composes:
 * - Rubber-hose standing spacesuit body with collar socket, prop sockets and jetpack
 * - Clay-lock head (ellipsoid face, seeded appearance, swappable hair styles, facial hair)
 * - `FacialAnimationController` face projection (blink, awe, mouth shader)
 *
 * Hair/suit variants are presets on one rig — pass a `preset` (e.g. `'orange-pigtails'`
 * or `'shaggy'`) or restyle at runtime via `setHair`.
 */

import { type Group } from 'three';
import { FacialAnimationController } from 'triangular-engine/characters';
import {
  buildHoomanBody,
  type HoomanWalkPose,
} from './hooman-body';
import { buildHoomanHead } from './hooman-head';
import { DEFAULT_BOB_SHAPE, type BobShape } from './hooman-bob-hair';
import { DEFAULT_STACHE_SHAPE } from './hooman-stache-shapes';
import { type CapsuleHairStyle } from './hooman-hair';
import type { CapsuleSpacesuitPreset } from './hooman-suit-presets';
import type { CapsuleHumanPose, RigMeasurements } from './hooman-pose-types';

export interface HoomanCharacterActorOptions {
  /** Suit/body styling preset; also seeds the default hair style. */
  readonly preset?: CapsuleSpacesuitPreset;
  /** Appearance seed for the head (undefined = the concept-fit default look). */
  readonly seed?: number;
  /** Build the hair kit; `false` gives a bare scalp for gear previews. */
  readonly hair?: boolean;
  /** Attach the jetpack pack; defaults to on. */
  readonly jetpack?: boolean;
  readonly facialController?: FacialAnimationController;
  readonly autoBlink?: boolean;
}

export class HoomanCharacterActor {
  readonly root: Group;
  readonly head: Group;
  readonly facialController: FacialAnimationController;
  readonly preset: CapsuleSpacesuitPreset;

  private readonly bodyResult: ReturnType<typeof buildHoomanBody>;
  private readonly headResult: ReturnType<typeof buildHoomanHead>;

  constructor(options: HoomanCharacterActorOptions = {}) {
    this.preset = options.preset ?? 'orange-pigtails';
    this.facialController =
      options.facialController ??
      new FacialAnimationController({
        autoBlink: options.autoBlink ?? true,
      });

    this.bodyResult = buildHoomanBody(this.preset);
    this.headResult = buildHoomanHead(this.facialController, options.seed, options.hair ?? true, this.preset);

    if (this.preset === 'shaggy') {
      this.facialController.setFaceChannel('mouth.smile', .65, 0);
      this.facialController.setFaceChannel('mouth.widen', .35, 0);
      this.facialController.setFaceChannel('mouth.jawOpen', .095, 0);
    }

    this.bodyResult.headSocket.add(this.headResult.head);
    if (options.jetpack === false) this.bodyResult.setJetpack(false);

    this.root = this.bodyResult.root;
    this.root.name = `hooman-character-actor-${this.preset}`;
    this.head = this.headResult.head;
  }

  /** Silhouette measurements consumed by locomotion plugins. */
  get measurements(): RigMeasurements {
    return this.bodyResult.measurements;
  }

  /** Head skin hex (e.g. for matching prop/scarf colours). */
  get skinTone(): string {
    return this.headResult.skinTone;
  }

  get leftPropSocket(): Group {
    return this.bodyResult.leftPropSocket;
  }

  get rightPropSocket(): Group {
    return this.bodyResult.rightPropSocket;
  }

  /** Apply a full-body pose (walk, wave, float…); `undefined` restores the rest silhouette. */
  setPose(pose?: CapsuleHumanPose): void {
    this.bodyResult.setPose(pose);
  }

  /** Convenience for sandbox-style gait poses (forward/lift per foot). */
  setWalkPose(pose?: HoomanWalkPose): void {
    this.bodyResult.setWalkPose(pose);
  }

  setJetpack(equipped: boolean): void {
    this.bodyResult.setJetpack(equipped);
  }

  setAwe(active: boolean): void {
    this.headResult.setAwe(active);
  }

  setHair(
    style: CapsuleHairStyle,
    length: number,
    shape = DEFAULT_STACHE_SHAPE,
    withMustache = true,
    withShortBeard = false,
    naturalColor?: number,
    bobShape: BobShape = DEFAULT_BOB_SHAPE,
  ): void {
    // An omitted colour keeps the rig's default (palette hair for pigtails, workshop colours otherwise).
    this.headResult.setHair(style, length, shape, withMustache, withShortBeard, naturalColor as number, bobShape);
  }

  setPigtailLag(pitch: number, roll: number): void {
    this.headResult.setPigtailLag(pitch, roll);
  }

  /** Step facial animation (blink, awe, mouth shader). Call once per frame. */
  update(deltaSeconds: number): void {
    this.headResult.update(deltaSeconds);
  }

  dispose(): void {
    this.headResult.dispose();
    this.bodyResult.dispose();
  }
}
