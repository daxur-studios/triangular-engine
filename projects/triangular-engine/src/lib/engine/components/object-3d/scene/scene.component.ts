import {
  ChangeDetectionStrategy,
  AfterViewInit,
  Component,
  contentChildren,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  OnDestroy,
  OnInit,
  output,
  Provider,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WebGLRenderer } from 'three';
import { IKeyBindingOptions, IPerformanceThresholds, IUserInterfaceOptions } from '../../../models';
import { EngineService, EngineSettingsService, MultiViewportService } from '../../../services';
import { ENGINE_OPTIONS, IEngineOptions } from '../../../models';
import { EngineUiComponent } from '../../engine-ui/engine-ui.component';
import {
  Object3DComponent,
  provideObject3DComponent,
} from '../object-3d.component';
import { WebGPURenderer } from 'three/webgpu';
import {
  SceneMaterialOverride,
  SceneWireframeMode,
} from './scene-material-override';

/**
 * Scenarios:
 * 1. <scene> is added without providing EngineService in a parent component
 * 2. <scene> is added with EngineService provided in a parent component
 * 3. <scene> is added inside another <scene> (therefore MUST not use parent EngineService)
 */
function optionallyProvideEngineService(): Provider[] {
  return [
    {
      provide: EngineService,
      useFactory: () => {
        const parentInjector = inject(Injector);
        const parentEngineService = inject(EngineService, {
          skipSelf: true,
          optional: true,
        });
        const parentOptions = inject<IEngineOptions>(ENGINE_OPTIONS, {
          skipSelf: true,
          optional: true,
        });
        const parentSceneComponent = inject(
          forwardRef(() => SceneComponent),
          {
            optional: true,
            skipSelf: true,
          },
        );

        console.log({
          parentEngineService,
          parentSceneComponent,
        });

        const createEngineService = () =>
          Injector.create({
            providers: EngineService.provide({
              ...parentOptions,
              showFPS: parentOptions?.showFPS ?? false,
            }),
            parent: parentInjector,
          }).get(EngineService);

        if (parentSceneComponent) {
          return createEngineService();
        }

        if (parentEngineService) {
          return parentEngineService;
        }

        return createEngineService();
      },
    },
  ];
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'scene',
  imports: [EngineUiComponent],
  templateUrl: './scene.component.html',
  styleUrl: './scene.component.scss',
  host: {
    class: 'flex-page',
  },
  providers: [optionallyProvideEngineService(), MultiViewportService],
})
export class SceneComponent implements OnInit, OnDestroy, AfterViewInit {
  static instance = 1;
  public readonly instance: number = SceneComponent.instance++;
  //#region Injected Dependencies
  readonly #destroyRef = inject(DestroyRef);
  readonly engineService: EngineService = inject(EngineService);
  /**
   * The EngineService an ancestor already provides, if any — used only to
   * detect whether `engineService` above is that shared instance (reused via
   * `optionallyProvideEngineService()`) or one this scene created for itself.
   */
  readonly #ancestorEngineService = inject(EngineService, {
    skipSelf: true,
    optional: true,
  });

  readonly engineSettingsService = inject(EngineSettingsService);

  readonly renderer2 = inject(Renderer2);
  //#endregion

  readonly keyBindings = input<IKeyBindingOptions[]>([]);
  readonly userInterface = input<IUserInterfaceOptions>({});

  /** Overrides the FPS overlay setting for this scene's engine instance. */
  readonly showFps = input<boolean | undefined>(undefined);

  /** Custom performance thresholds for warning/critical states. */
  readonly performanceThresholds = input<IPerformanceThresholds | undefined>(undefined);

  /**
   * Uses logarithmic depth precision for this scene's WebGL renderer.
   *
   * This prevents depth-fighting in scenes spanning very large distances.
   * Changing it recreates the renderer because Three.js only reads this option
   * when the renderer is constructed. WebGPU does not use this WebGL option.
   */
  readonly logarithmicDepthBuffer = input<boolean | undefined>(undefined);

  /**
   * If this input is set, the scene will only render when this input is triggered
   *
   * set it to true to render only once, or an incrementing number/string if multiple renders are needed
   *
   * No ticks will be triggered while this is enabled
   */
  readonly renderOnlyWhenThisIsTriggered = input<
    boolean | number | string | undefined | null
  >(undefined);
  readonly rendered = output<this>();

  /**
   * When true, every mesh/line in this scene renders with a shared wireframe
   * material. Original materials are restored when set back to false.
   * Objects added while enabled are picked up automatically.
   *
   * Coloring is controlled by `[wireframeMode]`.
   */
  readonly wireframe = input<boolean>(false);

  /**
   * How the wireframe override picks colors when `[wireframe]` is enabled:
   * - `uniform`: every object gets the same shared green material.
   * - `name-hash`: each object gets a deterministic color hashed from its
   *   `name` (or `uuid`), cached one material per color.
   */
  readonly wireframeMode = input<SceneWireframeMode>('uniform');

  readonly #resizeObserver: ResizeObserver = new ResizeObserver((entries) => {
    const { width, height } = entries[0].contentRect;
    this.#onResize(width, height);
  });

  readonly wrapper = viewChild.required<ElementRef<HTMLDivElement>>('wrapper');

  readonly css2dRenderer =
    viewChild.required<ElementRef<HTMLElement>>('css2dRenderer');

  readonly css3dRenderer =
    viewChild.required<ElementRef<HTMLElement>>('css3dRenderer');

  get scene() {
    return this.engineService.scene;
  }

  readonly #materialOverride = new SceneMaterialOverride(
    this.engineService.scene,
  );

  readonly children = contentChildren(Object3DComponent);

  constructor() {
    effect(() => {
      const showFps = this.showFps();

      if (showFps !== undefined) {
        this.engineService.options.showFPS = showFps;
      }
    });

    effect(() => {
      const thresholds = this.performanceThresholds();

      if (thresholds !== undefined) {
        this.engineService.options.performanceThresholds = thresholds;
      }
    });

    effect(() => {
      const logarithmicDepthBuffer = this.logarithmicDepthBuffer();

      if (logarithmicDepthBuffer === undefined) {
        return;
      }

      if (this.engineService.renderer instanceof WebGLRenderer) {
        this.engineService.createWebGlRenderer({
          ...this.engineService.options.webGLRendererParameters,
          logarithmicDepthBuffer,
        });
      } else if (this.engineService.renderer instanceof WebGPURenderer) {
        this.engineService.createWebGpuRenderer({
          ...this.engineService.options.webGpuRendererParameters,
          logarithmicDepthBuffer,
        });
      }
    });

    effect(() => {
      const children = this.children();

      children.forEach((child) => {
        const object3D = child.object3D();
        if (object3D) {
          this.scene.add(object3D);
        }
      });
    });

    effect(() => {
      this.#materialOverride.setMode(this.wireframeMode());
    });

    effect(() => {
      this.#materialOverride.setEnabled(this.wireframe());
    });

    // Watch for render trigger changes
    effect(() => {
      const shouldRender = this.renderOnlyWhenThisIsTriggered();

      if (shouldRender === undefined) {
        // Resume animation loop
        this.engineService.startAnimationLoop();
      } else {
        // Stop animation loop and do a single render
        this.engineService.stopLoop();
        this.engineService.requestSingleRender();
        this.rendered.emit(this);
      }
    });
  }

  ngOnInit(): void {
    this.engineService.setSceneComponent(this);

    this.#resizeObserver.observe(this.wrapper().nativeElement);
    this.engineService.initCss2dRenderer(this.css2dRenderer()!.nativeElement!);
    this.engineService.initCss3dRenderer(this.css3dRenderer()!.nativeElement!);

    this.handleKeyBindings();

    this.engineService.onComponentInit();
  }

  ngOnDestroy(): void {
    this.#materialOverride.dispose();
    this.#resizeObserver.disconnect();

    // Detach canvas from this scene's wrapper so it doesn't linger in a detached DOM element
    this.engineService.canvas.remove();

    // Only tear down the renderer/engine when this scene actually owns the
    // EngineService instance. When a parent component provides EngineService
    // (e.g. `providers: [EngineService.provide(...)]` above a template that
    // swaps between multiple `<scene>` elements), every `<scene>` reuses that
    // same shared instance — disposing it here would kill the renderer out
    // from under the next `<scene>` that's about to reuse it.
    if (this.#ancestorEngineService !== this.engineService) {
      this.engineService.onComponentDestroy();
    }
  }

  ngAfterViewInit() {
    const canvas = this.engineService.canvas;
    // append canvas to the wrapper
    this.renderer2.appendChild(this.wrapper().nativeElement, canvas);
  }

  private handleKeyBindings() {
    const keyBindings = this.keyBindings();

    this.engineService.keydown$
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe((event) => {
        if (!event) return;

        keyBindings.forEach((keyBinding) => {
          if (keyBinding.keys.includes(event.key)) keyBinding.keydown(event);
        });
      });
  }

  #onResize(width: number, height: number): void {
    this.engineService.width$.next(width);
    this.engineService.height$.next(height);

    this.engineService.resolution$.next({
      width: width,
      height: height,
    });
  }
}
