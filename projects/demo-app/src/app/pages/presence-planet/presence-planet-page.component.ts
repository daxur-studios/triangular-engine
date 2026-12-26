import { ChangeDetectionStrategy, Component, computed, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Quaternion, Raycaster, Sphere, Vector2, Vector3, type QuaternionTuple, type Vector3Tuple } from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import {
  COMMON_SIGNALS, type CommonSignal, CursorHand, type IParticipant, type IPresence, type IPresenceFrame, type IPresenceView,
  type ISignal, pointOn, resolvePoint, roundSurface, seededRandom, wheelChoice,
} from 'triangular-engine/presence';
import {
  type ICursorView, type IOpenWheel, type ISignalMark, PresenceCursorsComponent, PresenceFollowDirective, SignalMarksComponent,
  SignalWheelComponent,
} from 'triangular-engine/presence/render';

const RADIUS = 300;
const YOU: IParticipant = { id: 'you', name: 'You', color: '#ffd166', kind: 'human' };
const OVERVIEW: IPresenceView = { position: [0, 330, 900], target: [0, 0, 0], up: [0, 1, 0] };
const SIGNAL_SECONDS = 5;
const MAX_STEP_S = 0.1;
/** Cursors here work on a village, not a whole base. */
const HAND_SCALE = 0.4;
const SHIP_HEIGHT = 70;
const SHIP_RAD_PER_S = 0.12;

interface IHouse {
  readonly position: Vector3Tuple;
  readonly turn: QuaternionTuple;
  readonly color: string;
}

/** Someone who tends one village. It only looks around: the page is about seeing and calling each other. */
class Gardener {
  readonly surface;
  readonly #hand: CursorHand;
  readonly #spots: readonly Vector3Tuple[];
  #activity = 'Looking around';

  constructor(readonly who: IParticipant, village: Vector3Tuple, spots: readonly Vector3Tuple[], seed: number, private readonly random = seededRandom(seed)) {
    this.surface = roundSurface({ center: [0, 0, 0], radius: RADIUS, anchor: village });
    this.#spots = spots;
    this.#hand = new CursorHand({ start: [0, 0], azimuth: seed % 3, random, scale: HAND_SCALE, surface: this.surface });
  }

  step(dt: number): void {
    this.#hand.step(dt, false);
    if (this.#hand.moving) return;
    this.#activity = 'Checking the village';
    const spot = this.#spots[Math.floor(this.random() * this.#spots.length)]!;
    this.#hand.moveTo(this.surface.locate(spot), 0.6 + this.random());
    if (this.random() < 0.4) this.#hand.fidget();
  }

  come(at: Vector3Tuple, say: string): void {
    this.#hand.halt();
    this.#hand.speak(say);
    this.#hand.moveTo(this.surface.locate(at), 4);
    this.#activity = 'Coming to you';
  }

  stop(): void {
    this.#hand.halt();
    this.#hand.speak('Stopping');
    this.#hand.moveTo(this.#hand.at, 5);
    this.#activity = 'Waiting';
  }

  get place(): Vector3Tuple {
    return this.surface.place(this.#hand.at, 0);
  }

  presence(): IPresence {
    return {
      activity: this.#activity, point: pointOn(null, this.#hand.position()), view: this.#hand.view(),
      holding: null, selectedId: null, say: this.#hand.say,
    };
  }
}

/**
 * Live cursors, signals and following on a round planet (Plan 106).
 * Two partners tend villages on opposite sides, and a third points from a ship that never stops moving.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-presence-planet-page',
  imports: [EngineModule, PresenceCursorsComponent, PresenceFollowDirective, SignalMarksComponent, SignalWheelComponent],
  templateUrl: './presence-planet-page.component.html',
  styleUrl: './presence-planet-page.component.scss',
  providers: EngineService.provide({ showFPS: true, syncChangeDetection: 'perFrame' }),
  host: { class: 'flex-page' },
})
export class PresencePlanetPageComponent {
  readonly #engine = inject(EngineService);
  protected readonly radius = RADIUS;
  protected readonly globe = { center: [0, 0, 0] as Vector3Tuple, radius: RADIUS };
  protected readonly origin: Vector3Tuple = [0, 0, 0];
  protected readonly start = OVERVIEW.position;
  /** The whole planet is in view at the start, so names stay on until well past that. */
  protected readonly distances = { near: 90, dot: 1600, faint: 4000 };

  readonly #villages: readonly Vector3Tuple[] = [[90, 170, 230], [-60, 40, -290]];
  protected readonly houses: readonly IHouse[] = this.#villages.flatMap((village, i) => makeVillage(village, i));
  readonly #gardeners = [
    new Gardener({ id: 'blue', name: 'Blue', color: '#4cc9f0', kind: 'coded' }, this.#villages[0]!, this.houses.slice(0, 9).map(h => h.position), 7),
    new Gardener({ id: 'pink', name: 'Pink', color: '#f78fb3', kind: 'coded' }, this.#villages[1]!, this.houses.slice(9).map(h => h.position), 22),
  ];
  readonly #pilot: IParticipant = { id: 'green', name: 'Green', color: '#95d86b', kind: 'coded' };
  protected readonly people: readonly IParticipant[] = [...this.#gardeners.map(g => g.who), this.#pilot];

  #time = 0;
  protected readonly ship = signal(shipAt(0));
  protected readonly presence = signal<ReadonlyMap<string, IPresence>>(new Map());
  /** A participant's id, or `overview` for the whole planet. */
  protected readonly followingId = signal<string | null>(null);
  protected readonly following = computed(() => this.people.find(p => p.id === this.followingId()) ?? null);
  protected readonly followedView = computed(() =>
    this.followingId() === 'overview' ? OVERVIEW : this.presence().get(this.followingId() ?? '')?.view ?? null);

  readonly #signals = signal<readonly (ISignal<CommonSignal> & { readonly until: number })[]>([]);
  protected readonly wheel = signal<IOpenWheel | null>(null);
  #aim: Vector3Tuple | null = null;
  readonly #mouse = { x: 0, y: 0 };
  readonly #raycaster = new Raycaster();
  readonly #ball = new Sphere(new Vector3(), RADIUS);

  protected readonly cursors = computed<readonly ICursorView[]>(() => this.people.map(participant => {
    const now = this.presence().get(participant.id);
    return { participant, scenePosition: resolvePoint(now?.point ?? null, () => this.ship()), say: now?.say ?? null };
  }));
  protected readonly marks = computed<readonly ISignalMark[]>(() => this.#signals().map(s => ({
    id: s.id, kind: s.kind, from: YOU, scenePosition: resolvePoint(s.point)!,
  })));

