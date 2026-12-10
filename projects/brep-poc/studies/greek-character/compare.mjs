import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = resolve('artifacts/brep-greek-character');
const asset = async (name, mime) => `data:${mime};base64,${(await readFile(resolve(out, name))).toString('base64')}`;
const models = Object.fromEntries(await Promise.all([
  'reference', 'character', 'character-long-legs', 'character-wide', 'character-short-head',
].map(async name => [name, await asset(`${name}.glb`, 'model/gltf-binary')])));
const concept = await asset('concept-crop.png', 'image/png');

const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  import * as T from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

  const size = 300;
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(size, size);
  const loader = new GLTFLoader();
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-0.57, 0.57, 1.07, -0.07, 0.01, 20);
  const key = new T.DirectionalLight(0xfff4e5, 2.8);
  key.position.set(-2, 4, 5);
  scene.add(key, new T.HemisphereLight(0xfffcf4, 0x9b8d84, 2));
  const white = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  const gl = renderer.getContext();

  function draw(model, view, isMask) {
    camera.position.set(...view).normalize().multiplyScalar(4).add(new T.Vector3(0, 0.5, 0));
    camera.lookAt(0, 0.5, 0);
    renderer.setClearColor(isMask ? 0x000000 : 0xf6f1e8);
    scene.overrideMaterial = isMask ? white : null;
    scene.add(model);
    renderer.render(scene, camera);
    scene.remove(model);
    if (!isMask) return renderer.domElement.toDataURL('image/png');
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }

  function scores(reference, candidate) {
    const bands = [ ['head', 0.60, 1.01], ['torso and arms', 0.36, 0.60],
      ['skirt and hands', 0.21, 0.36], ['legs and feet', -0.01, 0.21] ];
    return Object.fromEntries(bands.map(([name, low, high]) => {
      let expected = 0;
      let extra = 0;
      let missing = 0;
      for (let y = 0; y < size; y++) {
        const height = (y + 0.5) * 1.14 / size - 0.07;
        if (height < low || height >= high) continue;
        for (let x = 0; x < size; x++) {
          const index = (y * size + x) * 4;
          if (reference[index]) {
            expected++;
            if (!candidate[index]) missing++;
          } else if (candidate[index]) extra++;
        }
      }
      return [name, { iou: (expected - missing) / (expected + extra), extra, missing }];
    }));
  }

  function overlay(reference, candidate) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    const image = context.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const source = (y * size + x) * 4;
        const target = ((size - 1 - y) * size + x) * 4;
        const color = reference[source]
          ? (candidate[source] ? [93, 95, 103] : [202, 86, 61])
          : (candidate[source] ? [55, 131, 202] : [246, 241, 232]);
        image.data.set([...color, 255], target);
      }
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function addRow(panels) {
    const row = document.querySelector('main').appendChild(document.createElement('section'));
    for (const [label, source] of panels) {
      const figure = row.appendChild(document.createElement('figure'));
      figure.appendChild(document.createElement('img')).src = source;
      figure.appendChild(document.createElement('figcaption')).textContent = label;
    }
  }

  window.compare = async ({ models, concept }) => {
    const loaded = {};
    for (const [name, source] of Object.entries(models)) {
      const model = (await loader.loadAsync(source)).scene;
      const box = new T.Box3().setFromObject(model);
      const center = box.getCenter(new T.Vector3());
      const span = box.getSize(new T.Vector3());
      loaded[name] = { model, height: span.y };
      model.position.sub(new T.Vector3(center.x, box.min.y, center.z));
    }
    const defaultHeight = loaded.character.height;
    for (const [name, { model, height }] of Object.entries(loaded)) {
      const scale = 1 / (name === 'reference' ? height : defaultHeight);
      model.scale.multiplyScalar(scale);
      model.position.multiplyScalar(scale);
    }

    const threeQuarter = [-0.62, 0.09, 1];
    const front = [0, 0, 1];
    const side = [1, 0, 0];
    const rear = [0, 0, -1];
    const model = name => loaded[name].model;
    const panel = (label, name, view) => [label, draw(model(name), view, false)];
    addRow([['Supplied concept', concept], panel('Generated mesh', 'reference', front),
      panel('Editable B-rep', 'character', threeQuarter)]);
    addRow([panel('Generated · front', 'reference', front), panel('Generated · side', 'reference', side),
      panel('Generated · rear', 'reference', rear)]);
    addRow([panel('Editable · front', 'character', front), panel('Editable · side', 'character', side),
      panel('Editable · rear', 'character', rear)]);
    addRow([panel('Longer legs', 'character-long-legs', threeQuarter), panel('Wider tunic', 'character-wide', threeQuarter),
      panel('Shorter head', 'character-short-head', threeQuarter)]);

    const result = {};
    const overlays = [];
    for (const [name, view] of Object.entries({ Front: front, Side: side, Rear: rear })) {
      const target = draw(model('reference'), view, true);
      const candidate = draw(model('character'), view, true);
      overlays.push([name, overlay(target, candidate)]);
      result[name.toLowerCase()] = { default: scores(target, candidate),
        shortHead: scores(target, draw(model('character-short-head'), view, true)) };
    }
    addRow(overlays);
    await Promise.all(Array.from(document.images, img => img.decode()));
    return result;
  };
` }, bundle: true, write: false });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 910, height: 1400 } });
  await page.setContent(`<!doctype html><style>
    body { margin: 0; background: #ede6da; color: #30281f; font: 16px system-ui; }
    main { width: max-content; } section { display: flex; gap: 3px; margin-bottom: 3px; }
    figure { margin: 0; background: #f6f1e8; }
    img { display: block; width: 300px; height: 300px; object-fit: contain; }
    figcaption { text-align: center; padding: 7px 0 9px; }
  </style><main></main>`);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const scores = await page.evaluate(args => window.compare(args), { models, concept });
  await page.locator('section').first().screenshot({ path: resolve(out, 'comparison.png') });
  await page.locator('main').screenshot({ path: resolve(out, 'views.png') });
  await page.locator('section').last().screenshot({ path: resolve(out, 'silhouette.png') });
  await writeFile(resolve(out, 'silhouette.json'), `${JSON.stringify(scores, null, 2)}\n`);
  for (const [view, { default: regular, shortHead }] of Object.entries(scores)) {
    assert.ok(Number.isFinite(regular.head.iou), `${view}: reference and candidate must render`);
    console.log(view, 'head overlap', regular.head.iou.toFixed(3), 'short head', shortHead.head.iou.toFixed(3));
  }
} finally {
  await browser.close();
}
