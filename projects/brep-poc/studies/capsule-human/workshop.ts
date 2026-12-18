import {
  Material,
  Mesh,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { crewMember, type Data } from './human.ts';
import { groundShadow } from './ground.ts';
import { stride } from './action.ts';
import { moods, type Mood } from './expressions.ts';
import { speaker } from './voice.ts';
import {
  accents,
  decode,
  dyes,
  encode,
  expandedSeeds,
  portraitSeeds,
  bruno,
  generate,
  limits,
  original,
  presets,
  skins,
  type Look,
} from './looks.ts';

const id = (name: string) => document.getElementById(name)!;
const input = (name: string) => id(name) as HTMLInputElement;
const data: Data = JSON.parse(id('data').textContent!);
const canvas = id('model') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
const scene = new Scene();
const shadow = groundShadow();
const portraits: (() => void)[] = [];
let firstFrame = true;
shadow.rotation.order = 'YXZ';
let gait: 'idle' | 'walk' | 'run' = 'idle';
let mood: Mood = 'Natural';
const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2500);
let look =
  decode(location.hash.slice(1)) ??
  original(document.documentElement.dataset['crew'] === 'bruno' ? bruno : 0);
let model = crewMember(data, look);
let boots = model.root.getObjectsByProperty('name', 'sole');
scene.add(model.root, shadow);
let angle = 24,
  close = false,
  time = 0,
  tab = 'shape',
  dirty = false;
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let previous = 0,
  frame = 0;

function dispose(actor: typeof model) {
  const materials = new Set<Material>();
  actor.root.traverse((child) => {
    if (child instanceof Mesh) {
      child.geometry.dispose();
      materials.add(child.material);
    }
  });
  for (const mat of materials) mat.dispose();
}

function render(
  actor: typeof model,
  recipe: Look,
  width: number,
  height: number,
  portrait = false,
) {
  const size = recipe.head / 100;
  const style = presets[recipe.preset].style;
  const extra = Math.max(0, recipe.volume - 100);
  const [crown, span] = {
    shaggy: [220 + extra * 2, 270],
    pigtails: [214 + extra, 362],
    bob: [192, 242],
    afro: [232 + extra + Math.max(0, recipe.angle) * 0.58, 277],
    pony: [234 + extra * 0.6, 300 + extra * 2],
    crop: [208 + extra, 268],
  }[style];
  const top = 292 + recipe.legs + crown * size;
  const centre =
    close || portrait
      ? 292 +
        recipe.legs +
        99 * size +
        Math.max(0, top - 515 - recipe.legs) * 0.5
      : top / 2;
  const offset =
    (close && gait === 'run' && !portrait
      ? 40 * Math.sin((angle * Math.PI) / 180)
      : 0) -
    ((close || portrait) && style === 'pony'
      ? 44 * size * Math.sin(((angle + recipe.angle) * Math.PI) / 180)
      : 0);
  const h = portrait
    ? Math.max(277, span / 1.12, top - 228)
    : close
      ? Math.max(337, ((span + 30) * height) / width) * size
      : Math.max(top + 66, ((span + 35) * size * height) / width);
  camera.position.set(offset, centre + 86, 1000);
  camera.lookAt(offset, centre, 0);
  camera.top = h / 2;
  camera.bottom = -h / 2;
  camera.right = (h * width) / height / 2;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  actor.root.rotation.y = (angle * Math.PI) / 180;
  shadow.rotation.y = actor.root.rotation.y;
  actor.update(
    portrait ? 0 : time,
    portrait || gait === 'idle'
      ? undefined
      : {
          gait,
          phase: (time * (gait === 'walk' ? 113 : 336)) / stride[gait],
          look: 0,
          wave: 0,
          hop: 0,
        },
    portrait ? 'Natural' : mood,
    portrait || !playing ? 1 : channel.jaw(),
  );
  if (!portrait)
    boots.forEach((boot, i) => {
      const centre = shadow.material.uniforms['boots'].value[i];
      actor.root.worldToLocal(centre.setFromMatrixPosition(boot.matrixWorld));
    });
  renderer.render(scene, camera);
}

