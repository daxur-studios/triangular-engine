import { DestroyRef, Injectable, inject } from '@angular/core';
import { Camera, Quaternion, Vector3 } from 'three';
import {
  EngineService,
  ScreenshotService,
  inspectScene,
  type SceneInspectionDetail,
  type SceneInspectionOptions,
  type SceneSnapshot,
} from 'triangular-engine';
import type { AgentTool, AgentToolResult } from './agent-tool.model';
import { AgentToolRegistry, errorResult } from './agent-tool-registry';

/** Names of the read-only tools each engine contributes. */
export const ENGINE_AGENT_TOOL_NAMES = ['scene_inspect', 'engine_telemetry', 'camera_get', 'scene_screenshot'] as const;

const DEFAULT_SCREENSHOT_SIZE = 768;
const MAX_SCREENSHOT_SIZE = 2048;
const DECIMALS = 3;

/** Camera facts returned by `camera_get`. */
export interface EngineAgentCameraState {
  type: string;
  name: string;
  position: { x: number; y: number; z: number };
  /** Unit vector the camera looks along, in world space. */
  forward: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
  fov?: number;
  near?: number;
  far?: number;
  aspect?: number;
  zoom?: number;
}

/**
 * What the engine tools need from one scene. {@link injectEngineAgentTools} builds it
 * from an `EngineService`; tests and custom renderers can supply their own.
 */
export interface EngineAgentTarget {
  /** Name agents pass as `engine` to pick this scene when a page has several. */
  label: string;
  inspect(options: SceneInspectionOptions): SceneSnapshot;
  /** Short markdown performance summary. */
  telemetry(): string;
  camera(): Camera;
  /** Captures the current view, longest side at most `maxSize` px. Omit to disable `scene_screenshot`. */
  screenshot?(options: { maxSize: number; format: 'image/png' | 'image/jpeg' | 'image/webp' }): Promise<Blob>;
}

/** Options for {@link injectEngineAgentTools}. */
export interface EngineAgentToolsOptions {
  /** Name agents use to pick this scene. Defaults to `engine-<instance number>`. */
  label?: string;
  /** Offer `scene_screenshot` for this scene. Defaults to `true`. */
  screenshot?: boolean;
}

/**
 * Registers the engine's read-only agent tools for the `EngineService` of the calling
 * component, and removes this scene from them when the component is destroyed.
 *
 * Call it in the constructor (or a field initializer) of the component that provides
 * `EngineService`. Several scenes on one page share the same four tools; agents pick
 * one with the `engine` input, and the most recently added scene is the default.
 *
 * @returns The label agents use for this scene.
 *
 * @example
 * export class MyScenePage {
 *   readonly agentLabel = injectEngineAgentTools({ label: 'main' });
 * }
 */
export function injectEngineAgentTools(options: EngineAgentToolsOptions = {}): string {
  const engine = inject(EngineService);
  const screenshots = inject(ScreenshotService);
  const host = inject(EngineAgentToolHost);
  const label = options.label ?? `engine-${engine.instance}`;

  const target: EngineAgentTarget = {
    label,
    inspect: (inspectOptions) =>
      inspectScene({ scene: engine.scene, camera: engine.camera, renderer: engine.renderer }, inspectOptions),
    telemetry: () => engine.fpsController.formatTelemetryForAgent(),
    camera: () => engine.camera,
    ...(options.screenshot === false
      ? {}
      : {
          screenshot: ({ maxSize, format }) =>
            screenshots.capture({
              engine,
              format,
              quality: 0.85,
              resolution: fitResolution(engine.width, engine.height, maxSize),
            }),
        }),
  };

  const remove = host.add(target);
  inject(DestroyRef).onDestroy(remove);
  return label;
}

/**
 * Owns the engine tools on the page's {@link AgentToolRegistry}: registers them when
 * the first scene joins and removes them when the last one leaves.
 *
 * Most apps use {@link injectEngineAgentTools} instead of this service.
 */
@Injectable({ providedIn: 'root' })
export class EngineAgentToolHost {
  readonly #registry = inject(AgentToolRegistry);
  readonly #targets: EngineAgentTarget[] = [];
  #unregister: Array<() => void> = [];

