import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { BackSide, Mesh, PerspectiveCamera, SphereGeometry, Vector3 } from 'three';
import {
  cameraPosition,
  color,
  dot,
  float,
  mix,
  mx_noise_float,
  normalize,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { EngineModule, EngineService } from 'triangular-engine';
import { WorldAtmosphere } from 'triangular-engine/atmosphere';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-plane-atmosphere',
  imports: [EngineModule],
  providers: [
    EngineService.provide({
      showFPS: true,
      gpuTiming: true,
      preferredRenderer: 'webgpu',
      webGpuRendererParameters: { antialias: false, trackTimestamp: true },
    }),
  ],
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <ng-template portalTarget="overlay" lane="bottomStart">
        <section>
          <strong>Infinite coast</strong> · {{ (east() / 1000).toFixed(1) }} km east
          <div>
            <button (click)="fly.set(!fly())" [attr.aria-pressed]="fly()">
              {{ fly() ? 'Stop' : 'Fly east' }}
            </button>
            <button (click)="high.set(!high())">{{ high() ? 'Horizon' : 'Overhead' }}</button>
            <button (click)="air.set(!air())" [attr.aria-pressed]="air()">Atmosphere</button>
          </div>
          <div>
            <button (click)="cycle.set(!cycle())" [attr.aria-pressed]="cycle()">Day / night</button>
            @if (cycle()) {
              <button (click)="play.set(!play())">{{ play() ? 'Pause' : 'Play' }}</button>
              <label
                ><input
                  type="range"
                  min="0"
                  max="23.99"
                  step="0.01"
                  aria-label="Solar time"
                  [value]="hour()"
                  (input)="play.set(false); hour.set(+$any($event.target).value)"
                />
                {{ hour().toFixed(1) }} h</label
              >
            }
          </div>
          @if (air()) {
            <div>
              <label
                >Scatter {{ strength().toFixed(1) }}×
                <input
                  type="range"
                  aria-label="Scattering strength"
                  min="0"
                  max="3"
                  step="0.1"
                  [value]="strength()"
                  (input)="strength.set(+$any($event.target).value)"
                />
              </label>
            </div>
          }
          <div>
            <a href="/planet-showcase?seed=17&detail=world">Sphere</a> ·
            <a href="/cylinder-coast">Cylinder</a>
          </div>
        </section>
      </ng-template>
    </scene>
  `,
  styles: `
    section {
      pointer-events: auto;
      color: #eafaff;
      background: #061628e8;
      border-radius: 12px;
      padding: 15px;
      font: 14px system-ui;
      font-variant-numeric: tabular-nums;
    }
    strong {
      font-size: 18px;
    }
    div {
      margin-top: 10px;
    }
    a {
      color: #a5e3ff;
    }
    input {
      vertical-align: middle;
      accent-color: #82e0d0;
    }
    button {
      border: none;
      background: #28465d;
      color: white;
      padding: 6px 10px;
      border-radius: 6px;
      margin-right: 5px;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      background: #82e0d0;
      color: #082332;
    }
  `,
})
export class PlaneAtmosphereComponent {
  readonly engine = inject(EngineService);
  readonly hour = signal(6.3);
  readonly high = signal(false);
  readonly play = signal(false);
  readonly fly = signal(false);
  readonly cycle = signal(true);
  readonly air = signal(true);
  readonly strength = signal(1);
  readonly east = signal(0);
  readonly atmosphere = new WorldAtmosphere({ kind: 'plane', periodM: 120000 });

  constructor() {
    const engine = this.engine,
      weather = this.atmosphere;
    const localSun = uniform(new Vector3());
    const origin = uniform(new Vector3());
    const sky = new Mesh(new SphereGeometry(100, 32, 16), new MeshBasicNodeMaterial({ side: BackSide }));
    // Intersect the whole horizontal plane analytically. Keep scene coordinates near zero
    // while the observer moves through the procedural world.
    const ray = normalize(positionWorld.sub(cameraPosition));
    const distance = origin.y.div(ray.y.negate().max(0.0001)).min(1000000);
    const point = origin.add(ray.mul(distance));
    const phase = dot(ray, localSun);
    const skyLight = weather.sky(localSun.y, ray.y, phase);
    const here = weather.elevation(ray.mul(distance));
    const p = point.mul(0.00016);
    const broad = mx_noise_float(p);
    const hills = broad.add(mx_noise_float(p.mul(4)).mul(0.32)).add(mx_noise_float(p.mul(19)).mul(0.09));
    const land = mix(
      color('#e6cf92'),
      mix(color('#306a48'), color('#a2a36c'), hills),
      smoothstep(0.01, 0.085, hills),
    );
    const glint = dot(ray, vec3(localSun.x, localSun.y.negate(), localSun.z))
      .max(0)
      .pow(140);
    const sea = mix(color('#092e55'), color('#2198a3'), smoothstep(-0.28, 0, hills)).add(glint.mul(0.9));
    const base = mix(sea, land, smoothstep(-0.008, 0.008, hills));
    const path = distance.mul(float(12000).div(origin.y.max(12000))).min(120000);
    const surface = weather.scatter(weather.illuminate(base, here), here, path, phase);
    // Beyond the local air column the observer sees sky, even when a
    // distant strip of ground has already passed into the next day.
    sky.material.colorNode = mix(surface, skyLight, smoothstep(-0.105, -0.025, ray.y));
    engine.scene.add(sky);
    let last = performance.now();
    const observer = new Vector3();
    const sub = engine.lateUpdate$.subscribe(() => {
      const camera = engine.camera;
      if (!(camera instanceof PerspectiveCamera)) return;
      const now = performance.now(),
        seconds = (now - last) / 1000;
      last = now;
      if (this.cycle() && this.play()) this.hour.update((t) => (t + seconds * 0.4) % 24);
      if (this.fly()) this.east.update((x) => x + seconds * 1600);
      camera.position.set(0, 0, 0);
      camera.up.set(0, 1, 0);
      camera.lookAt(1, this.high() ? -100 : -0.19, 0);
      camera.fov = 65;
      camera.near = 1;
      camera.far = 200;
      camera.updateProjectionMatrix();
      origin.value.set(this.east(), this.high() ? 47000 : 1100, 0);
      observer.copy(origin.value);
      weather.setOrigin(observer.x, observer.z);
      weather.density.value = this.strength();
      weather.air.value = Number(this.air());
      weather.setTime(this.hour(), this.cycle());
      weather.sunAt(observer, localSun.value);
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      sky.removeFromParent();
      sky.geometry.dispose();
      sky.material.dispose();
    });
  }
}
