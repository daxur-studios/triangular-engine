import {
  BoxGeometry, Color, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, Points, Scene, Sprite, type Object3D,
} from 'three';
import { MeshLambertNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { NeutralLook, type NeutralTone } from './neutral-look';

const geometry = new BoxGeometry();
const greyOf = (mesh: Mesh) => (mesh.material as MeshLambertMaterial).color;

describe('NeutralLook', () => {
  let scene: Scene;
  let look: NeutralLook;
  const add = <T extends Object3D>(object: T): T => {
    scene.add(object);
    return object;
  };
  beforeEach(() => {
    scene = new Scene();
    look = new NeutralLook();
  });
  afterEach(() => look.dispose());

  it('draws surfaces in grey and keeps light and dark paint apart', () => {
    const white = add(new Mesh(geometry, new MeshStandardMaterial({ color: '#ffffff' })));
    const navy = add(new Mesh(geometry, new MeshStandardMaterial({ color: '#0a1a44' })));
    look.apply(scene);
    for (const mesh of [white, navy]) {
      const c = greyOf(mesh);
      expect(c.r).toBe(c.g);
      expect(c.g).toBe(c.b);
    }
    expect(greyOf(white).r).toBeGreaterThan(greyOf(navy).r * 3);
  });

  it('hides lines, points, sprites, wireframes and glow without hiding their children', () => {
    const line = add(new LineSegments(geometry, new LineBasicMaterial()));
    const child = new Mesh(geometry, new MeshStandardMaterial());
    line.add(child);
    const hidden = [
      line, add(new Points(geometry)), add(new Sprite()),
      add(new Mesh(geometry, new MeshBasicMaterial({ wireframe: true }))),
      add(new Mesh(geometry, new MeshBasicMaterial({ transparent: true }))),
      add(new Mesh(geometry, new MeshBasicMaterial({ depthWrite: false }))),
    ];
    look.apply(scene);
    for (const object of hidden) expect(object.layers.mask).toBe(0);
    expect(line.visible).toBeTrue();
    expect(child.layers.mask).toBe(1);
  });

  for (const background of [new Color('blue'), null]) {
    it(`restores materials, layers and a ${background ? 'set' : 'missing'} backdrop when drawing throws`, () => {
      const material = new MeshStandardMaterial({ color: 'red' });
      const mesh = add(new Mesh(geometry, material));
      const line = add(new LineSegments(geometry, new LineBasicMaterial()));
      line.layers.set(3);
      const mask = line.layers.mask;
      scene.background = background;
      const draw = () => look.render(scene, () => {
        expect(mesh.material as unknown).not.toBe(material);
        expect(scene.background).not.toBe(background);
        throw new Error('draw failed');
      });
      expect(draw).toThrowError('draw failed');
      expect(mesh.material).toBe(material);
      expect(line.layers.mask).toBe(mask);
      expect(scene.background).toBe(background);
    });
  }

  it('applying twice still restores the original', () => {
    const material = new MeshStandardMaterial();
    const mesh = add(new Mesh(geometry, material));
    look.apply(scene);
    const first = mesh.material as unknown;
    look.apply(scene);
    expect(mesh.material as unknown).toBe(first);
    look.restore();
    look.restore();
    expect(mesh.material).toBe(material);
  });

  it('lets the caller choose a tone, keep an object or hide it', () => {
    const tones: Record<string, NeutralTone> = { sea: 0.5, logo: 'keep', smoke: 'hide' };
    look = new NeutralLook({ toneFor: (o) => tones[o.name] });
    const [sea, logo, smoke] = ['sea', 'logo', 'smoke'].map((name) => {
      const mesh = add(new Mesh(geometry, new MeshStandardMaterial()));
      mesh.name = name;
      return mesh;
    });
    const own = logo.material;
    look.apply(scene);
    expect(greyOf(sea).clone().convertLinearToSRGB().r).toBeCloseTo(0.5, 3);
    expect(logo.material).toBe(own);
    expect(smoke.layers.mask).toBe(0);
  });

  it('keeps vertex displacement and swaps each part of a multi-material mesh', () => {
    const wave = new MeshStandardNodeMaterial();
    wave.positionNode = vec3(0, 1, 0);
    wave.colorNode = vec3(0, 0, 1);
    const glass = new MeshBasicMaterial({ transparent: true });
    const parts = [wave, glass];
    const mesh = new Mesh(geometry, parts);
    scene.add(new Group().add(mesh));
    look.apply(scene);
    const [a, b] = mesh.material as unknown as MeshLambertNodeMaterial[];
    expect(a.isNodeMaterial).toBeTrue(); // a classic material would ignore the displacement
    expect(a.positionNode).toBe(wave.positionNode);
    expect(a.colorNode).toBeNull();
    expect(b.visible).toBeFalse();
    look.restore();
    expect(mesh.material as unknown).toBe(parts);
  });
});