function tick(now: number) {
  frame = 0;
  if (playing && previous) time += Math.min(0.1, (now - previous) / 1000);
  previous = playing ? now : 0;
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  // Give the main preview its first frame before drawing any thumbnails.
  // Its live materials keep the shared programs compiled between portraits.
  if (!firstFrame && !dirty) portraits.shift()?.();
  firstFrame = false;
  const old = model;
  if (dirty) {
    scene.remove(model.root);
    model = crewMember(data, look);
    boots = model.root.getObjectsByProperty('name', 'sole');
    scene.add(model.root);
    dirty = false;
  }
  const ratio = renderer.getPixelRatio();
  if (
    canvas.width !== Math.floor(w * ratio) ||
    canvas.height !== Math.floor(h * ratio)
  )
    renderer.setSize(w, h, false);
  render(model, look, w, h);
  // Render once before releasing shared shader programs from the previous actor.
  if (old !== model) dispose(old);
  if (playing || portraits.length) requestDraw();
}
function requestDraw() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function press(button: HTMLElement, value: boolean) {
  button.setAttribute('aria-pressed', String(value));
}
function button(label: string, action: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = action;
  return b;
}

// Draw the portraits once with the same camera, meshes and materials.
function gallery() {
  const w = 280,
    h = 250;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  presets.forEach(({ name }, index) => {
    const recipe = original(index);
    const image = document.createElement('canvas');
    image.width = w;
    image.height = h;
    const b = button(name, () => choose(recipe));
    b.prepend(image);
    id('gallery').append(b);
    portraits.push(() => {
      const actor = crewMember(data, recipe);
      scene.remove(model.root);
      scene.add(actor.root);
      const ratio = renderer.getPixelRatio();
      renderer.setSize(w / ratio, h / ratio, false);
      const saved = angle;
      angle = 24;
      render(actor, recipe, w, h, true);
      angle = saved;
      image.getContext('2d')!.drawImage(canvas, 0, 0);
      scene.remove(actor.root);
      scene.add(model.root);
      dispose(actor);
      b.dataset['ready'] = 'true';
    });
  });
}

