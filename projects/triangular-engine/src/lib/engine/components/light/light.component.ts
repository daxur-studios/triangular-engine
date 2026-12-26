import {
  ChangeDetectionStrategy,
  Component,
  WritableSignal,
  effect,
  input
} from '@angular/core';
import {
  ColorRepresentation,
  DirectionalLight,
  Light,
  OrthographicCamera,
  PointLight,
  SpotLight
} from 'three';

import {
  Object3DComponent
} from '../object-3d/object-3d.component';

/** Light that can cast shadows */
type ShadowCastingLight = PointLight | DirectionalLight | SpotLight;

/** Abstract base class for lights components */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  selector: 'light',
  template: `<ng-content></ng-content>`,
})
export abstract class LightComponent extends Object3DComponent {
  public override emoji = '💡';

  readonly color = input<string | ColorRepresentation>('#ffffff');
  readonly intensity = input<number>(1);
  readonly shadow = input<LightShadowParams>();

  abstract override readonly object3D: WritableSignal<Light>;

  get light() {
    return this.object3D;
  }

  constructor() {
    super();
    this.#initShadow();
  }

  #initShadow() {
    effect(() => {
      const shadowParams = this.shadow();
      if (!shadowParams) {
        return;
      }

      const pointLight = this.light() as ShadowCastingLight;

      const setterFactory: {
        [key in keyof Required<LightShadowParams>]?: (
          value: LightShadowParams[key],
        ) => void;
      } = {
        mapSize: (value) => {
          pointLight.shadow?.mapSize.set(value?.[0] || 512, value?.[1] || 512);
        },
        cameraNear: (value) => {
          if (!pointLight.shadow) return;
          (pointLight.shadow.camera as OrthographicCamera).near = value ?? 0.1;
        },
        cameraFar: (value) => {
          if (!pointLight.shadow) return;
          (pointLight.shadow.camera as OrthographicCamera).far = value ?? 1000;
        },
        cameraHalfExtent: (value) => {
          const camera = pointLight.shadow?.camera;
          if (!(camera instanceof OrthographicCamera) || value === undefined) {
            return;
          }
          camera.left = -value;
          camera.right = value;
          camera.top = value;
          camera.bottom = -value;
        },
        bias: (value) => {
          if (!pointLight.shadow) return;
          pointLight.shadow.bias = value ?? 0;
        },
        normalBias: (value) => {
          if (!pointLight.shadow) return;
          pointLight.shadow.normalBias = value ?? 0;
        },
      };

      const keys: (keyof Required<LightShadowParams>)[] = Object.keys(
        shadowParams,
      ) as any;

      keys.forEach((key) => {
        if (!pointLight.shadow) {
          return;
        }

        setterFactory[key]?.(shadowParams[key] as any);
      });

      // near/far/half-extent silently do nothing without a projection rebuild.
      pointLight.shadow?.camera?.updateProjectionMatrix();
    });
  }
}

// @Component({
//   selector: 'ambientLight',
//   template: `<ng-content></ng-content>`,

//   standalone: true,
//   imports: [],
//   providers: [provideObject3DComponent(AmbientLightComponent)],
// })
// export class AmbientLightComponent extends LightComponent {
//   override readonly object3D = signal(new AmbientLight());

//   constructor() {
//     super();

//     effect(() => {
//       this.light().color.set(this.color());
//     });

//     effect(() => {
//       this.light().intensity = this.intensity();
//     });
//   }
// }

// @Component({
//   selector: 'directionalLight',
//   template: `<ng-content></ng-content>`,

//   standalone: true,
//   imports: [],
//   providers: [provideObject3DComponent(DirectionalLightComponent)],
// })
// export class DirectionalLightComponent extends LightComponent {
//   public readonly normalizedPosition = computed(() => {
//     const position = this.light().position;
//     this.position();

//     return position.clone().normalize();
//   });

//   constructor() {
//     super();

//     effect(() => {
//       this.light().castShadow = true;
//     });

//     effect(() => {
//       this.light().color.set(this.color());
//     });

//     effect(() => {
//       this.light().intensity = this.intensity();
//     });
//   }
// }

// @Component({
//   selector: 'pointLight',
//   template: `<ng-content></ng-content>`,

//   standalone: true,
//   imports: [],
//   providers: [provideObject3DComponent(PointLightComponent)],
// })
// export class PointLightComponent extends LightComponent {
//   readonly distance = input<number>(0);
//   readonly decay = input<number>(1);

//   constructor() {
//     super();

//     effect(() => {
//       this.light().color.set(this.color());
//     });

//     effect(() => {
//       this.light().intensity = this.intensity();
//     });

//     effect(() => {
//       this.light().distance = this.distance();
//     });

//     effect(() => {
//       this.light().decay = this.decay();
//     });
//   }

//   override ngOnDestroy(): void {
//     super.ngOnDestroy();
//     this.light().dispose();
//   }
// }

export type LightShadowParams = {
  /** Width and height of the shadow map. Default is 1024 for better quality shadows. */
  mapSize?: [width: number, height: number]; // e.g., [1024,1024] (try 2048 if needed)
  /**
   * Half-extent (world units) of an orthographic shadow camera's frustum:
   * left/right/top/bottom become ±value. Directional lights only — ignored
   * for perspective shadow cameras (point/spot). Shadow-map texel density is
   * mapSize / (2 × halfExtent), so a small extent around the subject beats a
   * large one covering the whole scene.
   */
  cameraHalfExtent?: number;
  /** Near clipping plane for shadow camera. Default is 1e-4 for tight frustum. */
  cameraNear?: number; // e.g., 1e-4
  /** Far clipping plane for shadow camera. Default is 2.0, just enough to cover receivers. */
  cameraFar?: number; // e.g., 2.0
  /** Shadow bias to reduce artifacts. Tweak between -1e-5 and -5e-4 as needed. */
  bias?: number; // e.g., -1e-4
  /** Normal bias helps with shadow acne on PBR materials. */
  normalBias?: number; // e.g., 0.02
};
