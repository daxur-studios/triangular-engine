import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  Provider,
  Type,
  WritableSignal,
  effect,
  forwardRef,
  inject,
  model,
} from '@angular/core';
import { EngineService, MaterialService } from '../../services';

import { Subject } from 'rxjs';
import {
  Euler,
  EulerTuple,
  Object3D,
  Quaternion,
  QuaternionTuple,
  Vector3Tuple,
} from 'three';

/**
 * Provides a provider for Object3DComponent or any subclass of it.
 *
 * @param component The component class that extends Object3DComponent.
 * @returns A Provider object for Angular's dependency injection.
 */
export function provideObject3DComponent<T extends Object3DComponent>(
  component: Type<T>,
): Provider {
  return {
    provide: Object3DComponent,
    useExisting: forwardRef(() => component),
  };
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  selector: 'object3d',
  template: `<ng-content></ng-content>`,
  providers: [],
})
export abstract class Object3DComponent implements OnDestroy {
  static InstanceCounts = new Map<string, number>();

  /**
   * Allocates a stable human-readable name for engine-created Object3D helpers.
   *
   * PURPOSE: Extends the declarative component naming convention to imperative
   * cameras, helpers, and debug objects that do not inherit this class.
   * VALUE: Scene inspection and debugging can identify internal objects without
   * requiring every subsystem to maintain its own counter map.
   */
  static nextInstanceName(kind: string): string {
    const shortName = kind.replace('Component', '').replaceAll('_', '');
    const count = (Object3DComponent.InstanceCounts.get(shortName) ?? 0) + 1;
    Object3DComponent.InstanceCounts.set(shortName, count);
    return `${shortName} ${count}`;
  }

  //#region Injected Dependencies
  readonly engineService = inject(EngineService);
  readonly materialService = inject(MaterialService);
  readonly destroyRef = inject(DestroyRef);
  readonly #host = inject(ElementRef, { optional: true });

  readonly parent = inject(Object3DComponent, {
    skipSelf: true,
    optional: true,
  });

  //#endregion

  // readonly _viewChildren = viewChildren(Object3DComponent);
  // readonly _contentChildren = contentChildren(Object3DComponent);

  // readonly children = computed(() => [
  //   ...this._viewChildren(),
  //   ...this._contentChildren(),
  // ]);

  /**
   * Declarative local position. Angular commits this through an effect; code
   * in an external physics/engine tick must not assume the Object3D has the
   * new value until change detection has flushed that binding.
   */
  readonly position = model<Vector3Tuple>([0, 0, 0]);
  readonly scale = model<Vector3Tuple | number>(1);
  readonly visible = model<boolean>(true);
  /** EULER rotation */
  readonly rotation = model<EulerTuple>([0, 0, 0]);
  /** QUATERNION rotation. Updating this will update the `rotation` input converting the quaternion to euler. */
  readonly quaternion = model<QuaternionTuple>();

  readonly name = model<string>('');

  public emoji = '';

  abstract object3D: WritableSignal<Object3D>;

  readonly destroy$ = new Subject<void>();
  constructor() {
    this.#initNamingAndInstanceCounts();

    this.#initSetPosition();
    this.#initSetRotation();
    this.#initSetQuaternion();
    this.#initSetScale();
    this.#initSetVisible();

    this.#initSetName();
    this.#initAttachToParent();

    this.#initSetObject3DUserData();
  }

