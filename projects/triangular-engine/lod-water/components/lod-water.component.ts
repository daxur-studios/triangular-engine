import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { Vector3, type ColorRepresentation, type Object3D } from 'three';
import { EngineService, PLANET_CONTEXT } from 'triangular-engine';
import { LodWater, type WaterLook, type WaterLookId } from '../lod-water';
import { SEA_STATES, type SeaState } from '../swell';
import type { WaterShape } from '../water-shape';

/**
 * Open water, declaratively: a thin wrapper around {@link LodWater}.
 *
 * ```html
 * <lodWater [shape]="{ kind: 'sphere', radiusM: 600_000 }" [body]="planetRoot" sea="swell" look="stylized"
 *   [sunDirection]="sun" />
 * ```
 *
 * It updates in the engine's `beforeRender$`, so place the camera and the body by `lateUpdate$`. Inside `<planet>`
 * the planet's radius, object and sun stand in for the inputs you leave out.
 *
 * Needs `preferredRenderer: 'webgpu'` (its WebGL 2 fallback works too). On the classic WebGL renderer it draws nothing
 * and says so once in the console.
 */
@Component({ changeDetection: ChangeDetectionStrategy.Eager, standalone: true, selector: 'lodWater', template: '' })
export class LodWaterComponent {
  private readonly engine = inject(EngineService);
  private readonly planet = inject(PLANET_CONTEXT, { optional: true });

  /** The world the water covers. Default: the enclosing `<planet>`, else a plane. */
  readonly shape = input<WaterShape | undefined>(undefined);
  /** The object whose transform places the water. See {@link LodWater.body}. */
  readonly body = input<Object3D | undefined>(undefined);
  /** A named look, or the parts of one to change. */
  readonly look = input<WaterLookId | Partial<WaterLook>>('realistic');
  /** A named sea state, or the significant wave height in metres. */
  readonly sea = input<SeaState | number>('swell');
  /** Seconds on your simulation's clock. Default: the engine's elapsed time. */
  readonly time = input<number | undefined>(undefined);
  /** Towards the sun, in world space. */
  readonly sunDirection = input<Vector3 | readonly [number, number, number] | undefined>(undefined);
  readonly sunColor = input<ColorRepresentation | undefined>(undefined);
  /** See {@link LodWater.haze}. */
  readonly haze = input<number | undefined>(undefined);
  /** Direction the waves travel, in radians. Changing it rebuilds the water. */
  readonly windRad = input<number | undefined>(undefined);
  /** Metres per second squared. Changing it rebuilds the water. */
  readonly gravity = input<number | undefined>(undefined);

  /** The water once the first frame has started, for `heightAt` and anything the inputs leave out. */
  readonly water = signal<LodWater | undefined>(undefined);

  private built = '';
  private lastLook?: WaterLookId | Partial<WaterLook>;
  private warned = false;

  constructor() {
    const frame = this.engine.beforeRender$.subscribe(() => this.update());
    inject(DestroyRef).onDestroy(() => {
      frame.unsubscribe();
      this.water()?.dispose();
    });
  }

  private update(): void {
    // Built on the first frame rather than earlier: the renderer only knows its final depth mode once it is ready.
    const water = this.build();
    if (!water) return;
    const look = this.look();
    if (look !== this.lastLook) water.setLook((this.lastLook = look));
    const sea = this.sea();
    water.waveHeightM = typeof sea === 'number' ? sea : SEA_STATES[sea];
    water.time = this.time() ?? this.engine.elapsedTime$.value;
    water.body = this.body() ?? this.planet?.planetObject?.();
    const sun = this.sunDirection() ?? this.planet?.sunDirection();
    if (sun instanceof Vector3) water.sunDirection.copy(sun);
    else if (sun) water.sunDirection.set(sun[0], sun[1], sun[2]);
    const colour = this.sunColor();
    if (colour !== undefined) water.sunColor.set(colour);
    const haze = this.haze();
    if (haze !== undefined) water.haze = haze;
    water.update(this.engine.camera);
  }

  private build(): LodWater | undefined {
    const renderer = this.engine.renderer as { isWebGPURenderer?: boolean; reversedDepthBuffer?: boolean } | undefined;
    if (!renderer?.isWebGPURenderer) {
      if (renderer && !this.warned) {
        console.warn("<lodWater> needs preferredRenderer: 'webgpu'. It draws nothing on this renderer.");
        this.warned = true;
      }
      return undefined;
    }
    const radiusM = this.planet?.radius();
    const shape: WaterShape = this.shape() ?? (radiusM === undefined ? { kind: 'plane' } : { kind: 'sphere', radiusM });
    const options = {
      windRad: this.windRad(),
      gravity: this.gravity(),
      reversedDepth: renderer.reversedDepthBuffer === true,
    };
    // By value, so a shape written inline in a template does not rebuild the water.
    const key = JSON.stringify([shape, options]);
    const old = this.water();
    if (old && key === this.built) return old;
    old?.dispose();
    const water = new LodWater(shape, options);
    this.built = key;
    this.lastLook = undefined;
    this.engine.scene.add(water.object);
    this.water.set(water);
    return water;
  }
}
