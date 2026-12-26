import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
    selector: 'keyboardControls',
    imports: [],
    templateUrl: './keyboard-controls.component.html'
})
export class KeyboardControlsComponent {}
