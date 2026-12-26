import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type Vector3Tuple,
} from 'three';
import { EngineModule, EngineService } from 'triangular-engine';
import {
  exportOfflineVideo,
  panesForViewports,
  type IOfflineExportFrame,
  type IOfflineExportProgress,
  type IOfflineExportResult,
} from 'triangular-engine';

/** Pane layouts the lab can measure. */
const LAYOUTS = {
  single: [[0, 0, 1, 1]],
  split: [
    [0, 0, 0.5, 1],
    [0.5, 0, 0.5, 1],
  ],
  quad: [
    [0, 0.5, 0.5, 0.5],
    [0.5, 0.5, 0.5, 0.5],
    [0, 0, 0.5, 0.5],
    [0.5, 0, 0.5, 0.5],
  ],
} as const satisfies Record<string, readonly (readonly [number, number, number, number])[]>;

type LayoutName = keyof typeof LAYOUTS;
type SizeName = 'hd' | '4k' | 'half';

interface IMeasureResult {
  readonly layout: LayoutName;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  /** Duty cycle: 1 = flat out, 4 = one frame of work then three frames of sleep. */
  readonly pacing: number;
  /** Wall time for the whole run, including a GPU flush after every frame. */
  readonly wallMs: number;
  readonly msPerFrame: number;
  /** Average wall time per frame including the pacing sleep: the export's real speed. */
  readonly periodMs: number;
  /** Virtual seconds the run covers at 60 fps. */
  readonly virtualS: number;
  /** Rendered frames the engine reported. Must equal `frames`. */
  readonly renderedFrames: number;
  /** Virtual clock at the last frame, s. */
  readonly virtualClockS: number;
  /** Simulation state that must advance with the virtual clock. */
  readonly probeY: number;
  /** Main-thread timer ticks observed while the export ran; the page must stay responsive. */
  readonly timerTicks: number;
  readonly timerTicksPerS: number;
  /** Extra heavy GPU draws per sleep window, standing in for a game sharing the GPU. */
  readonly contention: number;
}

