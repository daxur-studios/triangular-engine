import { DestroyRef, Directive, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MathUtils, Vector3, type Vector3Tuple } from 'three';
import { EngineService, OrbitControlsComponent } from 'triangular-engine';
import type { IPresenceView } from 'triangular-engine/presence';

/** How quickly your camera catches up with the person you follow. */
const CATCH_UP_PER_S = 4;
/** Longest step at once, so a stalled tab doesn't make the camera jump. */
const MAX_STEP_S = 0.1;
/** Moving the mouse this far with a button down is a camera move, not a click. */
const DRAG_PX = 5;

/**
 * Follow what someone else is looking at. Give it their view, in this viewer's scene, or null to look around freely.
 * The controls stay on, so a drag or a zoom takes over from wherever the camera is. That emits `presenceFollowEnd`.
 *
 * ```html
 * <orbitControls [presenceFollow]="followedView()" (presenceFollowEnd)="followingId.set(null)" />
 * ```
 */
@Directive({ selector: 'orbitControls[presenceFollow]' })
export class PresenceFollowDirective {
  readonly presenceFollow = input.required<IPresenceView | null>();
  /** The middle of a planet. The camera then flies around it to reach someone on the far side, not through it. */
  readonly presenceFollowAround = input<Vector3Tuple | null>(null);
  readonly presenceFollowEnd = output<void>();

  readonly #engine = inject(EngineService);
  readonly #controls = inject(OrbitControlsComponent);
  readonly #position = new Vector3();
  readonly #target = new Vector3();
  readonly #up = new Vector3();
  readonly #center = new Vector3();
  #pressed: { readonly x: number; readonly y: number } | null = null;

  constructor() {
    const until = takeUntilDestroyed<unknown>(inject(DestroyRef));
    this.#engine.postTick$.pipe(until).subscribe(() => this.#step(Math.min(this.#engine.tick$.value, MAX_STEP_S)));
    this.#engine.mousedown$.pipe(until).subscribe(event => {
      this.#pressed = event ? { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY } : null;
    });
    this.#engine.mouseup$.pipe(until).subscribe(() => (this.#pressed = null));
    this.#engine.mousemove$.pipe(until).subscribe(event => {
      if (!event || !this.#pressed) return;
      const { clientX, clientY } = event as MouseEvent;
      if (Math.hypot(clientX - this.#pressed.x, clientY - this.#pressed.y) > DRAG_PX) this.#end();
    });
    this.#engine.wheel$.pipe(until).subscribe(event => { if (event) this.#end(); });
  }

  #end(): void {
    if (this.presenceFollow()) this.presenceFollowEnd.emit();
  }

  #step(dt: number): void {
    const view = this.presenceFollow();
    const orbit = this.#controls.orbitControls();
    if (!view || !orbit) return;
    const share = 1 - Math.exp(-dt * CATCH_UP_PER_S);
    this.#position.set(...view.position);
    const around = this.presenceFollowAround();
    if (around) arc(orbit.object.position, this.#position, this.#center.set(...around), share);
    else orbit.object.position.lerp(this.#position, share);
    orbit.target.lerp(this.#target.set(...view.target), share);
    if (!view.up) return;
    this.#up.set(...view.up);
    if (this.#up.distanceToSquared(orbit.object.up) < 1e-10) return;
    turnTowards(orbit.object.up, this.#up, share);
    orbit.setUpVector(this.#up.copy(orbit.object.up));
  }
}

/** Moves `from` part of the way to `to`, keeping its distance from `center` on the way round. */
function arc(from: Vector3, to: Vector3, center: Vector3, share: number): void {
  from.sub(center);
  to.sub(center);
  const distance = MathUtils.lerp(from.length(), to.length(), share);
  turnTowards(from.normalize(), to.normalize(), share);
  from.multiplyScalar(distance).add(center);
}

const axis = new Vector3();

/** Turns one unit vector part of the way to another. Exact opposites go round either side. */
function turnTowards(from: Vector3, to: Vector3, share: number): void {
  const angle = from.angleTo(to);
  if (angle < 1e-6) return;
  axis.crossVectors(from, to);
  if (axis.lengthSq() < 1e-12) axis.set(from.y, -from.x, 0);
  if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0);
  from.applyAxisAngle(axis.normalize(), angle * share).normalize();
}
