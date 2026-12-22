import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  computed,
  inject,
  isDevMode,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Box3,
  BufferGeometry,
  Color,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  Material,
  MeshStandardMaterial,
  Raycaster,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import {
  EngineModule,
  EngineService,
  OrbitControlsComponent,
  registerSteppedCaptureAdapter,
} from 'triangular-engine';
import { DemoFollowCamera, DemoSightLines, interpolateDemoCameraPose, projectDemoBoundsPx, type DemoCameraPose } from 'triangular-engine/demo-kit';
import { ALL_CAPSULE_CHARACTER_PRESETS } from 'triangular-engine/characters';
import {
  CapsuleCatActor,
  CapsuleCharacterActor,
} from 'triangular-engine/procedural';
import {
  TestRunnerComponent,
  type TestProgress,
  type TestRunAdapter,
  type TestSuite,
} from 'triangular-engine/testing';
import {
  MoonBoopGame,
  MOON_GOAL,
  SOURCE_PERIOD,
  SOURCE_POSITION,
  SCENARIOS,
  TOWER_STEP,
  CARE_AFTER,
  DEPARTURE_SECONDS,
  type BoopScenario,
  type BoopUpgrade,
  type CatSource,
} from './moon-boop-game';

type CameraView = 'overview' | 'collector' | 'tower' | 'care' | 'auto';
const FOLLOW_VIEWS = [
  { angle: 'profile', yawDeg: -87, distanceM: 5 },
  { angle: 'left', yawDeg: -107, distanceM: 5 },
  { angle: 'right', yawDeg: -67, distanceM: 5 },
  { angle: 'quarter', yawDeg: -47, distanceM: 5 },
  { angle: 'lift', yawDeg: -87, distanceM: 5.4, elevationDeg: 29 },
  { angle: 'front', yawDeg: -16, distanceM: 5.1, elevationDeg: 13 },
  { angle: 'raised', yawDeg: -131, distanceM: 5.2, elevationDeg: 45 },
] as const;
type FollowAngle = typeof FOLLOW_VIEWS[number]['angle'];
type CheckKind =
  | 'collection'
  | 'pause'
  | 'nursery'
  | 'petting'
  | 'departure'
  | 'treats';
type GameAction =
  | 'stack'
  | 'collector'
  | 'pause'
  | 'shoes'
  | 'basket'
  | 'food'
  | 'nursery'
  | 'pet'
  | 'care'
  | 'gun'
  | 'reset'
  | 'select'
  | 'camera'
  | 'highlights';
