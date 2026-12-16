import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { emotions, type Reaction } from './reaction.ts';
import { playVoice, stopVoice } from './voice.ts';
import { kitty, type Parts } from './kitty.ts';
import { loafDrop, loafFold } from './loaf.ts';
import { stretchPoint, wakePose } from './stretch.ts';
import { seatFold } from './sit.ts';
import { cadence } from './walk.ts';
import { layout } from './layout.ts';
import { coats, hasBib, type Coat, type Pattern } from './coat.ts';

const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const query = new URLSearchParams(location.search);
const preset = query.get('coat') ?? document.documentElement.dataset.coat;
let seed = 1;
const studio = document.querySelector<HTMLDetailsElement>('#coats')!;
function chooseCoat(key: keyof typeof coats) {
  const look = coats[key];
  input('features').value = look.features;
  input('fur').value = look.fur;
  input('pattern').value = look.pattern;
  input('size').valueAsNumber = look.size;
  for (const key of ['mane','tufts','length','plume'] as const) input(key).valueAsNumber = look[key]*100;
  input('hairs').valueAsNumber = look.hairs;
  input('spacing').valueAsNumber = 100;
  input('tux').checked = hasBib(look.features);
  input('muzzle').checked = false;
  seed = 1;
}
if (preset && Object.hasOwn(coats,preset)) {
  studio.open = true;
  chooseCoat(preset as keyof typeof coats);
}
if (query.has('still')) document.body.classList.add('still');
const encoded: Record<string, string[]> = JSON.parse(input('parts').textContent!);
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const parts: Parts = {};
for (const [key, [p, n, t]] of Object.entries(encoded)) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(decode(p)), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array(decode(n)), 3));
  g.setIndex(new T.BufferAttribute(new Uint32Array(decode(t)), 1));
  g.rotateX(-Math.PI / 2);
  parts[key] = g;
}
const shared = new Set(Object.values(parts));
const canvas = document.querySelector('canvas')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setClearColor('#f6ecd6');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(16, 1, 10, 8000);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.maxPolarAngle = .94 * Math.PI;
controls.minDistance = 720;
controls.maxDistance = 5000;
const modes = ['walk', 'run', 'jump', 'idle', 'sit', 'loaf', 'stand', 'running'] as const;
type Mode = typeof modes[number];
let wake = query.has('stretch');
let mode: Mode = wake ? 'idle' : query.has('still') ? 'stand' : query.has('loaf') ? 'loaf' : query.has('idle') ? 'idle' : query.has('sit') ? 'sit' : query.has('jump') ? 'jump' : query.has('run') ? 'run' : 'walk';
const destination = () => mode === 'sit' ? 1 : mode === 'loaf' ? -1 : 0;
let seat = wake ? -1 : destination();
const loaf = () => wake ? wakePose(1+seat).tuck : loafFold(-seat);
const stretch = () => wake ? wakePose(1+seat).stretch : 0;
const sink = () => loaf() * loafDrop(input('gear').checked);
const resting = () => mode === 'idle' || mode === 'sit' || mode === 'loaf';
const fold = () => seatFold(seat);
const moving = () => mode !== 'stand' && mode !== 'running';
const jumpRoom = () => mode === 'jump' ? 60 * input('size').valueAsNumber / 100 : 0;
let faceView = false;
function faceTarget() {
  const g = input('girth').valueAsNumber/10;
  const { faceOrigin, middle } = layout(g,false);
  const target = new T.Vector3(...faceOrigin);
  target.lerp(new T.Vector3(...layout(g,false,true).faceOrigin),fold());
  target.lerp(stretchPoint(target.clone(),middle,input('gear').checked),stretch());
  target.y -= sink();
  target.multiplyScalar(input('size').valueAsNumber/100);
  target.y += jumpRoom();
  return target;
}
function focusHeight() {
  if (faceView) return faceTarget().y;
  const size = input('size').valueAsNumber;
  const centre = 177 + 31 * fold() + 32*stretch() - sink()*.72;
  return centre*(preset ? Math.min(size/100,1) : 1) + jumpRoom() + Math.max(0,size-100)*2.15;
}
function focusDepth() {
  if (faceView) return faceTarget().z;
  return -34 + 42*loaf() + (input('gear').checked ? 54 : 0)*stretch() + 2 * Math.max(0, input('girth').valueAsNumber-10)
    + .8 * Math.max(0, input('size').valueAsNumber-100);
}
function reset() {
  faceView = false;
  const az = Number(query.get('angle') ?? (preset === 'salem' ? 31 : preset ? 44 : 48)) * Math.PI/180;
  controls.target.set(0, focusHeight(), focusDepth());
  const distance = preset ? (preset === 'salem' ? 20 : 18.5)*input('size').valueAsNumber : 2000;
  camera.position.set(Math.sin(az), Number(query.get("elevation") ?? (preset ? .15 : .114)), Math.cos(az)).normalize().multiplyScalar(distance).add(controls.target);
  controls.update();
}
reset();
const render = () => renderer.render(scene, camera);
controls.addEventListener('change', render);
input('back').onclick = () => {
  faceView = false;
  const scale = input('size').valueAsNumber / 100;
  previousHeight = focusHeight();
  previousDepth = focusDepth();
  controls.target.set(0, previousHeight+34*scale, previousDepth-45*scale);
  camera.position.set(.52, 1.65, -.68).normalize()
    .multiplyScalar(192*scale / Math.tan(T.MathUtils.degToRad(camera.fov / 2))).add(controls.target);
  controls.update();
  render();
};
input('reset').onclick = () => {
  reset();
  previousHeight = controls.target.y;
  previousDepth = controls.target.z;
  render();
};
input('face').onclick = () => {
  const scale = input('size').valueAsNumber / 100;
  faceView = true;
  controls.target.copy(faceTarget());
  previousHeight = controls.target.y;
  previousDepth = controls.target.z;
  camera.position.set(.22, .12, 1).normalize()
    .multiplyScalar((185 * scale + jumpRoom()) / Math.tan(T.MathUtils.degToRad(camera.fov / 2))).add(controls.target);
  controls.update();
  render();
};

