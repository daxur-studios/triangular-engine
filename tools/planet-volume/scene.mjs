import '@angular/compiler';
import * as T from 'three/webgpu';
import { color, dot, length, mix, mx_fractal_noise_float, normalWorld, positionWorld, sin, smoothstep } from 'three/tsl';
import { createTerrainVolumeGeometry } from 'triangular-engine/terrain';
import { grid, sites, local, bore, durations } from './landscape.mjs';

const renderer = new T.WebGPURenderer({ antialias: true, reversedDepthBuffer: true });
await renderer.init();
if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU required');
renderer.setSize(1280, 720);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
document.body.append(renderer.domElement);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(52, 16 / 9, 0.2, 6200);
const sun = new T.DirectionalLight(0xffefce, 2.85);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.45;
sun.shadow.bias = -0.0002;
scene.add(new T.AmbientLight(0xffe5d8, 0.85), sun, sun.target);
scene.background = new T.Color();
scene.fog = new T.FogExp2(0xaac9dc, 0);

const material = new T.MeshStandardNodeMaterial();
const p = positionWorld, h = length(p).sub(grid.radiusM);
const rocky = mx_fractal_noise_float(p.mul(0.063), 4);
const rows = h.mul(0.55).add(rocky.mul(1.7)).add(sin(p.z.mul(0.047)).mul(2.5));
const bands = sin(rows).mul(0.28).add(sin(rows.mul(0.33)).mul(0.17)).add(0.5);
const red = mix(color(0x9b4836), color(0xe38553), bands);
const dark = mix(color(0x3a303c), color(0x756060), bands);
const rock = mix(red, dark, smoothstep(0.46, 0.81, sin(p.x.mul(0.017).add(p.z.mul(0.013)))));
const flat = smoothstep(0.69, 0.96, dot(normalWorld, p.normalize()));
const top = mix(rock, color(0xf1bf7c), flat.mul(0.74));
const beach = mix(color(0xf5c996), top, smoothstep(0, 6, h));
const grit = mx_fractal_noise_float(p.mul(0.92), 4);
material.colorNode = beach.mul(rocky.mul(0.22).add(grit.mul(0.19)).add(1)).mul(mix(0.43, 1, smoothstep(-0.9, 0.3, dot(normalWorld, p.normalize()))));
const sea = new T.Mesh(new T.SphereGeometry(grid.radiusM, 256, 128), new T.MeshStandardMaterial({ color: 0x168a98, roughness: 0.42 }));
sea.receiveShadow = true;
scene.add(sea);
const tiles = new Map();
const worker = new Worker('/generate.js', { type: 'module' });
function prepare(edits) {
  return new Promise((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({ data: { batch, generationMs } }) => {
      console.log('Generated', batch.length, 'tiles in', generationMs, 'ms');
      resolve(batch.map(({ tile, mesh }) => {
        const key = [tile.root, tile.i, tile.j].join('/');
        const object = new T.Mesh(createTerrainVolumeGeometry(mesh), material);
        object.position.fromArray(mesh.anchorM);
        object.receiveShadow = object.castShadow = true;
        return { key, object };
      }));
    };
    worker.postMessage(edits);
  });
}

function install(batch) {
  for (const { key, object } of batch) {
    tiles.get(key)?.removeFromParent();
    scene.add(object);
    tiles.set(key, object);
  }
}

