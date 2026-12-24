import * as T from 'three';
import { domain, elevation, type Shape } from './domain';
import { oceanPass } from './ocean';
import { markers, sky } from './scene';
import { wavePatch, sample, type Factory, type Sea } from './patch';
import { tug, mooringPose } from './boat';
import { beach, chart } from './beach';
import { foamMap } from './foam';
import type { surf, Surf } from './surf';

const factory=(window as Window & {waveFactory?:Factory}).waveFactory;
const shore=(window as Window & {surfFactory?:typeof surf}).surfFactory;

const element = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const renderer = new T.WebGLRenderer({canvas:document.querySelector('canvas')!, powerPreference:'high-performance'});
const target = new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1)});
const scene = new T.Scene(), camera = new T.PerspectiveCamera(60,1,.04,500);
const line = markers(), key = new T.DirectionalLight(0xfff5df,2.7);
scene.add(line, key, new T.HemisphereLight(0xe6f7ff,0x508ca8,1.6));
const pass = oceanPass(!!factory,!!shore), u = pass.uniforms;
// Both beach variants can skip submerged-lens sampling at this dry camera.
const control=shore?oceanPass(true):null;
if(control) {
  control.defines['DRY_VIEW']=1;
  for(const key of ['enabled','image','depthMap','basis','extent','sun','clip','h','k','axial','time','lens','strength','localSea'])
    control.uniforms[key]=u[key];
  element('number').textContent='TRIANGULAR  /  03';
  element('title').textContent='At the shore';
  element('weather').hidden=false;
  element('boat').textContent='Foam';
  element('boat').setAttribute('aria-pressed','true');
  element('surface').textContent='Beach';
  element('high').textContent='Overhead';
  element('below').textContent='Low angle';
  element('look').hidden=false;
  element('play').hidden=true;
  element('lens').parentElement!.hidden=true;
  element('path').setAttribute('aria-label','Beach camera height');
}
const hull=factory?tug():null;
if(hull) {
  scene.add(hull);
  line.position.x=-10;
  line.children[0].visible=false;
  element('number').textContent='TRIANGULAR  /  02';
  element('title').textContent='Riding the swell';
  element('weather').hidden=false;
}
const skyMaterial = sky();
const triangle = new T.BufferGeometry();
triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
const background = new T.Mesh(triangle,skyMaterial), water = new T.Mesh(triangle,pass);
water.frustumCulled = background.frustumCulled = false;
background.renderOrder = -10;
scene.add(background);
u.image.value = target.texture;
u.depthMap.value = target.depthTexture;
u.clip.value.set(camera.near,camera.far);
for (const name of ['basis','extent','sun']) skyMaterial.uniforms[name].value = u[name].value;

