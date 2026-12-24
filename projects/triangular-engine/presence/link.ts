/** One player's end of a connection. Replace the transport without touching the game. */
export interface ILinkEnd<Out, In> {
  send(message: Out): void;
  receive?: (message: In) => void;
}

/**
 * Both ends of a connection inside one page, with adjustable faults.
 * Messages travel as JSON, so neither side can share an object by accident.
 */
export class LocalLink<HostMessage, GuestMessage> {
  readonly host: ILinkEnd<HostMessage, GuestMessage>;
  readonly guest: ILinkEnd<GuestMessage, HostMessage>;
  /** One-way travel time. A full round trip takes twice this. */
  delaySeconds = 0;
  jitterSeconds = 0;
  /** Share of messages dropped, from 0 to 1. */
  loss = 0;
  /** Total bytes the host has sent. The JSON here is ASCII, so characters are bytes. */
  hostBytes = 0;
  #now = 0;
  #queue: { at: number; deliver: () => void }[] = [];
  #seed: number;

  constructor(seed = 1) {
    this.#seed = seed;
    this.host = { send: message => { this.hostBytes += this.#post(message, m => this.guest.receive?.(m)); } };
    this.guest = { send: message => { this.#post(message, m => this.host.receive?.(m)); } };
  }

  /** Move time forward and deliver everything that has arrived. */
  advance(seconds: number): void {
    this.#now += seconds;
    const due = this.#queue.filter(m => m.at <= this.#now).sort((a, b) => a.at - b.at);
    this.#queue = this.#queue.filter(m => m.at > this.#now);
    for (const message of due) message.deliver();
  }

  #post<T>(message: T, deliver: (message: T) => void): number {
    const text = JSON.stringify(message);
    if (this.#random() >= this.loss) {
      const at = this.#now + this.delaySeconds + this.jitterSeconds * this.#random();
      this.#queue.push({ at, deliver: () => deliver(JSON.parse(text)) });
    }
    return text.length;
  }

  /** Mulberry32. Seeded so a failing run repeats. */
  #random(): number {
    this.#seed = (this.#seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.#seed ^ (this.#seed >>> 15), 1 | this.#seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
}
