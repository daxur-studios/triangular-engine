import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
    selector: 'performanceMonitor',
    imports: [],
    templateUrl: './performance-monitor.component.html',
    styleUrl: './performance-monitor.component.css'
})
export class PerformanceMonitorComponent {}