/**
 * POC: render frames on demand from a virtual clock instead of the animation
 * loop, so wall time (and therefore machine load) never affects motion.
 *
 * The scene never starts its loop. Each `tick(virtualMs)` advances the
 * simulation and renders one frame, so the captured frames are evenly spaced
 * even when the machine renders slower than real time.
 *
 * The low-priority mode spends one frame of work then sleeps `pacing - 1`
 * frame durations, so a game in the foreground keeps its frame rate. The load
 * meter draws a deliberately heavy shader on its own canvas at requestAnimationFrame
 * and reports the FPS it achieves, which is the stand-in for that game.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-offline-render-lab',
  imports: [RouterLink, EngineModule],
  template: `
    <div class="lab-shell">
      <div class="stage-clip">
        <div
          class="stage"
          [style.width.px]="stageWidth()"
          [style.height.px]="stageHeight()"
          [style.transform]="stageTransform()">
          <scene [renderOnlyWhenThisIsTriggered]="'offline-poc'">
            @for (vp of layout(); track $index) {
              <camera
                [viewport]="vp"
                [position]="cameraPositions()[$index]"
                [lookAt]="[0, 1, 0]"
                [far]="400" />
            }

            <ambientLight [intensity]="0.55" />
            <directionalLight [position]="[10, 15, 10]" [intensity]="1.2" />
          </scene>
        </div>
      </div>

      <canvas #loadMeter class="load-meter" [class.on]="loadOn()"></canvas>

      <div class="panel">
        <a routerLink="/">← Examples</a>
        <h2>Offline frame render (POC)</h2>
        <p class="hint">
          The render loop is stopped. Each measured frame advances the simulation
          by a fixed 1/60 s on a virtual clock, then renders. A slow machine
          takes longer but the frames stay evenly spaced.
        </p>

        <label>
          Layout
          <select [value]="layoutName()" (change)="setLayout($any($event.target).value)">
            <option value="single">1 pane</option>
            <option value="split">2 panes</option>
            <option value="quad">4 panes</option>
          </select>
        </label>

        <label>
          Canvas
          <select [value]="sizeName()" (change)="setSize($any($event.target).value)">
            <option value="hd">1920×1080</option>
            <option value="4k">3840×1080</option>
            <option value="half">960×540</option>
          </select>
        </label>

        <label>
          Pacing
          <select [value]="pacing()" (change)="pacing.set(+$any($event.target).value)">
            <option [value]="1">flat out</option>
            <option [value]="2">1 : 1 duty</option>
            <option [value]="4">1 : 3 duty (background)</option>
            <option [value]="8">1 : 7 duty (light)</option>
          </select>
        </label>

        <label>
          GPU load
          <select [value]="contention()" (change)="contention.set(+$any($event.target).value)">
            <option [value]="0">none</option>
            <option [value]="4">4 heavy draws per pause</option>
            <option [value]="16">16 heavy draws per pause</option>
          </select>
        </label>

        <label>
          Frames
          <input type="number" [value]="frames()" (input)="frames.set(+$any($event.target).value)" min="1" max="5000" />
        </label>

        <button (click)="measure()" [disabled]="busy()">
          {{ busy() ? 'Rendering…' : 'Measure' }}
        </button>
        <button (click)="exportVideo()" [disabled]="busy()">
          {{ busy() ? 'Rendering…' : 'Export ' + (frames() / 60).toFixed(1) + ' s video (' + frames() + ' frames)' }}
        </button>
        <div class="row">
          <button (click)="toggleLoad()" class="secondary">
            {{ loadOn() ? 'Stop load meter' : 'Start load meter' }}
          </button>
          <span class="meter">{{ loadFps().toFixed(0) }} fps</span>
        </div>
        <button (click)="resumeLoop()" class="secondary">Resume live loop</button>

        @if (result(); as r) {
          <div class="result">
            <div><b>{{ r.frames }}</b> frames · {{ r.layout }} · {{ r.width }}×{{ r.height }} · 1:{{ r.pacing - 1 }} duty</div>
            <div class="big">{{ r.msPerFrame.toFixed(1) }} ms/frame work</div>
            <div>{{ (1000 / r.msPerFrame).toFixed(1) }} frames/s while working · {{ r.virtualS.toFixed(2) }} s of sim</div>
            <div>period {{ r.periodMs.toFixed(1) }} ms/frame · wall {{ (r.wallMs / 1000).toFixed(1) }} s</div>
            <div>rendered frames: {{ r.renderedFrames }} (must equal {{ r.frames }})</div>
            <div>virtual clock {{ r.virtualClockS.toFixed(2) }} s · probe y {{ r.probeY.toFixed(2) }}</div>
            <div>export ratio {{ (r.virtualS / (r.wallMs / 1000)).toFixed(2) }}× real time · wall {{ (r.wallMs / 1000).toFixed(1) }} s</div>
            <div>page timer ticks during export: {{ r.timerTicks }} ({{ r.timerTicksPerS.toFixed(0) }}/s)</div>
            @if (r.contention > 0) {
              <div>extra GPU draws per pause: {{ r.contention }}</div>
            }
          </div>
        }

        @if (progress(); as p) {
          <div class="result">
            <div class="big">{{ p.framesDone }} / {{ p.frameCount }} frames</div>
            <div>{{ p.virtualS.toFixed(1) }} s of sim · {{ p.workMsPerFrame.toFixed(1) }} ms work · {{ p.periodMsPerFrame.toFixed(1) }} ms period</div>
            <div>elapsed {{ (p.elapsedMs / 1000).toFixed(1) }} s · ETA {{ (p.etaMs / 1000).toFixed(1) }} s</div>
            @if (p.pageHidden) {
              <div>page hidden: the browser throttles timers, so the export may crawl</div>
            }
          </div>
        }

        @if (exportResult(); as r) {
          <div class="result">
            <div class="big">{{ (r.bytes / 1024 / 1024).toFixed(1) }} MB · {{ r.codec }}</div>
            <div>{{ r.frames }} frames · {{ r.durationS.toFixed(2) }} s · {{ r.width }}×{{ r.height }} · {{ r.fps }} fps</div>
            <div>export took {{ (r.wallMs / 1000).toFixed(1) }} s ({{ (r.durationS / (r.wallMs / 1000)).toFixed(2) }}× real time)</div>
            <div>{{ r.workMsPerFrame.toFixed(1) }} ms work · {{ r.periodMsPerFrame.toFixed(1) }} ms period per frame</div>
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: './offline-render-lab-page.component.scss',
  providers: [
    EngineService.provide({ showFPS: false, preferredRenderer: 'webgl', pixelRatio: 1 }),
  ],
  host: { class: 'flex-page' },
})
export class OfflineRenderLabPageComponent {
  private readonly engine = inject(EngineService);
  private readonly destroyRef = inject(DestroyRef);

  readonly layoutName = signal<LayoutName>('split');
  readonly layout = signal<[number, number, number, number][]>(
    LAYOUTS.split.map((v) => [...v] as [number, number, number, number]),
  );
  readonly sizeName = signal<SizeName>('hd');
  readonly pacing = signal(4);
  readonly frames = signal(120);
  readonly busy = signal(false);
  readonly result = signal<IMeasureResult | null>(null);
  readonly progress = signal<IOfflineExportProgress | null>(null);
  readonly exportResult = signal<IOfflineExportResult | null>(null);
  /** Blob URL of the last export, kept alive until the next one replaces it. */
  private lastDownloadUrl: string | undefined;

  readonly stageWidth = signal(1920);
  readonly stageHeight = signal(1080);
  /** Scale the (possibly huge) canvas down to fit the window without changing its layout size. */
  readonly stageTransform = signal('scale(0.5)');

  readonly cameraPositions = signal<Vector3Tuple[]>([
    [8, 6, 8],
    [0, 6, 8],
    [8, 0, 0],
    [0, 8, 0],
  ]);

  readonly loadMeterCanvas = viewChild<ElementRef<HTMLCanvasElement>>('loadMeter');
  readonly loadOn = signal(false);
  readonly loadFps = signal(0);
  readonly contention = signal(0);

  private probe: Mesh | undefined;
  private clockS = 0;
  private readonly spinning: Mesh[] = [];

  private gl?: WebGLRenderingContext;
  private loadRaf = 0;
  private loadFrames: number[] = [];

  constructor() {
    const previousBackground = this.engine.scene.background;
    this.engine.scene.background = new Color('#0a0e27');

    const ambient = new AmbientLight('#ffffff', 0.55);
    const sun = new DirectionalLight('#ffffff', 1.2);
    sun.position.set(10, 15, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 60;
    this.engine.scene.add(ambient, sun);

    // Load stand-in for the catch-lab scene: a planet-sized high-poly sphere
    // plus a shadow-casting light, so the pane cost is representative rather
    // than four boxes.
    const planet = new Mesh(
      new SphereGeometry(60, 256, 128),
      new MeshStandardMaterial({ color: '#1b2a3a', roughness: 0.95 }),
    );
    planet.position.set(0, -62, 0);
    planet.receiveShadow = true;
    this.engine.scene.add(planet);

    const cube = new Mesh(
      new BoxGeometry(2, 2, 2),
      new MeshStandardMaterial({ color: '#ff6b6b', roughness: 0.4 }),
    );
    cube.position.set(-3, 4, 0);
    cube.castShadow = true;

    const sphere = new Mesh(
      new SphereGeometry(1.5, 32, 32),
      new MeshStandardMaterial({ color: '#4ecdc4', roughness: 0.3 }),
    );
    sphere.position.set(3, 3, 0);
    sphere.castShadow = true;

    const torus = new Mesh(
      new TorusGeometry(2, 0.6, 16, 100),
      new MeshStandardMaterial({ color: '#ffa500', roughness: 0.5 }),
    );
    torus.position.set(0, 6, -3);
    torus.castShadow = true;

    const ground = new Mesh(
      new BoxGeometry(30, 0.2, 30),
      new MeshStandardMaterial({ color: '#2c3e50', roughness: 0.9 }),
    );
    ground.position.y = 0;
    ground.receiveShadow = true;

    const probe = new Mesh(
      new BoxGeometry(0.6, 0.6, 0.6),
      new MeshStandardMaterial({ color: '#ffffff' }),
    );
    probe.position.y = 1;
    this.probe = probe;

    this.engine.scene.add(cube, sphere, torus, ground, probe);
    this.spinning.push(cube, sphere, torus);

    // Everything a page advances per frame (physics, autopilot, part poses)
    // hangs off this subscription in the same way.
    this.engine.tick$.subscribe((delta) => {
      for (const mesh of this.spinning) mesh.rotation.y += delta;
      this.clockS += delta;
      probe.position.set(Math.sin(this.clockS) * 4, 1 + Math.sin(this.clockS * 2) * 2, Math.cos(this.clockS) * 4);
    });

    this.destroyRef.onDestroy(() => {
      this.engine.scene.background = previousBackground;
      this.engine.endStepping();
      this.engine.stopLoop();
      cancelAnimationFrame(this.loadRaf);
      this.pacer?.terminate();
    });

    // Scriptable entry point for the browser check.
    (window as any).offlineLab = {
      measure: (opts?: { layout?: LayoutName; size?: SizeName; frames?: number; pacing?: number }) =>
        this.runMeasure(opts ?? {}),
      load: (on: boolean) => (on ? this.startLoad() : this.stopLoad()),
      fps: () => this.loadFps(),
      exportVideo: (opts?: { frames?: number; pacing?: number; bitrate?: number }) => this.exportVideo(opts ?? {}),
    };
  }

  setLayout(name: LayoutName): void {
    this.layoutName.set(name);
    this.layout.set(LAYOUTS[name].map((v) => [...v] as [number, number, number, number]));
  }

  setSize(name: SizeName): void {
    this.sizeName.set(name);
    if (name === '4k') {
      this.stageWidth.set(3840);
      this.stageHeight.set(1080);
      this.stageTransform.set('scale(0.33)');
    } else if (name === 'half') {
      this.stageWidth.set(960);
      this.stageHeight.set(540);
      this.stageTransform.set('scale(1)');
    } else {
      this.stageWidth.set(1920);
      this.stageHeight.set(1080);
      this.stageTransform.set('scale(0.5)');
    }
  }

  measure(): void {
    void this.runMeasure({});
  }

  resumeLoop(): void {
    this.engine.endStepping();
    this.engine.startAnimationLoop();
  }

  /**
   * Export a real clip through the engine helper: one stepped simulation,
   * one pane crop per viewport, WebCodecs encode, WebM file. Frame count and
   * pacing come from the panel.
   */
  async exportVideo(opts: { frames?: number; pacing?: number; bitrate?: number } = {}): Promise<IOfflineExportResult | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.progress.set(null);
    this.result.set(null);
    this.exportResult.set(null);

    const frames = Math.max(1, Math.round(opts.frames ?? this.frames()));
    const pacing = Math.max(1, Math.round(opts.pacing ?? this.pacing()));

    try {
      const result = await exportOfflineVideo(this.engine, {
        frames,
        fps: 60,
        panes: panesForViewports(this.layout()),
        pacing,
        bitrate: opts.bitrate,
        onProgress: (progress) => this.progress.set(progress),
        draw: (frame) => this.drawOverlay(frame),
      });

      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `offline-render-${result.frames}f-${result.width}x${result.height}.webm`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      // Keep the blob URL alive: a large file is still being handed to the
      // browser when a timed revoke fires. Only the previous export's URL is freed.
      if (this.lastDownloadUrl) URL.revokeObjectURL(this.lastDownloadUrl);
      this.lastDownloadUrl = url;

      this.exportResult.set(result);
      return result;
    } finally {
      this.busy.set(false);
    }
  }

  /** Per-frame text in the exported file: frame number, simulation time, and pane labels. */
  private drawOverlay(frame: IOfflineExportFrame): void {
    const { context, width, height, frameIndex, frameCount, timeS, panes } = frame;
    context.save();
    context.font = `${Math.round(height / 54)}px system-ui, sans-serif`;
    context.fillStyle = 'rgba(255, 255, 255, 0.88)';
    context.shadowColor = 'rgba(0, 0, 0, 0.65)';
    context.shadowBlur = 6;
    context.textAlign = 'right';
    context.fillText(`${frameIndex + 1}/${frameCount} · ${timeS.toFixed(2)} s`, width - 24, Math.round(height / 24));
    context.textAlign = 'left';
    if (panes.length > 1) {
      panes.forEach((pane, index) => context.fillText(`pane ${index + 1}`, pane.x + 24, pane.y + Math.round(height / 24)));
    }
    context.restore();
  }

  //#region Load meter

  toggleLoad(): void {
    if (this.loadOn()) this.stopLoad();
    else this.startLoad();
  }

  /**
   * Build the heavy shader once. Draws go to the visible meter canvas when it
   * exists, otherwise to an offscreen canvas, so GPU contention can be applied
   * with or without the meter on screen.
   */
  private ensureLoadGl(): WebGLRenderingContext | undefined {
    if (this.gl) return this.gl;
    const visible = this.loadMeterCanvas()?.nativeElement;
    const canvas = visible ?? document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const gl = canvas.getContext('webgl', { antialias: false, depth: false });
    if (!gl) return undefined;
    this.gl = gl;

    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
    gl.compileShader(vs);

    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(
      fs,
      `precision highp float;
       uniform vec2 res;
       uniform float time;
       void main() {
         vec2 uv = gl_FragCoord.xy / res;
         float acc = 0.0;
         for (int i = 0; i < 800; i++) {
           float f = float(i);
           acc += sin(uv.x * f + time) * cos(uv.y * f - time);
         }
         float v = 0.5 + 0.5 * acc / 800.0;
         gl_FragColor = vec4(v, 0.25 + 0.3 * v, 0.85 - 0.4 * v, 1.0);
       }`,
    );
    gl.compileShader(fs);

    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(program, 'res'), canvas.width, canvas.height);
    return gl;
  }

  /** One full-screen pass of the heavy shader: the stand-in for a game's GPU work. */
  private drawLoad(): void {
    const gl = this.ensureLoadGl();
    if (!gl) return;
    gl.viewport(0, 0, 640, 360);
    gl.uniform1f(gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM)!, 'time'), performance.now() / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private startLoad(): void {
    const canvas = this.loadMeterCanvas()?.nativeElement;
    if (!canvas || this.loadOn()) return;
    if (!this.ensureLoadGl()) return;

    this.loadOn.set(true);
    this.loadFrames = [];

    const draw = (now: number) => {
      this.drawLoad();

      this.loadFrames.push(now);
      while (this.loadFrames.length > 2 && now - this.loadFrames[0] > 1000) this.loadFrames.shift();
      const spanS = (now - this.loadFrames[0]) / 1000;
      if (spanS > 0.25) this.loadFps.set((this.loadFrames.length - 1) / spanS);

      this.loadRaf = requestAnimationFrame(draw);
    };
    this.loadRaf = requestAnimationFrame(draw);
  }

  private stopLoad(): void {
    cancelAnimationFrame(this.loadRaf);
    this.loadRaf = 0;
    this.loadOn.set(false);
    this.loadFps.set(0);
  }

  //#endregion

  //#region Pacing

  private pacer?: Worker;

  /**
   * Sleep without the page's timer chain: a dedicated worker timer keeps
   * running when the page is hidden or occluded, which a `setTimeout` in the
   * page does not. Falls back to a page timer if the worker cannot start.
   */
  private pause(ms: number): Promise<void> {
    const delay = Math.max(0, ms);
    const worker = this.ensurePacer();
    if (!worker) return new Promise((resolve) => setTimeout(resolve, delay));
    return new Promise((resolve) => {
      const onMessage = () => {
        worker.removeEventListener('message', onMessage);
        resolve();
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage(delay);
    });
  }

  private ensurePacer(): Worker | undefined {
    if (this.pacer) return this.pacer;
    try {
      const source = 'self.onmessage = (e) => { setTimeout(() => self.postMessage(1), e.data); };';
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      this.pacer = new Worker(url);
      URL.revokeObjectURL(url);
      return this.pacer;
    } catch {
      return undefined;
    }
  }

  //#endregion

  private async runMeasure(opts: { layout?: LayoutName; size?: SizeName; frames?: number; pacing?: number; contention?: number }): Promise<IMeasureResult | null> {
    if (this.busy()) return null;
    if (opts.layout) this.setLayout(opts.layout);
    if (opts.size) this.setSize(opts.size);
    if (opts.frames) this.frames.set(opts.frames);
    if (opts.pacing !== undefined) this.pacing.set(opts.pacing);
    if (opts.contention !== undefined) this.contention.set(opts.contention);
    this.busy.set(true);
    this.result.set(null);

    // Let the resize observer apply the new canvas size before measuring.
    await new Promise((resolve) => setTimeout(resolve, 400));
    // Angular applies the stage size asynchronously; wait for the engine to see it.
    const expectedWidth = this.stageWidth();
    const expectedHeight = this.stageHeight();
    const deadline = performance.now() + 3000;
    while ((this.engine.width !== expectedWidth || this.engine.height !== expectedHeight) && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    const engine = this.engine;
    engine.stopLoop();

    const gl = (engine.renderer as any).getContext?.() as WebGL2RenderingContext | undefined;
    const px = new Uint8Array(4);
    const frames = Math.max(1, Math.round(this.frames()));
    const pacing = Math.max(1, this.pacing());
    const contention = Math.max(0, this.contention());

    let rendered = 0;
    const sub = engine.renderComplete$.subscribe(() => rendered++);

    const width = engine.width;
    const height = engine.height;
    const stepMs = 1000 / 60;

    // Main-thread responsiveness probe: this timer must keep firing while the
    // export runs, which it cannot if the export blocks the thread.
    let timerTicks = 0;
    const timer = setInterval(() => timerTicks++, 0);

    engine.beginStepping();
    const started = performance.now();
    let workMs = 0;
    for (let i = 0; i < frames; i++) {
      const frameStart = performance.now();
      // One fixed simulation step, then one render: tick$ (physics/animation),
      // lateUpdate$, beforeRender$, draw — the same order as the live loop.
      engine.stepFrame(stepMs);
      // Flush the GPU so the measured cost is real, not just queued.
      gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      workMs += performance.now() - frameStart;

      if (pacing > 1) {
        // Keep the period at `pacing` frame durations: sleep the rest.
        for (let c = 0; c < contention; c++) this.drawLoad();
        await this.pause((performance.now() - frameStart) * (pacing - 1));
      }
    }
    const wallMs = performance.now() - started;
    engine.endStepping();
    clearInterval(timer);
    sub.unsubscribe();

    const result: IMeasureResult = {
      layout: this.layoutName(),
      width,
      height,
      frames,
      pacing,
      wallMs,
      msPerFrame: workMs / frames,
      periodMs: wallMs / frames,
      virtualS: frames / 60,
      renderedFrames: rendered,
      virtualClockS: engine.elapsedTime$.value,
      probeY: this.probe?.position.y ?? Number.NaN,
      timerTicks,
      timerTicksPerS: timerTicks / (wallMs / 1000),
      contention,
    };

    this.result.set(result);
    this.busy.set(false);
    return result;
  }
}