  /** Labels of the scenes currently offered to agents, oldest first. */
  get labels(): string[] {
    return this.#targets.map((target) => target.label);
  }

  /**
   * Adds a scene and returns a function that removes it.
   *
   * @throws Error when a scene with the same label is already added.
   */
  add(target: EngineAgentTarget): () => void {
    if (!target.label.trim()) {
      throw new Error('[agent-tools] An engine target needs a non-empty label.');
    }
    if (this.#targets.some((existing) => existing.label === target.label)) {
      throw new Error(`[agent-tools] An engine labelled "${target.label}" is already registered.`);
    }
    this.#targets.push(target);
    if (this.#targets.length === 1) this.#registerTools();
    return () => {
      const index = this.#targets.indexOf(target);
      if (index < 0) return;
      this.#targets.splice(index, 1);
      if (this.#targets.length === 0) {
        for (const unregister of this.#unregister) unregister();
        this.#unregister = [];
      }
    };
  }

  #registerTools(): void {
    this.#unregister = this.#buildTools().map((tool) => this.#registry.register(tool));
  }

  #resolve(input: Record<string, unknown>): EngineAgentTarget | AgentToolResult {
    const requested = input['engine'];
    if (requested === undefined || requested === null || requested === '') {
      return this.#targets[this.#targets.length - 1] ?? errorResult('No engine is registered.');
    }
    const match = this.#targets.find((target) => target.label === requested);
    return match ?? errorResult(`No engine labelled "${String(requested)}". Engines: ${this.labels.join(', ')}.`);
  }

