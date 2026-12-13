import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import { human, type Data, type Style } from './human.ts';

const id = (name: string) => document.getElementById(name)!;
const params = new URLSearchParams(location.search);
document.body.classList.toggle('still', params.has('still'));
const data: Data = JSON.parse(id('data').textContent!);
const canvas = document.querySelector('canvas')!;
const main = canvas.parentElement!;
const slider = document.querySelector('input')!;
const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2500);
const store = new Map<Style, ReturnType<typeof pair>>();
let style: Style = 'shaggy',
  close = false;
function pair(style: Style) {
  return (['capsule', 'neck'] as const).map((profile) => {
    const model = human(data, style, profile);
    const scene = new Scene();
    scene.add(model.root);
    const shadow = new Mesh(
      new PlaneGeometry(520, 440),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `
        varying vec2 xz;
        void main(){
          xz=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
        fragmentShader: `
        varying vec2 xz;
        void main(){
          vec2 q=(xz-vec2(-18.,20.))/vec2(111.,84.);
          vec2 f=(vec2(abs(xz.x),xz.y)-vec2(49.,-13.))/vec2(41.,53.);
          float a=.21*exp(-dot(q,q))+.5*exp(-dot(f,f))+.28*(1.-smoothstep(.6,1.36,length(f)));
          gl_FragColor=vec4(.18,.09,.055,a);
        }`,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    model.root.add(shadow);
    return { scene, ...model };
  });
}
function draw() {
  document.body.classList.toggle('close', close);
  const width = main.clientWidth,
    height = main.clientHeight;
  if (!width || !height) return;
  const w = width / 2;
  renderer.setSize(width, height);
  const h = Math.max(close ? 270 : 562, ((close ? 250 : 350) * height) / w);
  const y = close ? 379 : 251;
  camera.position.set(0, y + 95, 1000);
  camera.lookAt(0, y, 0);
  camera.top = h / 2;
  camera.bottom = -h / 2;
  camera.right = (h * w) / height / 2;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  renderer.setScissorTest(true);
  if (!store.has(style)) store.set(style, pair(style));
  store.get(style)!.forEach(({ scene, root, update }, i) => {
    root.rotation.y = (Number(slider.value) * Math.PI) / 180;
    update();
    renderer.setViewport(i * w, 0, w, height);
    renderer.setScissor(i * w, 0, w, height);
    renderer.render(scene, camera);
  });
  for (const name of ['shaggy', 'pigtails', 'close'])
    id(name).setAttribute('aria-pressed', String(name === 'close' ? close : name === style));
  for (const b of document.querySelectorAll('button[data-angle]'))
    b.setAttribute('aria-pressed', String((b as HTMLElement).dataset['angle'] === slider.value));
}
for (const name of ['shaggy', 'pigtails'] as const)
  id(name).onclick = () => {
    style = name;
    draw();
  };
id('close').onclick = () => {
  close = !close;
  draw();
};
slider.oninput = draw;
for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-angle]'))
  b.onclick = () => {
    slider.value = b.dataset['angle']!;
    draw();
  };
let start = 0;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  start = Number(slider.value) - e.clientX * 0.6;
};
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  slider.value = String(((start + e.clientX * 0.6 + 540) % 360) - 180);
  draw();
};
new ResizeObserver(draw).observe(main);
draw();
