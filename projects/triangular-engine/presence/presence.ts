/** A place in the game's shared world frame, in the game's own units. Never a screen or render position. */
export type PresencePosition = [x: number, y: number, z: number];
/** A unit quaternion, in Three.js order. */
export type PresenceTurn = [x: number, y: number, z: number, w: number];

export type ParticipantKind = 'human' | 'coded' | 'llm';

/** Someone taking part in the world. People, coded AI and model-driven AI are all described the same way. */
export interface IParticipant {
  readonly id: string;
  readonly name: string;
  /** Any CSS colour. */
  readonly color: string;
  readonly kind: ParticipantKind;
  readonly team?: string;
}

/** A point fixed to a thing, so it stays on the thing when that moves or turns. Fixed to the world when `targetId` is null. */
export interface IPresencePoint {
  readonly targetId: string | null;
  /** In the target's own turned frame, or in the world frame. */
  readonly offset: PresencePosition;
}

/** Where someone looks from and at, so anyone can follow them. */
export interface IPresenceView {
  readonly position: PresencePosition;
  readonly target: PresencePosition;
  /** Which way is up there. Leave out where +Y is always up. */
  readonly up?: PresencePosition;
}

/**
 * What someone is doing right now. Plain data, never saved, and safe to send often or lose.
 * Seeing it changes nothing: a change to the world is a separate request that the game checks.
 */
export interface IPresence<Holding = unknown> {
  /** A few words for a list of people, such as "Placing a runway". */
  readonly activity: string;
  readonly point: IPresencePoint | null;
  readonly view: IPresenceView | null;
  /** What they are about to place or use, described by the game. */
  readonly holding: Holding | null;
  readonly selectedId: string | null;
  /** A short remark shown beside their cursor. */
  readonly say: string | null;
}

/** Where a thing is now, as needed to fix a point to it. */
export interface IPresenceFrame {
  readonly id: string;
  readonly position: PresencePosition;
  /** Leave out for things that never turn. */
  readonly turn?: PresenceTurn;
}

/** Fix a world position to `target`. With null, it stays put in the world. */
export function pointOn(target: IPresenceFrame | null, position: PresencePosition): IPresencePoint {
  if (!target) return { targetId: null, offset: position };
  const [x, y, z] = target.position;
  const fromTarget: PresencePosition = [position[0] - x, position[1] - y, position[2] - z];
  if (!target.turn) return { targetId: target.id, offset: fromTarget };
  const [qx, qy, qz, qw] = target.turn;
  return { targetId: target.id, offset: rotate(fromTarget, [-qx, -qy, -qz, qw]) };
}

/** The world position of a point now, or null once its target is gone. */
export function resolvePoint(
  point: IPresencePoint | null,
  find: (targetId: string) => IPresenceFrame | null | undefined = () => null,
): PresencePosition | null {
  if (!point) return null;
  if (point.targetId === null) return point.offset;
  const target = find(point.targetId);
  if (!target) return null;
  const [x, y, z] = target.turn ? rotate(point.offset, target.turn) : point.offset;
  const [tx, ty, tz] = target.position;
  return [tx + x, ty + y, tz + z];
}

/** The turn of a thing that stands upright and only turns about +Y. */
export function turnAboutY(radians: number): PresenceTurn {
  return [0, Math.sin(radians / 2), 0, Math.cos(radians / 2)];
}

function rotate([x, y, z]: PresencePosition, [qx, qy, qz, qw]: PresenceTurn): PresencePosition {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
}