const path = element<HTMLInputElement>('path'), lens = element<HTMLInputElement>('lens');
let shape: Shape = 'planet', progress = 0, clock = 0, running = false, frozen = false;
let pitch = 0, yaw = 0;
let sea:Sea|undefined, patch:ReturnType<typeof wavePatch>|undefined;
let surfSea:Surf|undefined,sand:ReturnType<typeof beach>|undefined,deepPatch:typeof patch;
let foamTicks=0;
let swell=.24, carry=0, tiltDegrees=0, held=false, rippleTime=0;
const radiusOf=()=>shape==='cylinder'?1200:6371000;
function startSea() {
  if(!factory && !shore) return;
  patch?.dispose();
  sea?.dispose();
  if(shore && control) {
    if(sand) { scene.remove(sand.group); sand.dispose(); }
    deepPatch?.dispose();
    surfSea=shore(shape,radiusOf(),swell);
    patch=wavePatch(shape,radiusOf(),surfSea,pass,true,foamMap);
    simulate(360); // Arrive on a beach that already has foam.
    deepPatch=undefined;
    sand=beach(shape,radiusOf(),swell,u.slopes.value,u);
    scene.add(sand.group);
  } else if(factory) {
    sea=factory(shape,radiusOf(),swell);
    patch=wavePatch(shape,radiusOf(),sea,pass);
  }
  carry=0;
  rippleTime=0;
  clock=0;
}
function weather(metres:number) {
  swell=metres;
  document.querySelectorAll<HTMLButtonElement>('[data-sea]').forEach(b=>{
    b.setAttribute('aria-pressed',String(Number(b.dataset['sea'])===swell));
  });
  startSea();
  frame();
}
function errors() {
  if(!sea || !patch) return [];
  const p=sea.points(), w=sea.weights(), deviations=[];
  for(let i=0;i<p.length;i+=3) {
    deviations.push(Math.abs(sample(patch.field,w,p[i],p[i+2])-sea.level(p[i],p[i+2])));
  }
  return deviations;
}
function boat() {
  seek(.72*(1-Math.log1p(4.8)/Math.log1p(domain(shape,radiusOf()).top)));
  pitch=shape==='cylinder'?-.205:-.165;
  frame();
}
function resize() {
  const width = innerWidth, height = innerHeight;
  renderer.setSize(width,height,false);
  target.setSize(width,height);
  camera.aspect = width/height;
  camera.fov = Math.max(60,2*Math.atan(.42/camera.aspect)*180/Math.PI);
  camera.updateProjectionMatrix();
  const tan = Math.tan(camera.fov*Math.PI/360);
  u.extent.value.set(camera.aspect*tan,tan);
}
function prepare() {
  const radius = radiusOf();
  const body = domain(shape,radius);
  const altitude=shore?3.35+19*(1-progress)**2:elevation(progress,body.top);
  const h = altitude+(sea?.level(0,0)??0)*(1-T.MathUtils.smoothstep(Math.abs(altitude),.1,3.6));
  const cylinder = shape === 'cylinder';
  const rotation = cylinder ? Math.sqrt(9.81/radius)*clock : 0;
  // At the axis the camera is inertial. It rolls with the habitat near the wall.
  const roll = cylinder ? cameraRoll : 0;
  const dip = Math.acos(1/(1+Math.max(0,body.curvature*h)));
  const approach = .045 + .13*T.MathUtils.smoothstep(h,1,28);
  const angle = cylinder ? .015 : T.MathUtils.lerp(dip+approach, Math.PI/2,
    shape==='planet' ? T.MathUtils.smoothstep(h/radius,.25,2) : 0);
  const tilt = angle + Math.min(altitude,0)*.141;
  camera.position.set(0,h,0);
  camera.rotation.set(pitch-tilt,yaw+(sea?0:.10)*(1-T.MathUtils.smoothstep(camera.aspect,.6,1)),roll,'YXZ');
  if(shore) {
    const look=.72*T.MathUtils.smoothstep(progress,0,1);
    camera.rotation.set(pitch-Math.atan(h*Math.cos(look)/8),yaw+(cylinder?Math.PI/2:0)-look,0,'YXZ');
  }
  camera.updateMatrixWorld();
  u.basis.value.setFromMatrix4(camera.matrixWorld);
  u.h.value = h;
  u.k.value = body.curvature;
  u.axial.value = body.axial;
  u.time.value = rippleTime;
  u.strength.value=sea || shore ? .24+.29*swell : 1;
  if(hull && sea) {
    hull.visible=h<150;
    tiltDegrees=mooringPose(hull,sea.points());
  }
  u.lens.value = Number(lens.value)/100;
  u.sun.value.set(.38,.26,-1).normalize();
  if(cylinder) u.sun.value.applyAxisAngle(new T.Vector3(0,0,1),rotation);
  key.position.copy(u.sun.value);
  skyMaterial.uniforms.altitude.value = shape==='planet' ? h : 0;
  skyMaterial.uniforms.planet.value = body.curvature;
  line.visible = !shore && h < 150;
  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  return h;
}
function draw(enabled = true, waves=true, deep=false) {
  u.enabled.value = enabled;
  u.localSea.value=!!(enabled && waves && patch && u.h.value<150);
  let selected=patch;
  if(deep && control && surfSea) {
    selected=deepPatch??=wavePatch(shape,radiusOf(),surfSea,control);
    water.material=control;
  } else water.material=pass;
  if(u.localSea.value) selected!.draw(renderer,camera,target.width,target.height);
  renderer.render(water,camera);
}
function simulate(steps:number) {
  const active=surfSea??sea;
  for(let i=0;i<steps;i++) {
    active?.step();
    if(surfSea && ++foamTicks%2===0) patch?.churn(renderer);
  }
}
let cameraRoll = 0;
function frame(dt = 0) {
  if (!frozen) {
    rippleTime+=dt;
    if(!held) clock += dt;
    if((sea || shore) && !held) {
      carry+=dt*60;
      const steps=Math.floor(carry+1e-9);
      carry-=steps;
      simulate(steps);
    }
    // Settle into the rotating frame without multiplying the accumulated
    // angle by altitude (which would spin a late descent many times).
    if (shape === 'cylinder' && !held && !shore) {
      const rate = Math.sqrt(9.81/1200);
      const follow = T.MathUtils.smoothstep(progress,0,.27);
      cameraRoll += dt*(rate*(1-follow) - 1.8*follow*cameraRoll);
    }
  }
  if (running) {
    progress = Math.min(1,progress + dt * (progress < .56 ? .068 : .038));
    if (progress === 1) play(false);
  }
  const h = prepare();
  draw();
  path.value = String(Math.round(progress*10000));
  element('height').textContent = h>=1000 ? (h/1000).toLocaleString('en',{maximumFractionDigits:1})+' km' : h.toFixed(2)+' m';
  element('info').textContent = shape==='planet' ? '6,371 km radius' : shape==='plane' ? 'Flat horizon' : '1.2 km radius · 0.86 rpm';
  element('lensValue').textContent = lens.value+' cm';
  if(sea) element('tilt').textContent='Tilt '+tiltDegrees.toFixed(1)+'°';
  if(surfSea) {
    const edge=surfSea.edge();
    element('tilt').textContent=(edge>=0?'+':'')+edge.toFixed(1)+' m';
    element('tilt').title='Wash at stakes relative to still water. Positive is inland.';
  }
}
function play(on:boolean) {
  running=on;
  element('play').textContent = on ? 'Stop' : progress===1 ? 'Replay' : 'Dive';
}
function seek(p:number) {
  progress=p;
  cameraRoll = 0;
  yaw=pitch=0;
  play(false);
  frame();
}
function world(value:Shape) {
  const follow=!!sea && Math.abs(elevation(progress,domain(shape,radiusOf()).top)-4.8)<.001;
  shape=value;
  startSea();
  document.querySelectorAll<HTMLButtonElement>('[data-world]').forEach(b => {
    b.setAttribute('aria-pressed',String(b.dataset['world']===shape));
  });
  if(follow) boat();
  else seek(progress);
}
document.querySelectorAll<HTMLButtonElement>('[data-world]').forEach(b => {
  b.onclick=()=>world(b.dataset['world'] as Shape);
});
element('high').onclick=()=>seek(0);
element('surface').onclick=()=>seek(shore ? .53 : .72);
element('below').onclick=()=>seek(shore?1:.87);
element('hold').onclick=()=>{
  held=!held;
  element('hold').setAttribute('aria-pressed',String(held));
  element('hold').textContent=held?'Resume':'Hold sim';
};
element('play').onclick=()=>{
  if(progress===1) seek(0);
  play(!running);
};
element('pause').onclick=()=>{
  frozen=!frozen;
  play(false);
  element('pause').textContent=frozen?'Thaw':'Freeze';
};
path.oninput=()=>seek(Number(path.value)/10000);
lens.oninput=()=>frame();
const canvas = renderer.domElement;
canvas.onwheel=e=>seek(T.MathUtils.clamp(progress+e.deltaY*.00017,0,1));
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId)) return;
  yaw+=e.movementX*.005;
  pitch=T.MathUtils.clamp(pitch+e.movementY*.005,-1.5,1.5);
  frame();
};
window.onresize=()=>{resize();frame();};
resize();
if(factory || shore) {
  document.querySelectorAll<HTMLButtonElement>('[data-sea]').forEach(b=>{
    b.onclick=()=>weather(Number(b.dataset['sea']));
  });
  element('boat').onclick=shore?()=>{
    u.foamEnabled.value=!u.foamEnabled.value;
    element('boat').setAttribute('aria-pressed',String(u.foamEnabled.value));
    frame();
  }:boat;
  element('look').onclick=()=>{
    const on=u.stylized.value=1-u.stylized.value;
    // Pattern scale, edge softness, relief, fine detail.
    u.foamLook.value.set(...(on?[.5,.05,0,.12]:[1,.13,.55,.42]) as [number,number,number,number]);
    element('look').setAttribute('aria-pressed',String(!!on));
    frame();
  };
  document.querySelector('[data-world=planet]')!.setAttribute('aria-pressed','true');
  weather(swell);
  if(shore) seek(.53);
  else boat();
} else world('planet');
function probe() {
  return patch?.probe(renderer).map(({y,foam,wet},i)=>{
    if(!surfSea) return Math.abs(y-sea!.level(2*(i%4)-3,i<4?-11:-13));
    const [x,z]=chart(shape,i%11-5,-2-Math.floor(i/11));
    const {curvature:k,axial}=domain(shape,radiusOf());
    const q=x*x+axial*z*z,base=-k*q/(1+Math.sqrt(1-k*k*q));
    const ref=surfSea.read(x,z);
    return {height:Math.abs(y-base-ref.height),foam:Math.abs(foam-ref.foam),wet:wet===(ref.depth>0)};
  });
}
Object.assign(window,{crossingLab:{frame,seek,world,prepare,draw,weather,boat,simulate,errors,
  probe,churn:()=>patch?.churn(renderer),edge:()=>surfSea?.edge(),
  state:()=>({tilt:tiltDegrees,points:Array.from(sea?.points()??[])}),gl:renderer.getContext()}});
if (!location.search.includes('stepped')) {
  let previous=performance.now();
  renderer.setAnimationLoop(now=>{
    if(!frozen || running) frame(Math.min(.1,(now-previous)/1000));
    previous=now;
  });
}
