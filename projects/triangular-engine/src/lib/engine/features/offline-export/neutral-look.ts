import { Color, Material, Mesh, MeshLambertMaterial, Object3D, Scene } from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';

/** Grey level from 0 (black) to 1 (white), `'hide'` to leave the object out, or `'keep'` for its own material. */
export type NeutralTone = number | 'hide' | 'keep';

/** Options for {@link NeutralLook}. */
export interface INeutralLookOptions {
  /**
   * Overrides the automatic tone for one object. Return `undefined` to use the default: a grey taken from the
   * material's colour, with lines, points, sprites, wireframes and see-through surfaces hidden.
   */
  readonly toneFor?: (object: Object3D, material: Material) => NeutralTone | undefined;
  /** Grey level of the sky. Default 0.75. */
  readonly background?: number;
}

/** Darkest and lightest automatic greys. The gap to black and white leaves room for shading and shadows. */
const TONE_RANGE = [0.2, 0.85] as const;
const DEFAULT_BACKGROUND = 0.75;
/** Scene slots that would tint the grey pass. WebGPU scenes can also hold these in nodes, which win over the plain ones. */
const SCENE_SLOTS = ['background', 'environment', 'fog', 'backgroundNode', 'environmentNode', 'fogNode'] as const;

/** Shader parts that decide where a surface is and how it catches light, as opposed to its colour. */
const SHAPE_NODES = ['positionNode', 'normalNode', 'maskNode'] as const;

type Drawable = Object3D & { material?: Material | Material[]; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
type Coloured = Material & { color?: Color; wireframe?: boolean; isNodeMaterial?: boolean };
type Grey = MeshLambertMaterial | MeshLambertNodeMaterial;

/**
 * Draws a scene in matte grey: a layout pass for video-to-video tools that take camera, shape and motion from the
 * game and get their look from somewhere else. Lights and shadows stay. Overlay lines and glow do not leak in.
 *
 * The swap is reversible, so the colour and grey frames can come from the same frozen instant:
 *
 * ```ts
 * const grey = new NeutralLook({ toneFor: (o) => (o.name === 'smoke' ? 'hide' : undefined) });
 * engine.stepFrame(1000 / 24); // colour frame: copy the canvas
 * grey.render(engine.scene, () => engine.renderer!.render(engine.scene, engine.camera)); // copy it again
 * grey.dispose();
 * ```
 *
 * Grey materials are cached per source material. Node materials keep their position, normal and mask nodes, so displaced
 * terrain and waves keep their shape. Materials that move vertices only through `vertexNode` or custom GLSL are drawn
 * undisplaced. Texture and vertex-colour paint is dropped: such a surface gets one flat grey.
 */
export class NeutralLook {
  readonly #options: INeutralLookOptions;
  readonly #greys = new Map<Material, Grey>();
  #undo: (() => void)[] = [];

  constructor(options: INeutralLookOptions = {}) {
    this.#options = options;
  }

  /** Runs `draw` with the grey look applied. The original look is back afterwards, even if `draw` throws. */
  render(scene: Scene, draw: () => void): void {
    this.apply(scene);
    try {
      draw();
    } finally {
      this.restore();
    }
  }

  /** Swaps the scene to grey until {@link restore}. Applying again first restores the previous swap. */
  apply(scene: Scene): void {
    this.restore();
    const slots = scene as unknown as Record<string, unknown>;
    for (const slot of SCENE_SLOTS) {
      const value = slots[slot];
      if (value == null) continue;
      slots[slot] = null;
      this.#undo.push(() => (slots[slot] = value));
    }
    const background = scene.background;
    scene.background = greyColour(this.#options.background ?? DEFAULT_BACKGROUND);
    // Runs before the slot's own restore only when the slot was empty; order does not matter otherwise.
    this.#undo.unshift(() => (scene.background = background));

    scene.traverse((object) => this.#swap(object));
  }

  /** Puts back every material, layer and backdrop changed by {@link apply}. Safe to call twice. */
  restore(): void {
    const undo = this.#undo;
    this.#undo = [];
    for (const step of undo) step();
  }

  /** Restores the scene and frees the cached grey materials. */
  dispose(): void {
    this.restore();
    for (const grey of this.#greys.values()) grey.dispose();
    this.#greys.clear();
  }

  #swap(object: Drawable): void {
    const original = object.material;
    if (!original) return;
    const parts = Array.isArray(original) ? original : [original];
    const tones = parts.map((material) => this.#tone(object, material));
    if (tones.every((tone) => tone === 'hide')) {
      // Layers are per object. `visible = false` would also hide its children.
      const mask = object.layers.mask;
      object.layers.mask = 0;
      this.#undo.push(() => (object.layers.mask = mask));
      return;
    }
    if (!(object as Partial<Mesh>).isMesh) return;
    const swapped = parts.map((material, i) => this.#grey(material, tones[i]));
    object.material = Array.isArray(original) ? swapped : swapped[0];
    this.#undo.push(() => (object.material = original));
  }

  #tone(object: Drawable, material: Coloured): NeutralTone {
    const chosen = this.#options.toneFor?.(object, material);
    if (chosen !== undefined) return chosen;
    if (object.isLine || object.isPoints || object.isSprite) return 'hide';
    if (material.wireframe || material.transparent || !material.depthWrite) return 'hide';
    const [low, high] = TONE_RANGE;
    const level = material.color?.isColor ? luminanceSrgb(material.color) : 0.5;
    return low + (high - low) * level;
  }

  #grey(material: Coloured, tone: NeutralTone): Material {
    if (tone === 'keep') return material;
    let grey = this.#greys.get(material);
    if (!grey) {
      // A classic material does not evaluate `positionNode`, so shader-displaced terrain and sea would vanish.
      grey = material.isNodeMaterial ? new MeshLambertNodeMaterial() : new MeshLambertMaterial();
      if (material.isNodeMaterial) {
        const from = material as unknown as Record<string, unknown>;
        const to = grey as unknown as Record<string, unknown>;
        for (const key of SHAPE_NODES) if (from[key]) to[key] = from[key];
      }
      this.#greys.set(material, grey);
    }
    grey.side = material.side;
    // One group of a multi-material mesh can be hidden on its own.
    grey.visible = material.visible && tone !== 'hide';
    if (typeof tone === 'number') grey.color.copy(greyColour(tone));
    return grey;
  }
}

/** Perceived brightness, 0 to 1: the grey a colour turns into when a picture is desaturated. */
function luminanceSrgb(color: Color): number {
  const linear = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return new Color(linear, linear, linear).convertLinearToSRGB().r;
}

function greyColour(level: number): Color {
  return new Color(level, level, level).convertSRGBToLinear();
}
