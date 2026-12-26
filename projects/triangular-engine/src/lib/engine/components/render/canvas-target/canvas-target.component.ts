import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'canvasTarget',
  imports: [],
  templateUrl: './canvas-target.component.html',
  styleUrl: './canvas-target.component.css',
})
export class CanvasTargetComponent {
  constructor() {
    this.#init();
  }

  #init() {}
}
