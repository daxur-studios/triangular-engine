import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { COMMON_SIGNALS, type ISignalSet, wheelChoice } from 'triangular-engine/presence';

const RADIUS_PX = 92;

/** The open signal wheel: where it was opened, and how far the pointer has moved since, in pixels. */
export interface IOpenWheel {
  readonly x: number;
  readonly y: number;
  readonly right: number;
  readonly down: number;
}

/** Shows the signals around the pointer while a key is held, and which one letting go would send. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'signalWheel',
  template: `
    @let info = signals().info;
    @let tap = signals().tap;
    <span class="choice middle" [class.on]="chosen() === tap">{{ info[tap].icon }}<b>{{ info[tap].label }}</b></span>
    @for (item of items(); track item.kind) {
      <span class="choice" [class.on]="chosen() === item.kind" [style.left.px]="item.x" [style.top.px]="item.y">
        {{ info[item.kind].icon }}<b>{{ info[item.kind].label }}</b>
      </span>
    }
  `,
  styleUrl: './signal-wheel.component.scss',
  host: { 'aria-live': 'polite', '[style.left.px]': 'wheel().x', '[style.top.px]': 'wheel().y' },
})
export class SignalWheelComponent {
  readonly wheel = input.required<IOpenWheel>();
  readonly signals = input<ISignalSet>(COMMON_SIGNALS);
  protected readonly items = computed(() => this.signals().wheel.map((kind, i, all) => {
    const turn = (i / all.length) * Math.PI * 2;
    return { kind, x: Math.sin(turn) * RADIUS_PX, y: -Math.cos(turn) * RADIUS_PX };
  }));
  protected readonly chosen = computed(() => wheelChoice(this.signals(), this.wheel().right, this.wheel().down));
}