function field(
  name: string,
  key: keyof Look,
  suffix = '',
  host = id('options'),
) {
  const block = document.createElement('div');
  block.className = 'field';
  block.innerHTML =
    '<div class="row"><label></label><output></output></div><input type="range">';
  const range = block.querySelector('input')!;
  const label = block.querySelector('label')!;
  label.textContent = name;
  label.htmlFor = range.id = key;
  const [min, max] = limits[key];
  range.min = String(min);
  range.max = String(max);
  const display = () => {
    range.value = String(look[key]);
    range.style.setProperty(
      '--value',
      (100 * (look[key] - min)) / (max - min) + '%',
    );
    block.querySelector('output')!.textContent =
      (key === 'legs' && look[key] > 0 ? '+' : '') + look[key] + suffix;
  };
  display();
  range.oninput = () => {
    look[key] = Number(range.value);
    display();
    change(key === 'angle' || key === 'volume');
  };
  host.append(block);
  return display;
}
function choice(
  name: string,
  key: keyof Look,
  values: readonly string[],
  colours?: readonly string[],
) {
  const block = document.createElement('div');
  block.className = colours || tab === 'gear' ? 'field' : 'field row';
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = name;
  const row = document.createElement('div');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', name);
  row.className = colours ? 'swatches' : 'choice';
  values.forEach((value, i) => {
    const b = button(colours ? '' : value, () => {
      look[key] = i;
      // The pilot goggles park on the fringe, in the same space as the brim.
      if (
        (key === 'cap' && i && look.eyewear === 2) ||
        (key === 'eyewear' && i === 2 && look.cap)
      ) {
        if (key === 'cap') look.eyewear = 0;
        else look.cap = 0;
        controls();
      }
      for (const item of row.children) press(item as HTMLElement, item === b);
      change();
    });
    b.title = value;
    b.setAttribute('aria-label', value);
    if (colours) b.style.setProperty('--color', colours[i]);
    press(b, look[key] === i);
    row.append(b);
  });
  block.append(label, row);
  id('options').append(block);
}
function controls() {
  id('options').replaceChildren();
  id('goof').replaceChildren();
  for (const name of tabs) press(id(name), tab === name);
  id('options').classList.toggle('gear', tab === 'gear');
  const preset = presets[look.preset];
  id('name').textContent = preset.name;
  id('number').textContent =
    'Crew  /  ' + String(look.preset + 1).padStart(2, '0');
  Array.from(id('gallery').children).forEach((b, i) =>
    press(b as HTMLElement, i === look.preset),
  );
  if (tab === 'hair') {
    choice(
      'Hair colour',
      'dye',
      [
        'Espresso',
        'Auburn',
        'Teal',
        'Tangerine',
        'Rose',
        'Plum',
        'Honey',
        'Caramel tips',
      ],
      dyes.map((d) => d[0]),
    );
    field('Volume', 'volume', '%');
    const control = {
      shaggy: 'Sweep',
      pigtails: 'Tie angle',
      pony: 'Tie angle',
      bob: 'Length',
      afro: 'Lift',
      crop: 'Sweep',
    }[preset.style];
    field(
      control,
      'angle',
      preset.style === 'bob' || preset.style === 'afro' ? '' : '°',
    );
  } else if (tab === 'gear') {
    if (preset.style === 'crop')
      choice('Headwear', 'cap', ['Bare', 'Black cap']);
    choice('Facial hair', 'moustache', [
      'None',
      'Curled',
      'Classic',
      'Beard',
      'Trim',
      'Goatee',
    ]);
    choice('Eyewear', 'eyewear', ['None', 'Glasses', 'Goggles', 'Wire']);
    choice('Headphones', 'radio', ['Off', 'Radio']);
  }
  if (tab !== 'shape') {
    choice(
      'Suit accent',
      'accent',
      ['Orange', 'Coral', 'Pink', 'Lilac', 'Sky', 'Sea', 'Gold'],
      accents,
    );
  } else {
    choice('Neck', 'profile', ['Capsule', 'Short']);
    const proportions = document.createElement('div');
    proportions.className = 'choice fit';
    for (const [label, head, legs] of [
      ['Original', 100, 0],
      ['Drawing', 81, 44],
      ['3D guide', 91, 66],
    ] as const) {
      const b = button(label, () => {
        Object.assign(look, { head, legs });
        showHead();
        showLegs();
        change(false);
      });
      b.title = 'Head ' + head + '% · Legs +' + legs;
      proportions.append(b);
    }
    id('options').append(proportions);
    const showHead = field('Head size', 'head', '%');
    const showLegs = field('Leg length', 'legs');
    field('Eye size', 'eyes', '%');
    field('Eye spacing', 'spacing');
    choice(
      'Skin tone',
      'skin',
      skins.map((_, i) => 'Tone ' + (i + 1)),
      skins,
    );
  }
  field('Goofiness', 'goofy', '%', id('goof'));
}