  constructor() {
    this.#engine.tick$.pipe(takeUntilDestroyed()).subscribe(dt => this.#step(Math.min(dt, MAX_STEP_S)));
    this.#engine.mousemove$.pipe(takeUntilDestroyed()).subscribe(event => this.#move(event as MouseEvent | null));
  }

  protected toggleFollow(id: string): void {
    this.followingId.update(now => now === id ? null : id);
  }

  @HostListener('window:keydown', ['$event'])
  protected keyDown(event: KeyboardEvent): void {
    if (event.code === 'KeyQ' && !event.repeat && this.#aim) this.wheel.set({ ...this.#mouse, right: 0, down: 0 });
    if (event.code === 'Escape') this.wheel.set(null);
  }

  @HostListener('window:keyup', ['$event'])
  protected keyUp(event: KeyboardEvent): void {
    const wheel = this.wheel();
    if (event.code !== 'KeyQ' || !wheel || !this.#aim) return;
    this.wheel.set(null);
    this.#send(wheelChoice(COMMON_SIGNALS, wheel.right, wheel.down), this.#aim);
  }

  @HostListener('window:blur')
  protected closeWheel(): void {
    this.wheel.set(null);
  }

  #step(dt: number): void {
    this.#time += dt;
    const ship = shipAt(this.#time);
    this.ship.set(ship);
    for (const gardener of this.#gardeners) gardener.step(dt);
    this.presence.set(new Map([
      ...this.#gardeners.map(g => [g.who.id, g.presence()] as const),
      [this.#pilot.id, {
        activity: 'Flying round and round', holding: null, selectedId: null, say: null,
        // Fixed to the ship, so nobody has to send where the ship is.
        point: { targetId: 'ship', offset: [0, 7, 0] },
        view: {
          position: resolvePoint({ targetId: 'ship', offset: [0, 45, 110] }, () => ship)!, target: ship.position,
          up: new Vector3(...ship.position).normalize().toArray(),
        },
      }],
    ]));
    if (this.#signals().some(s => s.until < this.#time)) this.#signals.update(all => all.filter(s => s.until >= this.#time));
  }

  #send(kind: CommonSignal, at: Vector3Tuple): void {
    const id = (this.#signals().at(-1)?.id ?? 0) + 1;
    this.#signals.update(all => [...all, { id, from: YOU.id, kind, point: pointOn(null, at), until: this.#time + SIGNAL_SECONDS }]);
    if (kind === 'stop') return this.#gardeners.forEach(g => g.stop());
    if (kind === 'mine' || kind === 'careful') return;
    const spot = new Vector3(...at);
    [...this.#gardeners].sort((a, b) => spot.distanceTo(new Vector3(...a.place)) - spot.distanceTo(new Vector3(...b.place)))[0]!
      .come(at, kind === 'look' ? 'Let me see' : 'On my way');
  }

  #move(event: MouseEvent | null): void {
    if (!event) return;
    const box = this.#engine.renderer.domElement.getBoundingClientRect();
    this.#mouse.x = event.clientX - box.left;
    this.#mouse.y = event.clientY - box.top;
    const wheel = this.wheel();
    if (wheel) return this.wheel.set({ ...wheel, right: this.#mouse.x - wheel.x, down: this.#mouse.y - wheel.y });
    this.#raycaster.setFromCamera(new Vector2((this.#mouse.x / box.width) * 2 - 1, 1 - (this.#mouse.y / box.height) * 2), this.#engine.camera);
    this.#aim = this.#raycaster.ray.intersectSphere(this.#ball, new Vector3())?.toArray() ?? null;
  }
}

function makeVillage(village: Vector3Tuple, seed: number): IHouse[] {
  const ground = roundSurface({ center: [0, 0, 0], radius: RADIUS, anchor: village });
  const random = seededRandom(seed + 40);
  return Array.from({ length: 9 }, (_, i): IHouse => {
    const at = [(i % 3 - 1) * 45 + random() * 20, (Math.floor(i / 3) - 1) * 45 + random() * 20] as const;
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...ground.up(at)));
    return { position: ground.place(at, 0), turn: turn.toArray(), color: ['#e9c46a', '#f4a261', '#e76f51'][i % 3]! };
  });
}

/** A ring around the planet, nose first and roof up. */
function shipAt(time: number): IPresenceFrame & { readonly turn: QuaternionTuple } {
  const angle = time * SHIP_RAD_PER_S;
  const reach = RADIUS + SHIP_HEIGHT;
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2));
  return { id: 'ship', position: [Math.cos(angle) * reach, 0, -Math.sin(angle) * reach], turn: turn.toArray() };
}