  #initSetObject3DUserData() {
    effect(() => {
      const object3D = this.object3D();
      if (object3D) {
        object3D.userData ||= {};
        object3D.userData['object3DComponent'] = this;
      }
    });
  }

  /**
   * Returns a callback for one transform input's effect: call it with the
   * value each time the effect applies the input. From the second
   * application on, a changed value applied in the engine's dev-mode late
   * check means it was written after the frame's change-detection sync and
   * was drawn a frame late (`IEngineOptions.warnLateSceneWrites`). The first
   * application (creation) is never reported, nor is the same numbers in a
   * new array (a template method call such as `[position]="at(x)"` makes
   * one on every check).
   */
  #lateWriteReporter(input: string): (value: unknown) => void {
    let applied = false;
    let previous: unknown;
    return (value) => {
      const changed = !applied || !sameTransformValue(previous, value);
      previous = Array.isArray(value) ? [...value] : value;
      if (!changed) return;
      if (applied && this.engineService.framePhase === 'lateCheck') {
        const element: unknown = this.#host?.nativeElement;
        this.engineService.reportLateSceneWrite(
          this.object3D()?.name || this.constructor.name,
          input,
          element instanceof Element ? element : undefined,
        );
      }
      applied = true;
    };
  }

  #initSetPosition() {
    const applied = this.#lateWriteReporter('position');
    effect(() => {
      const object3D = this.object3D();
      const position = this.position();
      if (!object3D) return;
      object3D.position.set(...position);
      applied(position);
    });
  }
  #initSetRotation() {
    const applied = this.#lateWriteReporter('rotation');
    effect(() => {
      const object3D = this.object3D();
      const rotation = this.rotation();

      if (!object3D) return;

      object3D.rotation.set(...rotation);
      applied(rotation);
    });
  }
  #initSetQuaternion() {
    const applied = this.#lateWriteReporter('quaternion');
    effect(() => {
      const object3D = this.object3D();
      const quaternion = this.quaternion();
      if (!object3D) return;
      if (!quaternion) return;

      // convert to euler tuple and set the rotation
      const euler = new Euler().setFromQuaternion(
        new Quaternion(...quaternion).normalize(),
      );
      this.rotation.set(euler.toArray());
      applied(quaternion);
    });
  }
  #initSetScale() {
    const applied = this.#lateWriteReporter('scale');
    effect(() => {
      const scale = this.scale();
      const object3D = this.object3D();
      if (!object3D) return;

      if (typeof scale === 'number') {
        object3D.scale.set(scale, scale, scale);
      } else {
        object3D.scale.set(...scale);
      }
      applied(scale);
    });
  }

  #initSetVisible() {
    const applied = this.#lateWriteReporter('visible');
    effect(() => {
      const object3D = this.object3D();
      const visible = this.visible();
      if (!object3D) return;
      object3D.visible = visible;
      applied(visible);
    });
  }

  #initSetName() {
    effect(() => {
      const object3D = this.object3D();
      const name = this.name();
      if (name && object3D) {
        object3D.name = name;
      }
    });
  }
  #initAttachToParent() {
    effect(() => {
      const object3D = this.object3D();
      if (!object3D) return;

      if (this.parent && this.#isSameSceneAsParent(this.parent)) {
        this.parent.object3D().add(this.object3D());
      } else {
        this.engineService.scene.add(this.object3D());
      }
    });
  }

  /**
   * Returns true when the parent's scene is different to the closest EngineService.scene
   * Fix edge case where a <scene> is placed inside another <scene>, and otherwise it's objects would be parented to the outer scene.
   */
  #isSameSceneAsParent(parent: Object3DComponent): boolean {
    return parent.engineService.scene === this.engineService.scene;
  }

  #initNamingAndInstanceCounts() {
    const shortName = this.constructor.name
      .replace('Component', '')
      .replaceAll('_', '');
    //#region Static Instance Counts
    Object3DComponent.InstanceCounts.set(
      'Object3DComponent',
      (Object3DComponent.InstanceCounts.get('Object3DComponent') || 0) + 1,
    );
    this.name.set(Object3DComponent.nextInstanceName(shortName));
    //#endregion
  }
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();

    if (this.parent?.object3D()) {
      this.parent.object3D().remove(this.object3D());
    } else {
      this.engineService.scene.remove(this.object3D());
    }
  }
}

/** Equal numbers (or tuples of them), whether or not the array is the same instance. */
function sameTransformValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  return a === b;
}
