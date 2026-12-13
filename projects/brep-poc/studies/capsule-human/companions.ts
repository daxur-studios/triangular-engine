import * as T from 'three';
import { human, solid, type Data } from './human.ts';
import { kitty } from '../capsule-kitty/kitty.ts';
import { stopVoice, playVoice } from '../capsule-kitty/voice.ts';
import { catSize, duration, length, take } from './trail.ts';
import { moon, shadow } from './moon.ts';

const $ = (id: string) => document.getElementById(id)!;
const clean = new URLSearchParams(location.search).has('still');
document.body.classList.toggle('clean', clean);
const data: { human: Data; kitty: Record<string, Data['boot']> } = JSON.parse(
  $('parts').textContent!,
);
const parts = Object.fromEntries(
  Object.entries(data.kitty).map(([k, v]) => [k, solid(v)]),
);
const canvas = document.querySelector('canvas')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
const scene = new T.Scene();
const camera = new T.OrthographicCamera(-1, 1, 1, -1, -8000, 6200);
const landscape = moon(scene);
const underSuit = shadow(scene),
  underCat = shadow(scene);
const boots = [shadow(scene), shadow(scene)];
const paws = [shadow(scene), shadow(scene), shadow(scene), shadow(scene)];
const pairs = (['shaggy', 'pigtails'] as const).map((style, i) => {
  const astronaut = human(data.human, style, 'neck');
  const cat = kitty(parts, {
    girth: 1,
    size: catSize,
    fur: i ? '#38343c' : '#f1b180',
    tux: !!i,
    muzzle: !!i,
    running: false,
    gear: !!i,
  });
  cat.prepareSeat();
  scene.add(astronaut.root, cat);
  return {
    astronaut,
    cat,
    soles: astronaut.root.getObjectsByProperty('name', 'sole'),
  };
});
const tabs = [...document.querySelectorAll<HTMLButtonElement>('nav button')];
const slider = document.querySelector('input')!;
let time = 0,
  pair = 0,
  sound = false,
  playing = !clean && !matchMedia('(prefers-reduced-motion: reduce)').matches;
let last = performance.now();
let voice = '';
const pos = new T.Vector3();
function draw() {
  const shot = take(time);
  const { chapter, t, hero, action, target, heart } = shot;
  const close = chapter === 2;
  pairs.forEach(
    ({ astronaut, cat }, i) =>
      (astronaut.root.visible = cat.visible = i === pair),
  );
  const { astronaut, cat, soles } = pairs[pair];
  astronaut.root.position.set(hero.x, 0, hero.z);
  astronaut.root.rotation.y = hero.yaw;
  astronaut.update(time, action);
  cat.position.set(shot.cat.x, 0, shot.cat.z);
  cat.rotation.y = shot.cat.yaw;
  const frame = cat.pose(shot.phase, 1, 0.75, shot.gait, shot.seat, false, {
    emotion: shot.emotion,
    seconds: shot.age,
  })!;
  const height = Math.max(0, frame.shift.y) * catSize;
  underCat(
    cat.position.x - 12,
    cat.position.z - 8,
    135 + height * 0.45,
    258 + height * 0.4,
    0.38 - height * 0.002,
    cat.rotation.y,
  );
  underSuit(hero.x - 29, hero.z - 23, 170, 130, 0.21);
  soles.forEach((sole, i) => {
    sole.getWorldPosition(pos);
    boots[i](
      pos.x,
      pos.z,
      64,
      82,
      0.62 * Math.exp(-Math.max(0, pos.y - 6) / 20),
      hero.yaw,
    );
  });
  frame.offsets.forEach((offset, i) => {
    const front = i % 2 === 0;
    pos.set((i < 2 ? 1 : -1) * 63, 0, front ? 71 : -119).add(offset);
    cat.localToWorld(pos);
    paws[i](
      pos.x,
      pos.z,
      36,
      44,
      0.54 * Math.exp(-Math.max(0, pos.y) / 10),
      cat.rotation.y,
    );
  });
  const yaw = close ? -0.035 : 0.37 + 0.08 * Math.sin(t * 0.8);
  const aspect = innerWidth / innerHeight;
  const jumpPan = close
    ? T.MathUtils.smoothstep(t, 1.9, 2.92) -
      T.MathUtils.smoothstep(t, 3.34, 4.52)
    : 0;
  const h = Math.max(
    (clean ? 625 : innerHeight < 540 ? 760 : 824) -
      (close ? 21 : 0) +
      (clean ? 108 : 20) * jumpPan,
    (close ? 812 : 985) / aspect,
  );
  const w = h * aspect;
  const pitch = close ? 0.122 : 0.158;
  const centre = (clean ? 225 : 180) + (clean ? 47 : 28) * jumpPan;
  camera.position.set(
    target.x + Math.sin(yaw) * 1950,
    centre + 1950 * Math.tan(pitch),
    target.z + Math.cos(yaw) * 1950,
  );
  camera.lookAt(target.x, centre, target.z);
  camera.left = -w / 2;
  camera.right = w / 2;
  camera.top = h / 2;
  camera.bottom = -h / 2;
  camera.updateProjectionMatrix();
  landscape(target.x, target.z, yaw, w, t, heart);
  renderer.render(scene, camera);
  tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(chapter === i)));
  slider.value = String(time);
  $('play').textContent = playing ? 'Pause' : 'Play';
  $('sound').setAttribute('aria-pressed', String(sound));
  const cue = chapter + shot.emotion;
  if (sound && playing && cue !== voice) {
    stopVoice();
    playVoice(shot.emotion);
    voice = cue;
  }
}
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  draw();
}
function swap() {
  pair = 1 - pair;
  voice = '';
}
$('cast').onclick = () => {
  swap();
  draw();
};
$('play').onclick = () => {
  playing = !playing;
  last = performance.now();
  if (!playing) stopVoice();
  draw();
};
$('sound').onclick = () => {
  sound = !sound;
  voice = '';
  stopVoice();
  if (sound && !playing) playVoice(take(time).emotion);
  draw();
};
tabs.forEach(
  (b, i) =>
    (b.onclick = () => {
      time = i * duration;
      voice = '';
      last = performance.now();
      draw();
    }),
);
slider.oninput = () => {
  time = slider.valueAsNumber;
  playing = false;
  stopVoice();
  draw();
};
function animate(now: number) {
  if (playing && !document.hidden) {
    time += Math.max(0, (now - last) / 1000);
    if (time >= length) {
      time %= length;
      swap();
    }
    draw();
  }
  last = now;
  requestAnimationFrame(animate);
}
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  stopVoice();
});
resize();
last = performance.now();
requestAnimationFrame(animate);
