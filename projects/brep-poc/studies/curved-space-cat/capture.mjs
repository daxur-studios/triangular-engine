import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = resolve('artifacts/brep-space-cat-curved');
const mode = process.argv[2] ?? 'body';
const input = async (file, mime) =>
  `data:${mime};base64,${(await readFile(resolve(out, file))).toString('base64')}`;
const image = file => input(file, 'image/png');
const glb = file => input(file, 'model/gltf-binary');

const side = [0, 0, 1];
const front = [1, 0, 0];
const angle = [1, 0.22, 1.2];
const body = (label, variant, view) => glb(variant).then(source => [label, source, view, 0.32]);
const bodyViews = [
  [['Concept · side', await image('right.png')], await body('Default · side', 'body.glb', side), await body('Longer · side', 'body-long.glb', side)],
  [await body('Default · front', 'body.glb', front), await body('Default · three-quarter', 'body.glb', angle),
    await body('Fuller · three-quarter', 'body-wide.glb', angle)],
];

let rows = bodyViews;
if (mode === 'orientation') {
  const source = await glb(process.argv[3] ?? 'generated-reference.glb');
  rows = [
    [['+X', source, [1, 0, 0]], ['+Z', source, [0, 0, 1]], ['−X', source, [-1, 0, 0]], ['−Z', source, [0, 0, -1]]],
  ];
} else if (mode === 'comparison') {
  const single = await glb('front-only.glb');
  const multi = await glb('multiview.glb');
  const axes = (process.argv[3] ?? 'z,z').split(',');
  const directions = key => ({ x: [[1, 0, 0], [0, 0, 1]], z: [[0, 0, 1], [-1, 0, 0]],
    '-x': [[-1, 0, 0], [0, 0, -1]], '-z': [[0, 0, -1], [1, 0, 0]] })[key];
  const names = ['Front', 'Side', 'Rear'];
  rows = await Promise.all(['front.png', 'right.png', 'back.png'].map(async (file, index) => {
    const view = axis => directions(axis)[index] ?? directions(axis)[0].map(value => -value);
    return [
      [`Concept · ${names[index]}`, await image(file)],
      ['Front image only', single, view(axes[0])],
      ['Front + side + rear', multi, view(axes[1])],
    ];
  }));
}

const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import * as T from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    const loader = new GLTFLoader();
    const cache = new Map();
    const size = 300;
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size);
    renderer.setClearColor('#202634');
    window.renderRows = async (rows, lockViewScale) => {
      for (const row of rows) {
        const strip = document.body.appendChild(document.createElement('section'));
        for (const [label, source, vector, frame] of row) {
          const figure = strip.appendChild(document.createElement('figure'));
          const pic = figure.appendChild(document.createElement('img'));
          figure.appendChild(document.createElement('figcaption')).textContent = label;
          if (!vector) {
            pic.src = source;
            continue;
          }
          if (!cache.has(source)) cache.set(source, (await loader.loadAsync(source)).scene);
          const model = cache.get(source).clone();
          const box = new T.Box3().setFromObject(model);
          const span = box.getSize(new T.Vector3());
          const horizontal = Math.abs(vector[0]) > 0 && Math.abs(vector[2]) > 0
            ? Math.hypot(span.x, span.z) : (vector[2] === 0 ? span.z : span.x);
          const half = frame ?? (lockViewScale ? Math.max(span.y, span.x, span.z) : Math.max(horizontal, span.y)) * 0.58;
          const focus = box.getCenter(new T.Vector3());
          const camera = new T.OrthographicCamera(-half, half, half, -half, 0.01, 50);
          camera.position.copy(focus).add(new T.Vector3(...vector).normalize().multiplyScalar(4));
          camera.lookAt(focus);
          const scene = new T.Scene();
          const key = new T.DirectionalLight(0xffebdf, 2.5);
          key.position.copy(camera.position).add(new T.Vector3(0, 2, 0));
          scene.add(model, new T.HemisphereLight(0xfff5ea, 0x8396bd, 1.75), key);
          renderer.render(scene, camera);
          pic.src = renderer.domElement.toDataURL('image/png');
        }
      }
      await Promise.all(Array.from(document.images, img => img.decode()));
    };
  ` },
  bundle: true,
  write: false,
});

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 1150 } });
  await page.setContent(`<!doctype html><style>
    body { margin: 0; background: #111722; color: #f2f5fb; font: 16px system-ui; }
    main { width: max-content; } section { display: flex; }
    figure { margin: 0; border: 1px solid #303848; }
    img { display: block; width: 300px; height: 300px; }
    figcaption { text-align: center; padding: 9px 0; }
  </style>`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ rows, mode }) => window.renderRows(rows, mode === 'comparison'), { rows, mode });
  await page.evaluate(() => {
    const main = document.body.appendChild(document.createElement('main'));
    main.append(...document.querySelectorAll('section'));
  });
  await page.locator('main').screenshot({ path: resolve(out, `${mode}.png`) });
} finally {
  await browser.close();
}
