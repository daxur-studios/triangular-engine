import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Vector3, type Vector3Tuple } from 'three';
import { EngineService } from 'triangular-engine';
import { COMMON_SIGNALS, type IParticipant, type ISignalSet } from 'triangular-engine/presence';
import { behindGlobe, type IPresenceGlobe } from './cursor-look';

/** A signal somebody sent, already placed in this viewer's scene. */
export interface ISignalMark {
  readonly id: number;
  readonly kind: string;
  readonly from: IParticipant;
  /** In scene units, after any floating origin. */
  readonly scenePosition: Vector3Tuple;
}

/** Pins that drop where someone signalled, in their colour. Put it next to `<scene>`, like `<presenceCursors>`. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'signalMarks',
  template: `
    @for (mark of shown(); track mark.id) {
      <div #mark hidden [style.--color]="mark.from.color" [class.warning]="mark.info.warning">
        <i></i><span>{{ mark.info.icon }} {{ mark.info.label }}</span>
      </div>
    }
  `,
  styleUrl: './signal-marks.component.scss',
})
export class SignalMarksComponent {
  readonly marks = input.required<readonly ISignalMark[]>();
  readonly signals = input<ISignalSet>(COMMON_SIGNALS);
  /** Set this on a planet, so pins on its far side are hidden. */
  readonly globe = input<IPresenceGlobe | null>(null);
  /** A kind this game doesn't know is left out. */
  protected readonly shown = computed(() => this.marks().flatMap(mark => {
    const info = this.signals().info[mark.kind];
    return info ? [{ ...mark, info }] : [];
  }));
  readonly #engine = inject(EngineService);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly elements = viewChildren<ElementRef<HTMLElement>>('mark');
  readonly #point = new Vector3();
  readonly #eye = new Vector3();

  constructor() {
    this.#engine.beforeRender$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.#place());
  }

  #place(): void {
    const { clientWidth: width, clientHeight: height } = this.#host.nativeElement;
    const { camera } = this.#engine;
    camera.updateMatrixWorld();
    this.#eye.setFromMatrixPosition(camera.matrixWorld);
    const globe = this.globe();
    const marks = this.shown();
    this.elements().forEach(({ nativeElement: element }, i) => {
      const mark = marks[i];
      if (!mark) return;
      this.#point.set(...mark.scenePosition);
      const behind = globe !== null && behindGlobe(this.#eye, this.#point, globe);
      this.#point.project(camera);
      element.hidden = behind || Math.abs(this.#point.z) > 1;
      element.style.transform = `translate(${(this.#point.x + 1) * width / 2}px, ${(1 - this.#point.y) * height / 2}px)`;
    });
  }
}
