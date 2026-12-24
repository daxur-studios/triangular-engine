# Presence

See the other people in your world, and talk by pointing. A person, a coded AI and a model-driven AI are all one kind of participant, with the same cursor, signals and follow button.

| Import | Contents |
| --- | --- |
| `triangular-engine/presence` | Participants, points, signals, AI hand movement and a two-player link. No Angular or Three.js, so it also runs in tests, workers and on a server. |
| `triangular-engine/presence/render` | `<presenceCursors>`, `<signalMarks>`, `<signalWheel>` and `[presenceFollow]` for `<orbitControls>`. |

## What your game supplies

- **Its people:** a list of `IParticipant`.
- **Where things are:** a lookup from an id to an `IPresenceFrame`, so a cursor stays on a moving ship.
- **Its signals:** `COMMON_SIGNALS`, or an `ISignalSet` of your own.
- **Its rules:** presence only shows what people do. Changing the world is a separate request that your game checks and answers.

There is no chat, room, sign-in or server here yet.

## Showing people

Place these next to `<scene>`, not inside it, in a parent with `position: relative`. They use that page's `EngineService`.

```html
<scene>
  <orbitControls [presenceFollow]="followedView()" (presenceFollowEnd)="followingId.set(null)" />
  <!-- your world -->
</scene>
<signalMarks [marks]="marks()" />
<presenceCursors [cursors]="cursors()" (follow)="followingId.set($event)" />
```

```ts
readonly presence = signal<ReadonlyMap<string, IPresence>>(new Map());
readonly followingId = signal<string | null>(null);
readonly followedView = computed(() => this.presence().get(this.followingId() ?? '')?.view ?? null);
readonly cursors = computed<readonly ICursorView[]>(() => this.people.map(participant => {
  const now = this.presence().get(participant.id);
  return { participant, scenePosition: resolvePoint(now?.point ?? null, id => this.frames.get(id)), say: now?.say ?? null };
}));
```

Presence uses your world frame. With a floating origin, convert `scenePosition` and the followed view to scene units yourself. Provide the engine with `syncChangeDetection: 'perFrame'` so cursors match the frame they are drawn on.

A drag or a zoom with the mouse ends following. Touch does not end it yet, so offer a button as well.

## Sizes

`[distances]` sets where a cursor grows, turns into a dot and fades. The defaults suit a site a few hundred metres across. `CursorHand` has a matching `scale`.

## Moving an AI's cursor

`CursorHand` glides, hesitates and sways. It never decides anything: your AI says where to go, then acts once `moving` is false.

```ts
const hand = new CursorHand({ start: [0, 0], random: seededRandom(7) });
hand.moveTo([120, -40], 0.5);
hand.speak('On my way');
hand.step(dt, false);
const presence: IPresence = {
  activity: 'Fetching a crate', point: pointOn(null, hand.position()), view: hand.view(), holding: null, selectedId: null, say: hand.say,
};
```

## On a planet

Give the hand a `roundSurface` anchored near where it works. `locate` turns a world position into a spot for `moveTo`. Set `[globe]` so people on the far side become faint dots, and `[presenceFollowAround]` so the camera flies around the planet instead of through it.

```ts
const surface = roundSurface({ center: [0, 0, 0], radius: 300, anchor: villagePosition });
const hand = new CursorHand({ start: [0, 0], scale: 0.4, surface });
hand.moveTo(surface.locate(housePosition), 1);
```

The demo app's `/presence-planet` page shows all of this.

## Two windows

`ChannelLink` joins two windows of one browser, one `host` and one `guest`. `LocalLink` does the same inside a page, with adjustable delay and loss for tests. Both are for exactly two players. Both share the `ILinkEnd` shape, so another transport can replace them.
