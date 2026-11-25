import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ForceGraphRenderer } from './force-graph-renderer';
import type {
  ForceGraphCluster,
  ForceGraphConfig,
  ForceGraphLink,
  ForceGraphNode,
  ForceGraphProjectedNode,
  ForceGraphPulse,
} from './force-graph.types';

/** Interactive Three.js force-directed graph supporting width-aware text pills, cluster halos, and edge pulses. */
@Component({
  selector: 'tri-force-graph',
  standalone: true,
  templateUrl: './force-graph.component.html',
  styleUrl: './force-graph.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForceGraphComponent {
  readonly nodes = input<readonly ForceGraphNode[]>([]);
  readonly links = input<readonly ForceGraphLink[]>([]);
  readonly clusters = input<readonly ForceGraphCluster[]>([]);
  readonly pulses = input<readonly ForceGraphPulse[]>([]);
  readonly selectedNodeId = input<string | null>(null);
  readonly config = input<ForceGraphConfig>({});

  readonly nodeSelected = output<string | null>();
  readonly nodeHovered = output<string | null>();
  readonly projectedNodes = output<readonly ForceGraphProjectedNode[]>();

  protected readonly webglFailed = signal(false);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private renderer: ForceGraphRenderer | null = null;

  constructor() {
    afterNextRender(() => {
      const canvas = this.canvasRef()?.nativeElement;
      if (!canvas) return;
      const renderer = new ForceGraphRenderer(canvas, this.config());
      renderer.onNodeSelected = (id) => this.nodeSelected.emit(id);
      renderer.onNodeHovered = (id) => this.nodeHovered.emit(id);
      renderer.onProjectedNodes = (projected) => this.projectedNodes.emit(projected);
      if (!renderer.init()) {
        this.webglFailed.set(true);
        return;
      }
      this.renderer = renderer;
      renderer.setGraph(this.nodes(), this.links(), this.selectedNodeId(), this.clusters());
      renderer.enqueuePulses(this.pulses());
    });

    effect(() => {
      const cfg = this.config();
      this.renderer?.updateConfig(cfg);
    });

    effect(() => {
      const nodes = this.nodes();
      const links = this.links();
      const clusters = this.clusters();
      const selected = this.selectedNodeId();
      this.renderer?.setGraph(nodes, links, selected, clusters);
    });

    effect(() => {
      const pulses = this.pulses();
      if (pulses.length > 0) {
        this.renderer?.enqueuePulses(pulses);
      }
    });

    this.destroyRef.onDestroy(() => {
      this.renderer?.dispose();
      this.renderer = null;
    });
  }

  /** Center and zoom the camera so every active node fits comfortably in the viewport. */
  fitView(padding = 64): void {
    this.renderer?.fitToView(padding);
  }
}
