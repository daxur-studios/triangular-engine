import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, output, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Vector3, type Vector3Tuple } from 'three';
import { EngineService } from 'triangular-engine';
import type { IParticipant } from 'triangular-engine/presence';
import { BEHIND_LOOK, behindGlobe, CURSOR_DISTANCES, cursorLook, type IPresenceGlobe } from './cursor-look';
import { offScreenArrow } from './off-screen-arrow';

/** One person's cursor, already placed in this viewer's scene. */
export interface ICursorView {
  readonly participant: IParticipant;
  /** In scene units, after any floating origin. Null hides the cursor. */
  readonly scenePosition: Vector3Tuple | null;
  readonly say: string | null;
}

/**
 * Everyone's live cursors over a 3D scene: a named pointer up close, a dot far away and an arrow at the edge of the
 * screen when out of view. Clicking one asks to follow that person. People and AI look the same.
 *
 * Put it next to `<scene>`, in a parent with `position: relative`. It fills that parent.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'presenceCursors',
  templateUrl: './presence-cursors.component.html',
  styleUrl: './presence-cursors.component.scss',
})
export class PresenceCursorsComponent {
  readonly cursors = input.required<readonly ICursorView[]>();
  readonly distances = input(CURSOR_DISTANCES);
  /** Set this on a planet, so cursors on its far side turn into dots. */
  readonly globe = input<IPresenceGlobe | null>(null);
  /** The id of the participant whose cursor was clicked. */
  readonly follow = output<string>();

  readonly #engine = inject(EngineService);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly elements = viewChildren<ElementRef<HTMLElement>>('cursor');
  readonly #point = new Vector3();
  readonly #eye = new Vector3();

  constructor() {
    this.#engine.beforeRender$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.#place());
  }

  /** Written straight to the page after the camera settles, so cursors never trail the scene by a frame. */
  #place(): void {
    const camera = this.#engine.camera;
    const { clientWidth: width, clientHeight: height } = this.#host.nativeElement;
    camera.updateMatrixWorld();
    this.#eye.setFromMatrixPosition(camera.matrixWorld);
    const cursors = this.cursors();
    const globe = this.globe();
    this.elements().forEach(({ nativeElement: element }, i) => {
      const position = cursors[i]?.scenePosition;
      element.hidden = !position;
      if (!position) return;
      const arrow = offScreenArrow(position, camera, width, height);
      if (arrow) {
        element.dataset['mode'] = 'edge';
        element.style.opacity = '1';
        element.style.setProperty('--turn', `${arrow.degrees}deg`);
        element.style.transform = `translate(${arrow.x}px, ${arrow.y}px)`;
        return;
      }
      this.#point.set(...position);
      const look = globe && behindGlobe(this.#eye, this.#point, globe)
        ? BEHIND_LOOK : cursorLook(this.#point.distanceTo(this.#eye), this.distances());
      this.#point.project(camera);
      element.dataset['mode'] = look.mode;
      element.style.opacity = `${look.opacity}`;
      element.style.transform = `translate(${(this.#point.x + 1) * width / 2}px, ${(1 - this.#point.y) * height / 2}px) scale(${look.scale})`;
    });
  }
}
