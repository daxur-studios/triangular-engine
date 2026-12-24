import type { IPresencePoint } from './presence';

/** How one signal looks to people. */
export interface ISignalInfo {
  readonly label: string;
  /** An emoji or a symbol. */
  readonly icon: string;
  /** What it does in this game, for a help panel. */
  readonly hint: string;
  /** Draws its pin in red. */
  readonly warning?: boolean;
}

/** The quick messages a game offers. */
export interface ISignalSet<Kind extends string = string> {
  /** Sent by tapping the key without choosing a direction. */
  readonly tap: Kind;
  /** The choices around the wheel, clockwise from the top. */
  readonly wheel: readonly Kind[];
  readonly info: Readonly<Record<Kind, ISignalInfo>>;
}

/** A quick message that points at something. It never changes the world by itself: the game decides what follows. */
export interface ISignal<Kind extends string = string> {
  readonly id: number;
  /** The participant who sent it. */
  readonly from: string;
  readonly kind: Kind;
  readonly point: IPresencePoint;
}

export type CommonSignal = 'look' | 'help' | 'careful' | 'mine' | 'do' | 'stop';

/** Signals that make sense in most games. Use them as they are, change the hints, or write your own set. */
export const COMMON_SIGNALS: ISignalSet<CommonSignal> = {
  tap: 'look',
  wheel: ['do', 'help', 'stop', 'careful', 'mine'],
  info: {
    look: { label: 'Look here', icon: '👁', hint: 'Someone comes to look' },
    do: { label: 'Do this', icon: '➜', hint: 'Work on that, or go there' },
    help: { label: 'Help me', icon: '✋', hint: 'The nearest free partner comes' },
    stop: { label: 'Stop', icon: '■', hint: 'Everyone drops what they are doing', warning: true },
    careful: { label: 'Careful', icon: '⚠', hint: 'Everyone keeps out for a while', warning: true },
    mine: { label: "I've got this", icon: '★', hint: 'Others leave it to you. Repeat to give it back' },
  },
};

/** Closer to the middle than this, no direction is chosen. */
const WHEEL_DEAD_PX = 28;

/** The signal for a drag from the middle of the wheel, with `down` pointing down the screen. */
export function wheelChoice<Kind extends string>(signals: ISignalSet<Kind>, right: number, down: number): Kind {
  const count = signals.wheel.length;
  if (!count || Math.hypot(right, down) < WHEEL_DEAD_PX) return signals.tap;
  const turn = Math.atan2(right, -down) / (Math.PI * 2);
  return signals.wheel[(Math.round(turn * count) + count) % count]!;
}