  #engineProperty(): Record<string, unknown> {
    return {
      type: 'string',
      description: 'Scene to use when the page has several. Defaults to the most recently added one.',
    };
  }

  #buildTools(): AgentTool[] {
    const readOnly = { readOnlyHint: true, idempotentHint: true } as const;
    return [
      {
        name: 'scene_inspect',
        description:
          'Lists the objects in the running 3D scene (names, types, world positions, visibility, optional bounds), ' +
          'the camera, renderer draw counts and scene problems such as zero scale or missing materials. ' +
          'Bounded: use maxObjects, nameIncludes or objectId to narrow it.',
        inputSchema: {
          type: 'object',
          properties: {
            engine: this.#engineProperty(),
            detail: {
              type: 'string',
              enum: ['brief', 'standard', 'deep'],
              description: 'brief: 24 objects, standard: 80, deep: 200 and deeper nesting. Defaults to brief.',
            },
            maxObjects: { type: 'integer', minimum: 1, maximum: 500 },
            nameIncludes: { type: 'string', description: 'Only objects whose name contains this text.' },
            objectId: { type: 'string', description: 'Only this object id (from a previous call) and its children.' },
            visibleOnly: { type: 'boolean' },
            includeBounds: { type: 'boolean', description: 'Add world-space bounding boxes.' },
          },
        },
        annotations: readOnly,
        execute: (input) => {
          const target = this.#resolve(input);
          if (!isTarget(target)) return target;
          const snapshot = target.inspect(readInspectOptions(input));
          return { content: [{ type: 'text', text: JSON.stringify(snapshot) }], structuredContent: snapshot };
        },
      },
      {
        name: 'engine_telemetry',
        description:
          'Reports frame rate, frame-time spikes, renderer backend, resolution and draw calls for the running scene, ' +
          'with the likely cause of a slowdown when there is one.',
        inputSchema: { type: 'object', properties: { engine: this.#engineProperty() } },
        annotations: readOnly,
        execute: (input) => {
          const target = this.#resolve(input);
          if (!isTarget(target)) return target;
          return { content: [{ type: 'text', text: target.telemetry() }] };
        },
      },
      {
        name: 'camera_get',
        description: 'Returns the active camera: type, world position, look direction, rotation and lens settings.',
        inputSchema: { type: 'object', properties: { engine: this.#engineProperty() } },
        annotations: readOnly,
        execute: (input) => {
          const target = this.#resolve(input);
          if (!isTarget(target)) return target;
          const state = describeCamera(target.camera());
          return { content: [{ type: 'text', text: JSON.stringify(state) }], structuredContent: state };
        },
      },
      {
        name: 'scene_screenshot',
        description:
          'Captures what the scene camera shows now, without HUD overlays, as an image. ' +
          `Longest side defaults to ${DEFAULT_SCREENSHOT_SIZE} px.`,
        inputSchema: {
          type: 'object',
          properties: {
            engine: this.#engineProperty(),
            maxSize: { type: 'integer', minimum: 64, maximum: MAX_SCREENSHOT_SIZE },
            format: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
          },
        },
        annotations: readOnly,
        execute: async (input) => {
          const target = this.#resolve(input);
          if (!isTarget(target)) return target;
          if (!target.screenshot) return errorResult(`Screenshots are turned off for engine "${target.label}".`);
          const maxSize = clampInt(input['maxSize'], 64, MAX_SCREENSHOT_SIZE, DEFAULT_SCREENSHOT_SIZE);
          const format = readFormat(input['format']);
          const blob = await target.screenshot({ maxSize, format });
          return { content: [{ type: 'image', data: await blobToBase64(blob), mimeType: blob.type || format }] };
        },
      },
    ];
  }
}

/** Reads a camera's world-space state with values rounded for small payloads. */
export function describeCamera(camera: Camera): EngineAgentCameraState {
  camera.updateMatrixWorld(true);
  const position = camera.getWorldPosition(new Vector3());
  const forward = camera.getWorldDirection(new Vector3());
  const quaternion = camera.getWorldQuaternion(new Quaternion());
  const lens = camera as Camera & { fov?: number; near?: number; far?: number; aspect?: number; zoom?: number };
  const state: EngineAgentCameraState = {
    type: camera.type,
    name: camera.name,
    position: roundVector(position),
    forward: roundVector(forward),
    quaternion: {
      x: round(quaternion.x),
      y: round(quaternion.y),
      z: round(quaternion.z),
      w: round(quaternion.w),
    },
  };
  for (const key of ['fov', 'near', 'far', 'aspect', 'zoom'] as const) {
    const value = lens[key];
    if (typeof value === 'number' && Number.isFinite(value)) state[key] = round(value);
  }
  return state;
}

/** Scales a viewport so its longest side is at most `maxSize`, keeping the aspect ratio. */
export function fitResolution(width: number, height: number, maxSize: number): { width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width || 1));
  const safeHeight = Math.max(1, Math.round(height || 1));
  const scale = Math.min(1, maxSize / Math.max(safeWidth, safeHeight));
  return { width: Math.max(1, Math.round(safeWidth * scale)), height: Math.max(1, Math.round(safeHeight * scale)) };
}

function isTarget(value: EngineAgentTarget | AgentToolResult): value is EngineAgentTarget {
  return typeof (value as EngineAgentTarget).inspect === 'function';
}

function readInspectOptions(input: Record<string, unknown>): SceneInspectionOptions {
  const options: SceneInspectionOptions = {};
  const detail = input['detail'];
  if (detail === 'brief' || detail === 'standard' || detail === 'deep') options.detail = detail as SceneInspectionDetail;
  if (input['maxObjects'] !== undefined) options.maxObjects = clampInt(input['maxObjects'], 1, 500, 24);
  if (typeof input['nameIncludes'] === 'string') options.nameIncludes = input['nameIncludes'];
  if (typeof input['objectId'] === 'string') options.objectId = input['objectId'];
  if (typeof input['visibleOnly'] === 'boolean') options.visibleOnly = input['visibleOnly'];
  if (typeof input['includeBounds'] === 'boolean') options.includeBounds = input['includeBounds'];
  return options;
}

function readFormat(value: unknown): 'image/png' | 'image/jpeg' | 'image/webp' {
  return value === 'image/png' || value === 'image/webp' ? value : 'image/jpeg';
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function round(value: number): number {
  const factor = 10 ** DECIMALS;
  return Math.round(value * factor) / factor || 0;
}

function roundVector(vector: Vector3): { x: number; y: number; z: number } {
  return { x: round(vector.x), y: round(vector.y), z: round(vector.z) };
}