const sheet = document.createElement('canvas');
sheet.width = sheet.height = 256;
const ctx = sheet.getContext('2d')!;
const fade = ctx.createRadialGradient(128,128,0,128,128,128);
fade.addColorStop(0, '#4a2d1bff');
fade.addColorStop(.48, '#4a2d1b66');
fade.addColorStop(1, '#4a2d1b00');
ctx.fillStyle = fade;
ctx.fillRect(0,0,256,256);
const texture = new T.CanvasTexture(sheet);
texture.colorSpace = T.SRGBColorSpace;
function shadow(parent: T.Group, x: number, z: number, w: number, d: number, opacity: number) {
  const m = new T.MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false });
  const blob = new T.Mesh(new T.PlaneGeometry(w,d), m);
  blob.rotation.x = -Math.PI/2;
  blob.position.set(x,0,z);
  parent.add(blob);
  return blob;
}
function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w,h,false);
  frameCamera(w/h);
  render();
}
function frameCamera(aspect: number) {
  camera.aspect = aspect;
  const clean = query.has('still');
  const extra = mode === 'jump' ? Math.max(0, input('size').valueAsNumber - 100) * 4.6
    : (fold()+stretch()) * Math.max(0, input('size').valueAsNumber - 100) * 8.4;
  const span = Math.max(535 + 1.9 * jumpRoom() + extra, (clean ? 815 : 778)/camera.aspect) * (clean ? 1 : 1.2);
  camera.fov = T.MathUtils.radToDeg(2*Math.atan(span/4000));
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
let previousHeight = focusHeight(), previousDepth = focusDepth();

let sound = true;
let reaction: Reaction = {emotion:'neutral',seconds:0};
function selectExpression() {
  for (const id of emotions) input(id).setAttribute('aria-pressed',String(reaction.emotion === id));
}
function clearExpression() {
  stopVoice();
  reaction = {emotion:'neutral',seconds:0};
  selectExpression();
}
input('sound').onclick = () => {
  sound = !sound;
  if (!sound) stopVoice();
  input('sound').textContent = sound ? 'Sound on' : 'Sound off';
  input('sound').setAttribute('aria-pressed',String(sound));
};
for (const emotion of emotions) {
  const button = document.createElement('button');
  button.id = emotion;
  button.textContent = emotion[0].toUpperCase()+emotion.slice(1);
  button.onclick = () => {
    stopVoice();
    if (emotion !== 'neutral' && (seat < 0 || mode === 'loaf')) {
      wake = false;
      seat = 0;
      mode = 'idle';
      selectMode();
    }
    reaction = { emotion, seconds: playing && moving() ? 0 : 1.2 };
    selectExpression();
    drawStride();
    if (sound && emotion !== 'neutral') playVoice(emotion);
  };
  input('moods').append(button);
}
selectExpression();

let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let phase = 0;
let previous = 0;
let request = 0;
let drawStride: () => void;
function animate(time: number) {
  if (mode === 'stand' || mode === 'running') return;
  if (previous) {
    reaction.seconds += (time-previous)/1000;
    const dt = Math.min(.1, (time-previous)/1000) * input('speed').valueAsNumber/100;
    const girth = input('girth').valueAsNumber/10;
    phase = (phase + dt * cadence(girth, mode === 'sit' || mode === 'loaf' ? 'idle' : mode)) % 1;
    if (resting()) {
      const target = destination();
      const duration = (wake ? 3.6 + 3*T.MathUtils.smoothstep(1+seat,.58,.8)
        : seat < 0 || (seat === 0 && target < 0) ? (target < 0 ? 2.65 : 1.55)
        : target === 1 ? 1.12 : .94) + (girth-1)*.45;
      const step = dt/duration;
      seat += T.MathUtils.clamp(target-seat,-step,step);
      if (seat >= 0 || (seat === -1 && target === -1)) wake = false;
    }
  }
  previous = time;
  input('phase').valueAsNumber = Math.round(phase * 1000);
  drawStride();
  request = requestAnimationFrame(animate);
}
function playback() {
  cancelAnimationFrame(request);
  previous = 0;
  input('play').textContent = playing ? 'Pause' : 'Play';
  if (moving() && playing) request = requestAnimationFrame(animate);
}
for (const id of modes) {
  input(id).onclick = () => {
    if (mode === id && (!resting() || playing)) return;
    if (id === 'loaf') clearExpression();
    const wasResting = resting();
    const still = mode === 'stand' && query.has('still');
    mode = id;
    if (wasResting && resting()) {
      if (seat <= -.97) wake = mode !== 'loaf' || wake;
      if (!playing) {
        wake = false;
        seat = destination();
        input('phase').valueAsNumber = phase = 0;
      }
      selectMode();
      drawStride();
      return;
    }
    wake = false;
    seat = !playing || still ? destination() : 0;
    if (mode === 'jump' || resting()) input('phase').valueAsNumber = phase = 0;
    update();
  };
}
input('stretch').onclick = () => {
  clearExpression();
  wake = true;
  seat = playing ? -1 : -.46;
  const reuse = resting();
  mode = 'idle';
  if (reuse) {
    selectMode();
    drawStride();
  } else update();
};
input('play').onclick = () => {
  playing = !playing;
  if (!playing) stopVoice();
  playback();
};
function selectMode() {
  for (const id of modes) input(id).setAttribute('aria-pressed', String(mode === id));
  input('stretch').setAttribute('aria-pressed','false');
  input('walkControls').hidden = !moving();
  input('posture').hidden = !resting();
}
function follow() {
  const dy = focusHeight() - previousHeight;
  const dz = focusDepth() - previousDepth;
  previousHeight = focusHeight();
  previousDepth = focusDepth();
  camera.position.z += dz;
  controls.target.z += dz;
  camera.position.y += dy;
  controls.target.y += dy;
  frameCamera(camera.aspect);
}
function readCoat() {
  const features = input('features').value as Coat['features'];
  const fur = input('fur').value;
  const pattern = input('pattern').value as Pattern;
  const mane = input('mane').valueAsNumber/100, hairs = input('hairs').valueAsNumber;
  const scale = input('spacing').valueAsNumber/100;
  const tufts = input('tufts').valueAsNumber/100, length = input('length').valueAsNumber/100;
  const plume = input('plume').valueAsNumber/100;
  for (const key of ['mane','tufts','length','plume']) input(key+'Value').value = input(key).value+'%';
  input('length').disabled = input('gear').checked;
  if (input('length').disabled) input('lengthValue').value = 'Under suit';
  input('hairsValue').value = String(hairs);
  input('spacingValue').value = input('spacing').value+'%';
  input('spacingLabel').hidden = pattern === 'plain';
  input('variation').hidden = pattern === 'plain' && !hairs;
  input('seed').textContent = 'Variation '+seed;
  input('coatName').textContent = 'Custom';
  for (const [key, look] of Object.entries(coats)) {
    const active = look.fur === fur && pattern === look.pattern && mane === look.mane && hairs === look.hairs
      && tufts === look.tufts && length === look.length && plume === look.plume && features === look.features
      && input('tux').checked === hasBib(features) && !input('muzzle').checked;
    input(key).setAttribute('aria-pressed', String(active));
    if (active) input('coatName').textContent = look.label;
  }
  return {features, pattern, seed, scale, mane, hairs, tufts, length, plume};
}
let adjustCoat: () => void;
function update() {
  scene.traverse(mesh => {
    if (mesh instanceof T.Mesh) {
      if (!shared.has(mesh.geometry)) mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });
  scene.clear();
  const size = input('size').valueAsNumber/100;
  const girth = input('girth').valueAsNumber/10;
  const running = mode === 'running';
  selectMode();
  const fur = input('fur').value;
  follow();
  const model = kitty(parts, { size, girth, running, fur, tux: input('tux').checked, muzzle: input('muzzle').checked, gear: input('gear').checked,
    coat: readCoat() });
  adjustCoat = () => { model.adjustCoat(readCoat()); render(); };
  if (resting()) model.prepareSeat();
  scene.add(model);
  const trunk = shadow(model,0,0,365*girth,695,.29);
  const head = shadow(model,0,139,300,350,.13);
  const rump = shadow(model,0,-80,300*girth,300,0);
  const tail = shadow(model,108*girth+24,-100,98,303,0);
  const feet = layout(girth, running).legs.map(({paw: [x,y,z]}) =>
    ({ x, z, blob: shadow(model,x,z,112+y,118+y, .58 * (29/y)**2) }));
  drawStride = () => {
    if (mode === 'stand' || mode === 'running') {
      model.pose(null,1,0,'idle',0,false,reaction);
      render();
      return;
    }
    if (resting()) {
      input('stretch').setAttribute('aria-pressed',String(wake && seat<0 && mode !== 'loaf'));
      input('idle').setAttribute('aria-pressed',String(mode==='idle' && !(wake && seat<0)));
      input('seat').valueAsNumber = Math.round(seat*1000);
      rump.material.opacity = .6 * fold() ** 3;
      tail.material.opacity = .43 * loaf() ** 6;
      if (focusHeight() !== previousHeight || focusDepth() !== previousDepth) follow();
    }
    const frame = model.pose(phase, input('wobble').valueAsNumber/100, input('eyes').valueAsNumber/100, mode === 'sit' || mode === 'loaf' ? 'idle' : mode, seat, wake, reaction)!;
    trunk.position.x = frame.shift.x;
    head.position.x = frame.shift.x + 139 * frame.yaw;
    const lift = Math.max(0, frame.shift.y) / 165;
    trunk.material.opacity = (.29 + .48*loaf()) / (1 + lift);
    head.material.opacity = (.13 + .14*loaf()) / (1 + lift);
    trunk.scale.setScalar(1 + lift * .4);
    feet.forEach(({x,z,blob}, i) => {
      const delta = frame.offsets[i];
      blob.position.set(x + delta.x, 0, z + delta.z);
      blob.material.opacity = .58 * (29/(29 + delta.y))**2;
      blob.scale.setScalar(1 + delta.y/145);
    });
    render();
  };
  input('scaleValue').value = Math.round(size*100)+'%';
  input('girthValue').value = Math.round(girth*100)+'%';
  for (const b of document.querySelectorAll<HTMLButtonElement>('#palette button')) {
    b.setAttribute('aria-pressed', String(b.value === fur));
  }
  drawStride();
  playback();
}
for (const key of Object.keys(coats) as (keyof typeof coats)[]) {
  const look = coats[key];
  const button = document.createElement('button');
  button.id = key;
  button.textContent = look.label;
  button.style.setProperty('--swatch', key === 'tabby' ? 'repeating-linear-gradient(115deg,#eea261 0 4px,#a85024 4px 7px)'
    : key === 'calico' ? 'conic-gradient(#e88b3c 35%,#fff2dc 35% 65%,#382e30 65%)' : look.fur);
  button.onclick = () => {
    const size = input('size').valueAsNumber;
    chooseCoat(key);
    camera.position.sub(controls.target).multiplyScalar(input('size').valueAsNumber/size).add(controls.target);
    controls.update();
    update();
  };
  input('presets').append(button);
}
input('prevCoat').onclick = () => { seed = seed === 1 ? 99 : seed-1; adjustCoat(); };
input('nextCoat').onclick = () => { seed = seed%99+1; adjustCoat(); };
for (const [name, colour] of [['Charcoal','#302d31'],['Peach','#f0b589'],['Blue grey','#8090a5'],['Cinnamon','#a95737']]) {
  const button = document.createElement('button');
  button.title = name;
  button.setAttribute('aria-label', name);
  button.style.background = button.value = colour;
  button.onclick = () => { input('fur').value = colour; update(); };
  input('fur').before(button);
}
input('save').onclick = () => {
  const a = document.createElement('a');
  a.download = 'capsule-kitty.png';
  render();
  a.href = canvas.toDataURL();
  a.click();
};
function motionLabels() {
  for (const slider of ['speed','wobble','eyes']) input(slider+'Value').value = input(slider).value+'%';
}
motionLabels();
document.querySelector('aside')!.addEventListener('input', event => {
  const target = event.target as HTMLElement;
  if (target.id === 'features') input('tux').checked = hasBib(input('features').value as Coat['features']);
  if (studio.contains(target) && target.id !== 'pattern' && target.id !== 'features') return adjustCoat();
  if (!input('walkControls').contains(target)) return update();
  if (target.id === 'phase' || target.id === 'seat') {
    stopVoice();
    if (target.id === 'seat') {
      seat = input('seat').valueAsNumber / 1000;
      if (seat < 0) clearExpression();
    }
    else phase = input('phase').valueAsNumber / 1000;
    playing = false;
    playback();
  }
  motionLabels();
  if (moving() && !playing) drawStride();
});
resize();
update();