const initial = await prepare([]);
install(initial);
console.log('Triangles', initial.reduce((sum, { object }) => sum + object.geometry.index.count / 3, 0));
const cut = await prepare([bore]);
if (cut.length !== 4) throw Error('Expected exactly four affected tiles');
const before = cut.map(({ key }) => ({ key, object: tiles.get(key) }));
let opened = false;
const hud = document.createElement('div');
hud.style = 'position:absolute;top:28px;left:32px;padding:14px 22px;background:#102539ec;border-left:5px solid #f8b855;color:white;font:600 25px Segoe UI';
document.body.append(hud);
const caption = document.createElement('div');
caption.style = 'position:absolute;bottom:26px;right:30px;padding:10px 18px;background:#102539e6;border-radius:5px;color:white;font:600 19px Segoe UI';
document.body.append(caption);
let shot = 0, ms = 0;
const titles = ['A world made of 3D terrain', 'Coastal arch', 'Balanced rocks', 'Volcanic crater', 'Undercut canyon', 'Cave with a skylight', 'Drilling through the mesa', 'Inside the new passage'];
const notes = ['820 m across   /   384 tiles', 'Sea level   /   Water shown for scale', 'Narrow columns   •   Broad caps', 'Open lava tube on the near flank', 'The walls widen below the rim', 'Side passage and open roof', 'Solid rock', 'Four tiles meet in this tunnel'];
window.setShot = n => { shot = n; ms = 0; window.show(0); };
window.show = dt => {
  ms += dt;
  const f = Math.min(1, ms / durations[shot]);
  const t = f * f * (3 - 2 * f);
  const open = shot === 7 || (shot === 6 && f > 0.44);
  if (open !== opened) { install(open ? cut : before); opened = open; }
  let reach = 265, sky = 1;
  function view(id, from, to) {
    camera.position.fromArray(local(id, ...from));
    camera.up.fromArray(sites[id].up);
    camera.lookAt(...local(id, ...to));
    sun.target.position.fromArray(local(id, 0, 0, 15));
    sun.position.fromArray(local(id, -420, -350, 580));
  }
  if (shot === 0) {
    const angle = (1 - t) * 2.38;
    const distance = 1450 - 795 * t ** 3;
    camera.position.set(Math.sin(angle), 0.29 - t * 0.48, Math.cos(angle)).normalize().multiplyScalar(distance);
    camera.up.set(0, 1, t * 0.84);
    camera.lookAt(0, 0, 415 * t);
    sun.target.position.set(0, 0, 0);
    sun.position.copy(camera.position).add(new T.Vector3(-530, 540, 0));
    reach = 540;
    sky = Math.max(0, (t - 0.94) * 11);
  }
  if (shot === 1) view(0, [-49 + 68 * f, -143 + 88 * f, 43 - 32 * f], [0, 0, 26]);
  if (shot === 2) view(1, [-105 + 178 * f, -127, 39 - 29 * f], [0, 6, 37]);
  if (shot === 3) view(2, [68 - 96 * f, -96 - 17 * f, 172 - 151 * f], [0, -22, 41 - 9 * f]);
  if (shot === 4) view(4, [-11 + 20 * f, -72 + 66 * f, 75 - 54 * t], [13, 35, 22]);
  if (shot === 5) view(5, [1, -104 + 102 * f, 24], [0, 16, 19 + 37 * t]);
  if (shot === 6) view(3, [65 - 64 * f, -132 + 47 * f, 55 - 28 * f], [0, -19, 30]);
  if (shot === 7) view(3, [0, -83 + 145 * f, 26], [0, 99, 25 - 14 * t]);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 3000 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.background.set(0x061326).lerp(new T.Color(0x94c8e4), sky);
  scene.fog.density = 0.0022 * sky;
  hud.innerHTML = '<div style="font:700 14px Segoe UI;letter-spacing:2px;color:#ffc97d;margin-bottom:5px">PLANET SURVEY &nbsp; / &nbsp; 0' + (shot + 1) + '</div>' + titles[shot];
  caption.textContent = shot === 6 && open ? 'One cut across tile boundaries' : notes[shot];
  renderer.render(scene, camera);
};
window.show(0);

// A separate, unrecorded run measures actual frame intervals during worker edits.
window.measure = async () => {
  window.setShot(6);
  const frames = [], edits = [];
  const tick = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
  for (let i = 0; i < 30; i++) { await tick(); window.show(1); }
  const device = renderer.backend.device;
  await device.queue.onSubmittedWorkDone();
  let previous = await tick();
  for (let n = 0; n < 8; n++) {
    const fromM = [...bore.fromM], toM = [...bore.toM];
    fromM[0] += n;
    toM[0] += n;
    const start = performance.now();
    let batch, failure;
    prepare([{ ...bore, fromM, toM }]).then(result => { batch = result; }, error => { failure = error; });
    let swapped = false;
    for (let i = 0; !swapped || i < 20; i++) {
      const time = await tick();
      frames.push(time - previous);
      previous = time;
      if (failure) throw failure;
      if (!swapped && batch) {
        install(batch);
        window.show(0);
        await device.queue.onSubmittedWorkDone();
        edits.push(performance.now() - start);
        swapped = true;
      } else window.show(0);
    }
    install(before);
    for (const { object } of batch) object.geometry.dispose();
  }
  return { frames, edits };
};