interface TargetBounds {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface PageSnapshot {
  game: ReturnType<MoonBoopGame['snapshot']>;
  view: CameraView;
  angle: FollowAngle;
  selected: string;
  highlights: boolean;
  camera: [number, number, number];
  target: [number, number, number];
}
/** Deliberately page-owned: agents use this supported surface, never a Three.js traversal. */
export interface MoonBoopDemo {
  ready(): boolean;
  read(): ReturnType<MoonBoopGame['snapshot']>['state'];
  selection(): string;
  /** A settled view and canvas-relative percentage bounds from the rendered frame. */
  shot(): {
    view: CameraView;
    moving: boolean;
    focus: TargetBounds | null;
    auto: { angle: FollowAngle; visibility: number; profileVisibility: number } | null;
  };
  act(action: GameAction, value?: string): boolean;
  targets(): readonly TargetBounds[];
  actions: readonly GameAction[];
}
declare global {
  interface Window {
    moonBoopDemo?: MoonBoopDemo;
  }
}

const LABELS: Record<string, string> = {
  catnip: 'Catnip garden',
  food: 'Wet-food bowl',
  nursery: 'Kitten nursery',
  collector: 'Mission specialist',
  tower: 'Cat launch tower',
  moon: 'The Moon',
  'gun-1': 'Golden snack cannon',
  'gun-2': 'Mint snack cannon',
};
const MOON_Y = 11.35;
const COLORS = [
  '#f4bc77',
  '#c5cff7',
  '#f5eee5',
  '#8b8d9a',
  '#cda4e8',
  '#dd9b78',
];

@Component({
  selector: 'app-cat-space-program-page',
  standalone: true,
  imports: [EngineModule, RouterLink, DecimalPipe, TestRunnerComponent],
  providers: [EngineService.provide({ showFPS: true })],
  templateUrl: './cat-space-program-page.component.html',
  styleUrl: './cat-space-program-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex-page' },
})
export class CatSpaceProgramPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly game = new MoonBoopGame();
  readonly ui = signal(this.game.snapshot().state);
  readonly goal = MOON_GOAL;
  readonly scenarios = SCENARIOS;
  readonly stacked = computed(
    () => this.ui().cats.filter((c) => c.place === 'stacked').length,
  );
  readonly waiting = computed(
    () => this.ui().cats.filter((c) => c.place === 'waiting').length,
  );
  readonly needy = computed(() =>
    this.ui()
      .cats.filter(
        (c) =>
          c.place === 'stacked' &&
          this.ui().time - c.caredAt + 1e-9 >= CARE_AFTER,
      )
      .sort((a, b) => a.caredAt - b.caredAt || a.id - b.id),
  );
  readonly humanStatus = computed(() => {
    const c = this.ui().collector;
    return {
      idle: 'Ready for duty',
      outbound: 'Collecting cats',
      loading: 'Loading basket',
      returning: 'Bringing cats home',
      unloading: 'Stacking cats',
      approaching: 'Walking to cat lift',
      ascending: `Going up to Cat ${c.catId}`,
      petting: `Petting Cat ${c.catId}`,
      descending: 'Coming back down',
    }[c.phase];
  });
  readonly selected = signal('tower');
  readonly highlights = signal(false);
  readonly view = signal<CameraView>('overview');
  readonly ready = signal(false);
  readonly testBusy = signal(false);
  readonly testsOpen = signal(false);
  readonly allowAutoStart = isDevMode();
  readonly cameraPosition = signal<[number, number, number]>([15, 12, 19]);
  readonly cameraTarget = signal<[number, number, number]>([0, 4.3, 0]);
  private readonly controls = viewChild(OrbitControlsComponent);
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private move?: { start: number; from: DemoCameraPose; follow?: Vector3 };
  private settling = 0;
  private readonly sight = new DemoSightLines();
  private readonly landmarks = Array.from({ length: 5 }, () => new Vector3());
  private readonly follow = new DemoFollowCamera(FOLLOW_VIEWS);
  private autoFrame: ReturnType<MoonBoopDemo['shot']>['auto'] = null;
  readonly highlight = signal<TargetBounds | null>(null);
  readonly viewport = signal({ width: 800, height: 600 });
  readonly counts = signal({ calls: 0, triangles: 0 });
  private readonly root = new Group();
  private readonly cats = new Map<number, CapsuleCatActor>();
  private readonly careBadges = new Map<number, Sprite>();
  private readonly departureDiscs = new Map<number, Mesh>();
  private readonly discGeometry = new CylinderGeometry(0.45, 0.5, 0.08, 16);
  private readonly discMaterial = new MeshStandardMaterial({
    color: '#c3b9f3',
    emissive: '#746ba6',
    emissiveIntensity: 0.35,
  });
  private readonly badgeMaterials = new Map<string, SpriteMaterial>();
  private readonly guns: { root: Group; barrel: Group }[] = [];
  private readonly shots = new Map<number, Mesh>();
  private readonly treatGeometry = new SphereGeometry(0.14, 8, 6);
  private readonly treatMaterial = new MeshStandardMaterial({
    color: '#ffdb72',
    emissive: '#e8ae39',
    emissiveIntensity: 0.6,
  });
  private readonly lift = new Mesh(
    new CylinderGeometry(0.46, 0.46, 0.1, 16),
    new MeshStandardMaterial({
      color: '#9fc7df',
      emissive: '#579ab8',
      emissiveIntensity: 0.3,
    }),
  );
  private readonly objects = new Map<string, Group | Mesh>();
  private readonly human = new CapsuleCharacterActor({
    dna: ALL_CAPSULE_CHARACTER_PRESETS[0],
    autoBlink: true,
  });
  private readonly towerTarget = new Group();
  private readonly raycaster = new Raycaster();
  private readonly pointerDown = new Vector2();
  private pointerHeld = false;
  private uiElapsed = 0;
  private frames = 0;
  private animationTime = 0;
  private readonly sourceMaterials = new Map<CatSource, MeshStandardMaterial>();
  private readonly api: MoonBoopDemo = {
    ready: () => this.ready(),
    read: () => this.game.snapshot().state,
    selection: () => this.selected(),
    shot: () => ({
      view: this.view(),
      moving: !!this.move || this.settling > 0,
      focus: this.highlight(),
      auto: this.view() === 'auto' ? this.autoFrame : null,
    }),
    act: (action, value) => this.act(action, value),
    targets: () =>
      [...this.objects.keys()]
        .map((id) => this.bounds(id))
        .filter((b): b is TargetBounds => b !== null),
    actions: [
      'stack',
      'collector',
      'pause',
      'shoes',
      'basket',
      'food',
      'nursery',
      'pet',
      'care',
      'gun',
      'reset',
      'select',
      'camera',
      'highlights',
    ],
  };
  readonly suites: readonly TestSuite<{ kind: CheckKind }>[] = [
    {
      id: 'moon-boop-functional',
      version: 1,
      title: 'Moon Boop · collector, pause and kitten batch',
      purpose: 'functional',
      requiresVisualReview: true,
      scenarios: [
        {
          id: 'collector-delivery',
          label: 'One human collects and stacks a cat',
          durationMs: 20000,
          settings: { kind: 'collection' },
        },
        {
          id: 'pause-production',
          label: 'Pause freezes production and movement',
          durationMs: 700,
          settings: { kind: 'pause' },
        },
        {
          id: 'six-kittens',
          label: 'Nursery produces six kittens after its countdown',
          durationMs: 22000,
          settings: { kind: 'nursery' },
        },
      ],
    },
    {
      id: 'moon-boop-care',
      version: 1,
      title: 'Moon Boop · pets, safe departures and twin treat guns',
      purpose: 'functional',
      requiresVisualReview: true,
      scenarios: [
        {
          id: 'human-pet',
          label: 'Human pets the requested cat',
          durationMs: 16000,
          settings: { kind: 'petting' },
        },
        {
          id: 'middle-departure',
          label: 'Middle cat leaves safely; tower closes the gap',
          durationMs: 16000,
          settings: { kind: 'departure' },
        },
        {
          id: 'twin-treats',
          label: 'Two guns care for eight distinct cats',
          durationMs: 22000,
          settings: { kind: 'treats' },
        },
      ],
    },
  ];
  readonly adapter: TestRunAdapter<{ kind: CheckKind }, PageSnapshot> = {
    capture: () => this.snapshot(),
    apply: (scenario) => {
      const kind = scenario.settings.kind;
      this.follow.reset();
      this.game.reset(
        kind === 'nursery'
          ? 'kittens'
          : kind === 'collection' || kind === 'pause'
            ? 'garden'
            : kind,
      );
      if (scenario.settings.kind === 'collection') this.game.toggleAuto();
      if (scenario.settings.kind === 'pause') this.game.state.paused = true;
      if (kind === 'petting') this.game.petCat(4);
      if (kind === 'treats') {
        this.game.buy('gun');
        this.game.buy('gun');
      }
      if (['petting', 'departure', 'treats'].includes(kind))
        this.setCamera('care');
      this.sync();
    },
    ready: (context) => this.waitRendered(context.signal),
    measure: async (scenario, context) => {
      const before = this.game.snapshot();
      if (scenario.settings.kind === 'pause')
        await context.wait(scenario.durationMs);
      else
        await this.waitGame(
          () => this.checkTransition(scenario.settings.kind),
          context.signal,
          scenario.durationMs,
        );
      const s = this.game.state,
        kind = scenario.settings.kind;
      return {
        metrics: [],
        checks: [
          {
            name: 'Expected game transition',
            passed:
              kind === 'pause'
                ? JSON.stringify(before) ===
                  JSON.stringify(this.game.snapshot())
                : this.checkTransition(kind),
            detail: `${kind}: ${this.game.stacked} stacked, ${s.pets} pets, ${s.treatHits} treat hits, ${s.departures} safe departures`,
          },
          {
            name: 'One collector and bounded population',
            passed: this.human.root.parent === this.root && s.cats.length <= 30,
          },
        ],
        limitations: [
          'Functional game checks; no GPU performance or appearance acceptance.',
        ],
      };
    },
    restore: async (snapshot, context) => {
      this.restore(snapshot);
      await this.waitRendered(context.signal);
    },
  };

  constructor() {
    this.engine.scene.background = new Color('#101b2d');
    this.engine.scene.add(this.root);
    this.createWorld();
    this.human.root.scale.setScalar(0.75);
    this.root.add(this.human.root);
    this.root.add(this.lift);
    this.objects.set('collector', this.human.root);
    this.objects.set('tower', this.towerTarget);
    this.root.add(this.towerTarget);
    this.sync();
    if (isDevMode()) window.moonBoopDemo = this.api;
    const disposeSteppedCapture = isDevMode()
      ? registerSteppedCaptureAdapter(this.engine, {
          id: 'cat-space-program',
          afterStep: () => {
            this.ui.set(this.game.snapshot().state);
            this.cdr.detectChanges();
          },
        })
      : undefined;
    this.engine.tick$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((dt) => this.tick(dt));
    this.engine.renderComplete$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const canvas = this.engine.canvas;
        if (
          !this.ready() &&
          canvas?.isConnected &&
          canvas.width > 1 &&
          canvas.height > 1
        )
          this.ready.set(true);
        if (this.settling) this.settling--;
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width !== this.viewport().width || height !== this.viewport().height)
          this.viewport.set({ width, height });
        if (++this.frames % 10 === 0) {
          const r = this.engine.renderer.info.render;
          this.counts.set({ calls: r.calls, triangles: r.triangles });
        }
        if (this.view() === 'auto') {
          this.autoFrame = {
            angle: this.follow.angle,
            visibility: this.collectorVisibility(this.engine.camera.position),
            profileVisibility: this.followScore('profile'),
          };
        }
        const hidden = this.view() === 'auto' && this.selected() === 'collector' && this.autoFrame?.visibility === 0;
        if (this.highlights() && !hidden) this.highlight.set(this.bounds(this.selected()));
        else if (this.highlight()) this.highlight.set(null);
      });
    this.engine.mousedown$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => {
        if (!e || e.button !== 0 || this.testBusy()) return;
        this.pointerDown.set(e.clientX, e.clientY);
        this.pointerHeld = true;
      });
    this.engine.mouseup$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => {
        if (!e || !this.pointerHeld) return;
        this.pointerHeld = false;
        if (
          !this.testBusy() &&
          this.pointerDown.distanceTo(new Vector2(e.clientX, e.clientY)) < 5
        )
          this.pick(e);
      });
    this.destroyRef.onDestroy(() => {
      disposeSteppedCapture?.();
      if (window.moonBoopDemo === this.api) delete window.moonBoopDemo;
      for (const actor of this.cats.values()) {
        actor.root.removeFromParent();
        actor.dispose();
      }
      this.cats.clear();
      this.human.root.removeFromParent();
      this.human.dispose();
      for (const material of this.badgeMaterials.values()) {
        material.map?.dispose();
        material.dispose();
      }
      const geometries = new Set<BufferGeometry>([
          this.treatGeometry,
          this.discGeometry,
        ]),
        materials = new Set<Material>([this.treatMaterial, this.discMaterial]);
      this.root.traverse((o) => {
        if (o instanceof Mesh) {
          geometries.add(o.geometry);
          for (const m of Array.isArray(o.material) ? o.material : [o.material])
            materials.add(m);
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      this.root.removeFromParent();
    });
  }

  /** Shared by Angular buttons, picked scene objects and the dev-only agent interface. */
  act(action: GameAction, value?: string): boolean {
    if (this.testBusy()) return false;
    let result = true;
    if (action === 'stack')
      result = this.game.stackCat(value ? Number(value) : undefined);
    else if (action === 'collector') result = this.game.toggleAuto();
    else if (action === 'care') result = this.game.toggleCare();
    else if (action === 'pet')
      result = this.game.petCat(value ? Number(value) : undefined);
    else if (action === 'pause')
      this.game.state.paused = !this.game.state.paused;
    else if (['shoes', 'basket', 'food', 'nursery', 'gun'].includes(action))
      result = this.game.buy(action as BoopUpgrade);
    else if (action === 'reset') {
      if (value && !SCENARIOS.some((s) => s.id === value)) return false;
      this.game.reset(value as BoopScenario | undefined);
      this.selected.set('tower');
      this.setCamera(
        ['petting', 'departure', 'treats'].includes(this.game.state.scenario)
          ? 'care'
          : 'overview',
      );
    } else if (action === 'select') {
      if (!value || !this.objects.has(value)) return false;
      this.selected.set(value);
    } else if (action === 'camera') {
      if (!['overview', 'collector', 'tower', 'care', 'auto'].includes(value ?? ''))
        return false;
      this.setCamera(value as CameraView, true);
    } else if (action === 'highlights') this.highlights.set(!this.highlights());
    else return false;
    this.sync();
    return result;
  }
  onProgress(progress: TestProgress | null): void {
    this.testBusy.set(progress !== null);
  }
  remaining(source: CatSource): number {
    this.ui();
    return Math.max(0, SOURCE_PERIOD[source] - this.game.state.clocks[source]);
  }
  cost(upgrade: BoopUpgrade): number {
    this.ui();
    return this.game.cost(upgrade);
  }
  label(id: string): string {
    return LABELS[id] ?? `Cat ${id.replace('cat-', '')}`;
  }

  private tick(dt: number): void {
    // Avoid a background-tab jump; this POC reports simulation time separately from wall time.
    const step = Math.min(0.1, Math.max(0, dt));
    this.game.advance(step);
    this.animationTime += this.game.state.paused ? 0 : step;
    this.syncActors(step);
    if (this.move || this.view() === 'collector' || this.view() === 'auto') this.frameCamera();
    this.uiElapsed += step;
    if (this.uiElapsed >= 0.1) {
      this.uiElapsed = 0;
      this.ui.set(this.game.snapshot().state);
    }
  }
  private sync(): void {
    this.syncActors(0);
    this.ui.set(this.game.snapshot().state);
  }
  private syncActors(dt: number): void {
    const s = this.game.state;
    // IDs are reused after reset; discard actors whose source changed with the fixture.
    for (const [id, actor] of this.cats) {
      const cat = s.cats.find((c) => c.id === id);
      if (!cat || actor.root.userData['source'] !== cat.source) {
        actor.root.removeFromParent();
        actor.dispose();
        this.cats.delete(id);
        this.objects.delete(`cat-${id}`);
        this.careBadges.get(id)?.removeFromParent();
        this.careBadges.delete(id);
        this.departureDiscs.get(id)?.removeFromParent();
        this.departureDiscs.delete(id);
        if (this.selected() === `cat-${id}`) this.selected.set('tower');
      }
    }
    // The game deposits at the tower centre. Draw the courier on its far
    // edge instead of inside the cats. Fade out at the lift and supply pads.
    const c = s.collector;
    const courierZ = c.z - 1.1 * Math.max(0, 1 - Math.abs(c.x) / 0.85) * Math.max(0, c.z / 2.4);
    let towerIndex = 0,
      carriedIndex = 0;
    for (const cat of s.cats) {
      let actor = this.cats.get(cat.id);
      if (!actor) {
        actor = new CapsuleCatActor({
          seed: cat.id,
          dna: {
            furColor: COLORS[(cat.id - 1) % COLORS.length],
            helmet: false,
            pack: 'none',
            harness: false,
            suitBooties: false,
            bodyPattern: 'natural_two_tone',
            gait: 'idle',
          },
          autoBlink: false,
        });
        actor.root.scale.setScalar(0.62);
        actor.root.userData['source'] = cat.source;
        actor.update(0.01);
        this.cats.set(cat.id, actor);
        this.root.add(actor.root);
        this.objects.set(`cat-${cat.id}`, actor.root);
        const badge = new Sprite(this.badgeMaterial('PET ME!', '#ffcc78'));
        badge.scale.set(1.15, 0.42, 1);
        this.careBadges.set(cat.id, badge);
        this.root.add(badge);
        const disc = new Mesh(this.discGeometry, this.discMaterial);
        this.departureDiscs.set(cat.id, disc);
        this.root.add(disc);
      }
      const previous = actor.root.userData['place'];
      actor.root.userData['place'] = cat.place;
      if (cat.place === 'stacked') {
        const index = towerIndex++;
        const goal = new Vector3(
          Math.sin(index * 2) * 0.045,
          0.35 + index * TOWER_STEP,
          2.4,
        );
        // A short visible settle, then no per-frame rig update for stacked cats.
        if (previous !== 'stacked')
          actor.root.position.copy(goal.clone().add(new Vector3(0, 0.6, 0)));
        actor.root.position.lerp(
          goal,
          dt ? (s.paused ? 0 : Math.min(1, dt * 8)) : 1,
        );
        actor.root.rotation.y = index % 2 ? Math.PI / 2 : -Math.PI / 2;
      } else if (cat.place === 'departing') {
        const p = Math.min(1, (s.time - cat.departure!.at) / DEPARTURE_SECONDS);
        const height = 0.35 + cat.departure!.level * TOWER_STEP;
        actor.root.position.set(
          -Math.min(1, p * 5) * 1.5 - Math.max(0, p - 0.65) * 9,
          height * (1 - Math.min(1, Math.max(0, p - 0.2) / 0.45)),
          2.4 + p,
        );
        actor.root.rotation.y = -Math.PI / 2;
        if (!s.paused) actor.update(dt);
      } else if (cat.place === 'carried') {
        const index = carriedIndex++;
        actor.root.position.set(
          s.collector.x,
          1.55 + index * 0.43,
          courierZ,
        );
        actor.root.rotation.y = this.human.root.rotation.y + Math.PI / 2;
      } else {
        const same = s.cats.filter(
          (c) => c.source === cat.source && c.place === 'waiting',
        );
        const index = same.findIndex((c) => c.id === cat.id),
          angle = index * 2.4;
        const [x, z] = SOURCE_POSITION[cat.source],
          radius = 0.85 + Math.floor(index / 5) * 0.6;
        actor.root.position.set(
          x + Math.cos(angle) * radius,
          0,
          z + Math.sin(angle) * radius,
        );
        actor.root.rotation.y = angle + this.animationTime * 0.1;
        if (!s.paused && !s.won && this.frames % 3 === cat.id % 3)
          actor.update(dt * 3);
      }
      const badge = this.careBadges.get(cat.id)!;
      const recentlyCared =
        cat.careBy !== 'arrival' && s.time - cat.caredAt < 2;
      badge.visible =
        cat.place === 'departing' ||
        this.game.needsCare(cat) ||
        (cat.place === 'stacked' && recentlyCared);
      badge.material =
        cat.place === 'departing'
          ? this.badgeMaterial('SOFA BREAK', '#c7cfff')
          : recentlyCared
            ? this.badgeMaterial('PURR ♥', '#b9ecb3')
            : this.badgeMaterial('PET ME!', '#ffcc78');
      badge.position
        .copy(actor.root.position)
        .add(new Vector3(-0.85, cat.place === 'departing' ? 0.7 : 0.32, 0));
      const disc = this.departureDiscs.get(cat.id)!;
      disc.visible = cat.place === 'departing';
      disc.position.copy(actor.root.position).add(new Vector3(0, -0.04, 0));
    }
    const dx = c.x - this.human.root.position.x,
      dz = courierZ - this.human.root.position.z;
    if (Math.hypot(dx, dz) > 0.0001)
      this.human.root.rotation.y = Math.atan2(dx, dz);
    this.human.root.position.set(c.x, c.y, courierZ);
    const caring = [
      'approaching',
      'ascending',
      'petting',
      'descending',
    ].includes(c.phase);
    if (caring) this.human.root.rotation.y = -Math.PI / 2;
    this.human.setHandAction(
      'right',
      c.phase === 'petting' ? 'reach' : 'none',
      c.phase === 'petting'
        ? { x: 0, y: 1.45 + Math.sin(s.time * 14) * 0.08, z: 1.05 }
        : undefined,
    );
    this.lift.visible = caring;
    this.lift.position.set(c.x, c.y - 0.03, courierZ);
    const walking =
      c.phase === 'outbound' ||
      c.phase === 'returning' ||
      c.phase === 'approaching';
    this.human.setLocomotion(walking ? 'walk' : 'idle', this.game.speed / 1.6);
    if (!s.paused && !s.won) this.human.update(dt);
    this.towerTarget.position.set(
      0,
      Math.max(0.3, (this.game.stacked * TOWER_STEP) / 2),
      2.4,
    );
    this.towerTarget.scale.set(
      1,
      Math.max(0.8, this.game.stacked * TOWER_STEP),
      1,
    );
    for (const [source, material] of this.sourceMaterials)
      material.emissiveIntensity = source === this.selected() ? 0.6 : 0.15;
    this.syncTreats();
  }

  private badgeMaterial(text: string, color: string): SpriteMaterial {
    let material = this.badgeMaterials.get(text);
    if (material) return material;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 88;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#16283bea';
    ctx.beginPath();
    ctx.roundRect(2, 2, 252, 84, 20);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 31px Segoe UI';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 44);
    material = new SpriteMaterial({
      map: new CanvasTexture(canvas),
      depthTest: false,
    });
    this.badgeMaterials.set(text, material);
    return material;
  }
  private syncTreats(): void {
    const s = this.game.state;
    for (const [id, mesh] of this.shots)
      if (!s.shots.some((shot) => shot.id === id)) {
        mesh.removeFromParent();
        this.shots.delete(id);
      }
    for (let i = 0; i < this.guns.length; i++) {
      const gun = this.guns[i];
      gun.root.visible = i < s.guns;
      const shot = s.shots.find((shot) => shot.gun === i);
      const cat = shot && this.cats.get(shot.catId);
      gun.barrel.lookAt(
        cat
          ? cat.root.position.clone().add(new Vector3(0, 0.35, 0))
          : new Vector3(0, 3, 2.4),
      );
    }
    for (const shot of s.shots) {
      let mesh = this.shots.get(shot.id);
      if (!mesh) {
        mesh = new Mesh(this.treatGeometry, this.treatMaterial);
        this.shots.set(shot.id, mesh);
        this.root.add(mesh);
      }
      const cat = this.cats.get(shot.catId);
      if (!cat) continue;
      const p = Math.min(
        1,
        (s.time - shot.firedAt) / (shot.arrivesAt - shot.firedAt),
      );
      const start = new Vector3(shot.gun === 0 ? -2.4 : 2.8, 0.85, 3.6);
      mesh.position.copy(
        start.lerp(cat.root.position.clone().add(new Vector3(0, 0.4, 0)), p),
      );
      mesh.position.y += Math.sin(p * Math.PI) * 0.7;
      mesh.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.3);
    }
  }

  private checkTransition(kind: CheckKind): boolean {
    const s = this.game.state;
    if (kind === 'collection') return this.game.stacked > 0;
    if (kind === 'nursery')
      return s.cats.filter((c) => c.source === 'nursery').length === 6;
    if (kind === 'petting')
      return (
        s.cats.find((c) => c.id === 4)?.careBy === 'human' &&
        s.pets === 1 &&
        s.collector.phase === 'idle'
      );
    if (kind === 'departure')
      return (
        s.departures === 1 &&
        !s.cats.some((c) => c.id === 4) &&
        s.cats
          .filter((c) => c.place === 'stacked')
          .map((c) => c.id)
          .join(',') === '1,2,3,5,6'
      );
    if (kind === 'treats')
      return (
        s.guns === 2 &&
        s.treatHits === 8 &&
        s.departures === 0 &&
        s.cats
          .filter((c) => c.place === 'stacked')
          .every((c) => c.careBy === 'treat')
      );
    return false;
  }

  private createWorld(): void {
    const material = (color: string, emissive?: string) =>
      new MeshStandardMaterial({
        color,
        roughness: 0.8,
        emissive: emissive ?? '#000000',
        emissiveIntensity: 0.15,
      });
    const add = (
      geometry: BufferGeometry,
      color: string,
      position: [number, number, number],
      scale?: [number, number, number],
    ) => {
      const mesh = new Mesh(geometry, material(color));
      mesh.position.set(...position);
      if (scale) mesh.scale.set(...scale);
      this.root.add(mesh);
      return mesh;
    };
    add(new CylinderGeometry(8, 7.5, 0.65, 64), '#354c53', [0, -0.38, 0]);
    add(new CylinderGeometry(8.05, 8.05, 0.06, 64), '#6b8e79', [0, -0.02, 0]);
    add(new CylinderGeometry(1.1, 1.25, 0.3, 32), '#b6b9d2', [0, 0.13, 2.4]);
    for (let i = 0; i < 2; i++) {
      const root = new Group(),
        barrel = new Group(),
        color = i === 0 ? '#f5b866' : '#82dfdc';
      root.position.set(i === 0 ? -2.4 : 2.8, 0, 3.6);
      const base = new Mesh(
        new CylinderGeometry(0.5, 0.65, 0.3, i === 0 ? 16 : 6),
        material(color),
      );
      base.position.y = 0.2;
      root.add(base);
      const stem = new Mesh(
        new CylinderGeometry(0.13, 0.2, 0.6, 12),
        material('#b2c1d3'),
      );
      stem.position.y = 0.5;
      root.add(stem);
      barrel.position.y = 0.85;
      const tube = new Mesh(
        new CylinderGeometry(0.18, 0.27, 0.9, 12),
        material(color),
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.z = 0.25;
      barrel.add(tube);
      const muzzle = new Mesh(
        new TorusGeometry(0.2, 0.05, 6, 16),
        material('#fff0c5'),
      );
      muzzle.position.z = 0.7;
      barrel.add(muzzle);
      root.add(barrel);
      this.root.add(root);
      this.guns.push({ root, barrel });
      this.objects.set(`gun-${i + 1}`, root);
    }
    const towerProxy = new Mesh(
      new CylinderGeometry(0.8, 0.8, 1, 12),
      new MeshStandardMaterial({ visible: false }),
    );
    this.towerTarget.add(towerProxy);
    for (const source of ['catnip', 'food', 'nursery'] as const) {
      const group = new Group(),
        [x, z] = SOURCE_POSITION[source];
      group.position.set(x, 0, z);
      const colors = { catnip: '#a8d877', food: '#efae83', nursery: '#b3a0e8' };
      const mat = material(colors[source], colors[source]);
      this.sourceMaterials.set(source, mat);
      const pad = new Mesh(new CylinderGeometry(1.25, 1.4, 0.18, 32), mat);
      pad.position.y = 0.05;
      group.add(pad);
      if (source === 'catnip') {
        for (let i = 0; i < 7; i++) {
          const leaf = new Mesh(
            new SphereGeometry(0.25, 8, 6),
            material('#69b878'),
          );
          leaf.position.set(
            Math.cos(i * 2.4) * 0.55,
            0.35 + (i % 2) * 0.15,
            Math.sin(i * 2.4) * 0.55,
          );
          leaf.scale.y = 1.5;
          group.add(leaf);
        }
      } else if (source === 'food') {
        const bowl = new Mesh(
          new TorusGeometry(0.65, 0.18, 8, 24),
          material('#f5d5a9'),
        );
        bowl.rotation.x = Math.PI / 2;
        bowl.position.y = 0.3;
        group.add(bowl);
        const food = new Mesh(
          new SphereGeometry(0.53, 12, 8),
          material('#aa6853'),
        );
        food.scale.y = 0.25;
        food.position.y = 0.23;
        group.add(food);
      } else {
        const bed = new Mesh(
          new TorusGeometry(0.65, 0.2, 8, 24),
          material('#d9b5df'),
        );
        bed.rotation.x = Math.PI / 2;
        bed.position.y = 0.28;
        group.add(bed);
        for (let i = 0; i < 3; i++) {
          const pillow = new Mesh(
            new SphereGeometry(0.25, 10, 8),
            material('#efdfed'),
          );
          pillow.position.set((i - 1) * 0.35, 0.3, 0);
          group.add(pillow);
        }
      }
      this.root.add(group);
      this.objects.set(source, group);
    }
    const moon = new Group();
    moon.position.set(0, MOON_Y, 2.4);
    const body = new Mesh(
      new SphereGeometry(1.45, 32, 24),
      material('#f4e5bb', '#c0a875'),
    );
    moon.add(body);
    for (const [x, y, radius] of [
      [-0.55, 0.55, 0.28],
      [0.65, 0.35, 0.2],
      [-0.15, -0.75, 0.24],
    ]) {
      const crater = new Mesh(
        new SphereGeometry(radius, 12, 8),
        material('#c4b99e'),
      );
      crater.scale.z = 0.22;
      crater.position.set(x, y, Math.sqrt(1.45 ** 2 - x ** 2 - y ** 2));
      moon.add(crater);
    }
    for (const x of [-0.32, 0.32]) {
      const eye = new Mesh(
        new SphereGeometry(0.075, 10, 8),
        material('#384153'),
      );
      eye.position.set(x, 0, 1.42);
      moon.add(eye);
    }
    const mouth = new Mesh(
      new TorusGeometry(0.16, 0.025, 6, 16, Math.PI),
      material('#384153'),
    );
    mouth.position.set(0, -0.25, 1.43);
    mouth.rotation.z = Math.PI;
    moon.add(mouth);
    this.root.add(moon);
    this.objects.set('moon', moon);
    // Fixed decorative stars; no extra rig or animation workload.
    const starGeometry = new SphereGeometry(0.045, 5, 4),
      starMaterial = material('#b5c8e4', '#b5c8e4');
    for (let i = 0; i < 55; i++) {
      const star = new Mesh(starGeometry, starMaterial);
      star.position.set(
        Math.sin(i * 17.3) * 22,
        2 + (i % 11) * 1.5,
        -8 - Math.abs(Math.cos(i * 7.1)) * 8,
      );
      this.root.add(star);
    }
  }
  private setCamera(view: CameraView, animate = false): void {
    this.beginMove(animate);
    this.view.set(view);
    this.follow.reset();
    this.autoFrame = null;
    if (view === 'auto') {
      this.prepareSight();
      this.follow.update(this.game.state.time, a => this.followScore(a));
    }
    this.frameCamera();
  }

  private beginMove(animate: boolean): void {
    const orbit = this.controls()?.orbitControls();
    const { x, y, z } = this.human.root.position;
    this.move = animate && !this.reducedMotion.matches ? {
      start: performance.now(),
      from: {
        positionM: orbit?.object.position.toArray() ?? this.cameraPosition(),
        targetM: orbit?.target.toArray() ?? this.cameraTarget(),
      },
      follow: this.view() === 'collector' || this.view() === 'auto' ? new Vector3(x, y, z) : undefined,
    } : undefined;
    this.settling = 2;
  }

  private prepareSight(): void {
    const { x, y, z } = this.human.root.position;
    this.landmarks[0].set(x, y + 1.35, z);
    this.landmarks[1].set(x, y + 0.85, z);
    this.landmarks[2].set(x, y + 0.4, z);
    // Only nearby props and actors. Exclude the human and the invisible tower proxy.
    const blockers = [];
    for (const [id, object] of this.objects) {
      if (id === 'collector' || id === 'tower' || id === 'moon') continue;
      if (object.position.distanceToSquared(this.landmarks[1]) < 49) blockers.push(object);
    }
    this.sight.prepare(blockers);
  }

  private followPose(angle: FollowAngle): DemoCameraPose {
    const { x, y, z } = this.human.root.position;
    const targetM: [number, number, number] = [x, y + 0.8, z];
    const [dx, dy, dz] = this.follow.offsetM(angle);
    return { positionM: [x + dx, targetM[1] + dy, z + dz], targetM };
  }

  private collectorVisibility(eye: Vector3): number {
    // Centre rays can miss a cat covering half the face. Sample the
    // silhouette across the head in the screen-right direction of this eye.
    const head = this.landmarks[0];
    const dx = eye.x - head.x, dz = eye.z - head.z;
    const scale = 0.24 / (Math.hypot(dx, dz) || 1);
    this.landmarks[3].set(head.x + dz * scale, head.y, head.z - dx * scale);
    this.landmarks[4].set(head.x - dz * scale, head.y, head.z + dx * scale);
    return this.sight.visibility(eye, this.landmarks);
  }

  private followScore(angle: FollowAngle): number {
    return this.collectorVisibility(new Vector3(...this.followPose(angle).positionM));
  }

  private destination(): DemoCameraPose {
    switch (this.view()) {
      case 'overview': return { positionM: [15, 12, 19], targetM: [0, 4.3, 0] };
      case 'tower': return { positionM: [8, 8, 17], targetM: [0, 5.7, 2.4] };
      case 'care': return { positionM: [5.2, 4.8, 10], targetM: [0, 2, 2.4] };
      case 'collector': return this.followPose('front');
      case 'auto': {
        this.prepareSight();
        if (!this.move && !this.settling) {
          const { transition } = this.follow.update(this.game.state.time, a => this.followScore(a));
          if (transition !== 'hold') this.beginMove(transition === 'glide');
        }
        return this.followPose(this.follow.angle);
      }
    }
  }

  private frameCamera(): void {
    let pose = this.destination();
    if (this.move) {
      const { start, from, follow } = this.move;
      const { x, y, z } = this.human.root.position;
      const progress = this.reducedMotion.matches ? 1 : (performance.now() - start) / 1200;
      pose = interpolateDemoCameraPose(from, pose, progress,
        follow ? new Vector3(x, y, z).sub(follow).toArray() : undefined);
      if (progress >= 1) {
        this.move = undefined;
        this.settling = 2;
      }
    }
    this.cameraPosition.set(pose.positionM);
    this.cameraTarget.set(pose.targetM);
  }

  private bounds(id: string): TargetBounds | null {
    const object = this.objects.get(id),
      camera = this.engine.camera$.value,
      canvas = this.engine.canvas;
    if (!object || !object.visible || !camera || !canvas?.clientWidth)
      return null;
    object.updateWorldMatrix(true, true);
    const rect = projectDemoBoundsPx(new Box3().setFromObject(object), camera, 100, 100);
    if (!rect) return null;
    const { x, y, width, height } = rect;
    return { id, label: this.label(id), x, y, width, height };
  }
  private pick(event: MouseEvent): void {
    const rect = this.engine.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        (-(event.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.engine.camera,
    );
    const hits = [...this.objects]
      .filter(([, object]) => object.visible)
      .flatMap(([id, object]) =>
        this.raycaster
          .intersectObject(object, true)
          .map((hit) => ({ id, distance: hit.distance })),
      )
      .sort((a, b) => a.distance - b.distance);
    // The invisible tower selection proxy must not swallow actual cat/gun clicks.
    const hit = hits.find((hit) => hit.id !== 'tower') ?? hits[0];
    if (!hit) return;
    if (
      hit.id.startsWith('cat-') &&
      this.game.state.cats.find((c) => c.id === Number(hit.id.slice(4)))
        ?.place === 'waiting'
    )
      this.act('stack', hit.id.slice(4));
    else if (
      hit.id.startsWith('cat-') &&
      this.game.state.cats.some(
        (c) => c.id === Number(hit.id.slice(4)) && this.game.needsCare(c),
      )
    ) {
      this.act('select', hit.id);
      this.act('pet', hit.id.slice(4));
    } else this.act('select', hit.id);
  }
  private snapshot(): PageSnapshot {
    return {
      game: this.game.snapshot(),
      view: this.view(),
      angle: this.follow.angle,
      selected: this.selected(),
      highlights: this.highlights(),
      camera: [...this.cameraPosition()],
      target: [...this.cameraTarget()],
    };
  }
  private restore(snapshot: PageSnapshot): void {
    this.move = undefined;
    this.settling = 2;
    this.game.restore(snapshot.game);
    this.view.set(snapshot.view);
    this.follow.reset(snapshot.angle);
    this.autoFrame = null;
    this.selected.set(snapshot.selected);
    this.highlights.set(snapshot.highlights);
    this.cameraPosition.set(snapshot.camera);
    this.cameraTarget.set(snapshot.target);
    this.sync();
  }
  private waitRendered(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      const subscription = this.engine.renderComplete$.subscribe(() => {
        cleanup();
        resolve();
      });
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const cleanup = () => {
        subscription.unsubscribe();
        signal.removeEventListener('abort', abort);
      };
      signal.addEventListener('abort', abort, { once: true });
    });
  }
  private waitGame(
    condition: () => boolean,
    signal: AbortSignal,
    timeoutMs: number,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      if (condition()) {
        resolve();
        return;
      }
      const subscription = this.engine.renderComplete$.subscribe(() => {
        if (condition()) {
          cleanup();
          resolve();
        }
      });
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error('Game condition did not complete within its bounded wait'),
        );
      }, timeoutMs);
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const cleanup = () => {
        subscription.unsubscribe();
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      };
      signal.addEventListener('abort', abort, { once: true });
    });
  }
}
