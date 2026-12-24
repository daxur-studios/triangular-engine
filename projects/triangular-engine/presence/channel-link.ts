import type { ILinkEnd } from './link';

export type LinkRole = 'host' | 'guest';
/** `busy` means the other side is already playing with someone else. */
export type LinkState = 'waiting' | 'connected' | 'busy';

interface IEnvelope<T> {
  role: LinkRole;
  from: string;
  /** Who the sender is playing with. Missing until it has heard from someone. */
  to?: string;
  body?: T;
  bye?: true;
}

/** A closed window says goodbye. A crashed or hidden one just goes quiet for this long. */
export const SILENT_AFTER_MS = 2000;

/**
 * One end of a connection between two windows of the same browser. Each end pairs with the first
 * partner it hears and ignores others until that partner leaves or goes quiet, so an extra window
 * can't take over a game. Both ends must keep sending: silence is how a lost partner is noticed.
 */
export class ChannelLink<Out, In> implements ILinkEnd<Out, In> {
  receive?: (message: In) => void;
  readonly #id = Math.random().toString(36).slice(2);
  readonly #channel: BroadcastChannel;
  #partner?: string;
  #partnerTo?: string;
  #heardAt = 0;
  #closed = false;

  /** `room` is the browser channel name, so start it with the name of your game. */
  constructor(room: string, readonly role: LinkRole, private readonly now = () => performance.now()) {
    this.#channel = new BroadcastChannel(room);
    this.#channel.onmessage = ({ data }: MessageEvent<IEnvelope<In>>) => this.#hear(data);
  }

  get state(): LinkState {
    if (!this.#livePartner() || !this.#partnerTo) return 'waiting';
    return this.#partnerTo === this.#id ? 'connected' : 'busy';
  }

  send(body: Out): void {
    this.#post({ body });
  }

  close(): void {
    this.#post({ bye: true });
    this.#closed = true;
    this.#channel.close();
  }

  #post(message: Pick<IEnvelope<Out>, 'body' | 'bye'>): void {
    if (this.#closed) return;
    this.#channel.postMessage({ role: this.role, from: this.#id, to: this.#livePartner(), ...message } satisfies IEnvelope<Out>);
  }

  #livePartner(): string | undefined {
    return this.now() - this.#heardAt < SILENT_AFTER_MS ? this.#partner : undefined;
  }

  #hear(message: IEnvelope<In>): void {
    if (message.role === this.role) return;
    const partner = this.#livePartner();
    if (partner && partner !== message.from) return;
    if (message.bye) {
      this.#partner = this.#partnerTo = undefined;
      return;
    }
    this.#partner = message.from;
    this.#partnerTo = message.to;
    this.#heardAt = this.now();
    if (!message.to || message.to === this.#id) this.receive?.(message.body!);
  }
}