function change(rebuild = true) {
  dirty ||= rebuild;
  if (!dirty) model.tune(look);
  requestDraw();
  // Local file URLs may disallow History API writes. The code dialog works offline too.
  try {
    history.replaceState(null, '', '#' + encode(look));
  } catch {}
}
function choose(recipe: Look, seed = '') {
  channel.stop();
  look = { ...recipe };
  input('seed').value = seed;
  controls();
  change();
}
id('reset').onclick = () => choose(original(look.preset));
const channel = speaker();
const sound = id('sound') as HTMLButtonElement;
let audible = false;
function speak() {
  if (audible)
    channel.play(mood, (100 / look.head) * (0.95 + look.goofy * 0.0015));
  else channel.stop();
}
sound.disabled = typeof AudioContext === 'undefined';
sound.onclick = () => {
  audible = !audible;
  press(sound, audible);
  sound.querySelector('span')!.textContent = audible ? 'Sound on' : 'Sound off';
  speak();
};
const icons: Record<Mood, string> = {
  Natural: 'M8 10v1m8-1v1M8 15q4 4 8 0',
  Excited: 'M8 9v2m8-2v2M7 14q5 1 10 0a5 5 0 0 1-10 0Z',
  Terrified: 'M6.5 9l3-2m5 0 3 2M8 11h.1m7.9 0h.1M8 18q4-8 8 0Z',
  Delighted: 'M6 11q2-4 4 0m4 0q2-4 4 0M7 14h10a5 5 0 0 1-10 0Z',
  Clueless:
    'M6 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 11h.3M8 15h8m-5 0v2a2 2 0 0 0 4 0v-2',
  Angry: 'M5.5 8l5 2m3 0 5-2M8 11v.3m8-.3v.3M8 17q4-4 8 0',
  Suspicious: 'M5.5 10h5m3-2 4-.8M7.5 11v.3m7.5-1v.5M9 15l6 1',
  Sad: 'M6 9l4-2m4 0 4 2M8 11v.7m8-.7v.7M9 18q3-4 6 0',
  Mischievous: 'M6 8l4 1m4 1 4-2M9 10.5v.5m8-1v.5M7 15q6 5 10-1',
};
for (const name of moods) {
  const b = button(name, () => {
    mood = name;
    for (const item of id('moods').children)
      press(item as HTMLElement, item === b);
    requestDraw();
    speak();
  });
  b.insertAdjacentHTML(
    'afterbegin',
    '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="' +
      icons[name] +
      '"/></svg>',
  );
  press(b, name === mood);
  id('moods').append(b);
}
const tabs = ['shape', 'hair', 'gear'];
for (const name of tabs)
  id(name).onclick = () => {
    tab = name;
    controls();
  };
id('shuffle').onclick = () => {
  const seed = portraitSeeds + Math.floor(Math.random() * expandedSeeds);
  choose(generate(seed), String(seed));
};
document.querySelector('form')!.onsubmit = (e) => {
  e.preventDefault();
  choose(generate(input('seed').valueAsNumber), input('seed').value);
};
const dialog = document.querySelector('dialog')!;
id('codes').onclick = () => {
  id('message').textContent = '';
  input('code').value = encode(look);
  dialog.showModal();
  input('code').select();
};
id('close').onclick = () => dialog.close();
id('copy').onclick = async () => {
  input('code').select();
  try {
    await navigator.clipboard.writeText(input('code').value);
    id('message').textContent = 'Copied';
  } catch {
    id('message').textContent = 'Select and copy';
  }
};
id('load').onclick = () => {
  const recipe = decode(input('code').value.trim());
  if (!recipe) {
    id('message').textContent = 'Invalid code';
    return;
  }
  choose(recipe);
  dialog.close();
};
id('front').onclick = () => {
  angle = 0;
  requestDraw();
};
id('zoom').onclick = () => {
  close = !close;
  id('zoom').querySelector('span')!.textContent = close ? 'Full body' : 'Face';
  id('zoom')
    .querySelector('path')!
    .setAttribute('d', 'M16 16l5 5M8 10.5h5' + (close ? '' : 'm-2.5-2.5v5'));
  requestDraw();
};
function playback() {
  id('play').querySelector('span')!.textContent = playing ? 'Pause' : 'Play';
  id('play')
    .querySelector('path')!
    .setAttribute('d', playing ? 'M8 5v14M16 5v14' : 'M7 5l11 7-11 7Z');
  previous = 0;
  requestDraw();
}
id('play').onclick = () => {
  playing = !playing;
  playback();
};
id('gait').onchange = () => {
  const selected = (id('gait') as HTMLSelectElement).value;
  gait = selected === 'walk' || selected === 'run' ? selected : 'idle';
  requestDraw();
};
let anchor = 0;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  anchor = angle - e.clientX * 0.65;
};
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  angle = anchor + e.clientX * 0.65;
  requestDraw();
};
canvas.onkeydown = (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  angle += e.key === 'ArrowLeft' ? -15 : 15;
  requestDraw();
};
gallery();
controls();
new ResizeObserver(requestDraw).observe(canvas);
playback();
