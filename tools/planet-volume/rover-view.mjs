import * as T from 'three/webgpu';
import { attribute, color, dot, float, length, mix, normalFlat, positionLocal, positionWorld,
  sin, smoothstep, uniform, vec3, cameraViewMatrix } from 'three/tsl';
import { createPool } from './earth-pool.mjs';
import { R,span } from './rover-field.mjs';

const v=(...xyz)=>new T.Vector3(...xyz);
export async function view() {
  const renderer=new T.WebGPURenderer({antialias:true,reversedDepthBuffer:true});
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU required');
  renderer.setSize(1280,720);
  document.body.append(renderer.domElement);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(57,16/9,0.08,55000000);
  scene.background=new T.Color(0x95c5de);
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide}), cut=uniform(0), centre=uniform(0);
  mat.positionNode=positionLocal.sub(vec3(0,R,0)).add(attribute('residual','vec3'));
  const p=positionWorld, h=p.y, z=p.z.abs(), n=normalFlat.transformNormalByInverseViewMatrix(cameraViewMatrix);
  const u=p.x.mod(2*span).sub(span).abs();
  const layer=h.mul(4.6).add(sin(p.z.mul(0.64))).add(sin(p.x.mul(0.43)).mul(1.3));
  const rock=mix(color(0x9b3c2c),color(0xf79653),sin(layer).mul(0.2).add(sin(layer.mul(0.26)).mul(0.32)).add(0.5));
  const track=float(1).sub(smoothstep(0.09,0.18,z.sub(0.75).abs()));
  const dust=mix(color(0xffcb83),color(0xcd8346),track.mul(0.6));
  const base=mix(rock,dust,smoothstep(0.62,0.96,n.y).mul(float(1).sub(smoothstep(0.6,1.6,h))));
  const light=dot(n,vec3(-0.48,0.72,0.5)).max(0).mul(0.83).add(0.38);
  const shade=smoothstep(1.2,6.4,u).mul(0.72).add(0.28);
  const land=base.mul(light).mul(mix(shade,float(1),smoothstep(2,6,h.max(z))));
  const footprint=p.x.sub(centre).abs().lessThan(2*span).and(z.lessThan(span));
  const grid=p.x.div(span).fract().sub(0.5).abs().greaterThan(0.493);
  const debug=mix(land.mul(0.4),mix(land,color(0x36ffde),0.39),footprint);
  mat.colorNode=mix(mix(land,mix(debug,color(0xcfffff),grid),cut),color(0x95c5de),smoothstep(32,140,length(p.sub(vec3(centre,0,0)))));
  const pool=createPool(scene,mat,true);
  mat.maskNode=mat.maskNode.and(cut.lessThan(0.5).or(p.z.lessThan(1.4).and(p.z.greaterThan(-span))));
  let live=new Map();
  const sun=new T.DirectionalLight(0xffecd3,2.6);
  sun.position.set(-5,8,4);
  scene.add(sun,new T.HemisphereLight(0xfffaff,0xc88867,1.8));

  const car=new T.Group();
  scene.add(car);
  function part(parent,geometry,rgb,x,y,z) {
    const obj=new T.Mesh(geometry,new T.MeshStandardMaterial({color:rgb}));
    obj.position.set(x,y,z);
    parent.add(obj);
    return obj;
  }
  const box=(a,b,c,...args)=>part(car,new T.BoxGeometry(a,b,c),...args);
  const black=0x172534, ivory=0xfff7dc, orange=0xff7314;
  box(2.36,0.4,1.16,orange,0,0.27,0);
  box(2.48,0.13,1.1,black,0,0.02,0);
  box(1.38,0.5,1.04,black,0.24,0.7,0);
  box(1.51,0.095,1.18,ivory,0.24,0.99,0);
  box(0.69,0.34,1.03,ivory,-0.83,0.64,0);
  box(0.09,0.47,1.07,orange,0.13,0.7,0);
  for (const side of [-1,1]) {
    box(0.08,0.13,0.28,0xff260a,-1.19,0.35,side*0.38);
    box(0.08,0.16,0.32,ivory,1.19,0.35,side*0.38);
    box(0.48,0.13,0.08,ivory,0.2,0.25,side*0.58);
  }
  box(0.035,0.57,0.035,black,-0.78,1,0.39);
  box(0.07,0.1,0.07,orange,-0.78,1.33,0.39);
  const wheels=Array.from({length:4},()=>{
    const group=new T.Group();
    scene.add(group);
    for (const [radius,width,rgb] of [[0.45,0.34,0x101623],[0.28,0.35,ivory],[0.15,0.38,black]]) {
      part(group,new T.CylinderGeometry(radius,radius,width,24),rgb,0,0,0).rotation.x=Math.PI/2;
    }
    part(group,new T.BoxGeometry(0.48,0.064,0.39),orange,0,0,0);
    return group;
  });
  const shadow=new T.Mesh(new T.CircleGeometry(1,32),new T.MeshBasicMaterial({color:0x271b21,transparent:true,opacity:0.53}));
  shadow.rotation.x=-Math.PI/2;
  shadow.scale.set(1.56,1.08,1);
  scene.add(shadow);

  const hud=document.createElement('div');
  hud.style.cssText='position:absolute;inset:0;color:#fff;font:600 18px Segoe UI;font-variant-numeric:tabular-nums';
  hud.innerHTML=`<div style="position:absolute;left:32px;top:28px;background:#071725e8;padding:15px 22px;border-left:4px solid #ffad57">
  <div style="font-size:14px;letter-spacing:2px;color:#ffc784">EARTH RADIUS &nbsp; / &nbsp; 6,371 KM</div>
  <div id="title" style="font-size:27px"></div></div>
  <div id="speed" style="position:absolute;right:32px;top:28px;background:#071725e8;padding:12px 18px"></div>
  <div style="position:absolute;bottom:24px;left:32px;right:32px;padding:15px 24px;background:#071725ee">
  <div style="display:flex;justify-content:space-between;margin-bottom:12px"><span style="color:#74f9e5">Active collision &nbsp; · &nbsp; 8 tiles</span>
  <span id="status"></span><span id="count"></span></div>
  <div style="height:24px;position:relative;background:#233747;overflow:hidden"><div id="band" style="position:absolute;inset:0 auto;background:#148f89"></div>
  <div id="future" style="position:absolute;inset:0 auto;box-sizing:border-box;border:2px dashed #ffb951"></div>
  <div id="grid" style="position:absolute;inset:0"></div>
  <div id="dot" style="position:absolute;width:13px;height:13px;border:3px solid white;margin:2px -9px;border-radius:100%;background:#ff7821"></div></div></div>`;
  document.body.append(hud);
  const el=id=>hud.querySelector('#'+id);
  const scale=100/14;
  for (const id of ['future','band']) el(id).style.width=4*scale+'%';
  el('grid').style.background='repeating-linear-gradient(90deg,#b2f6ff8c 0 2px,transparent 2px '+scale+'%)';
  const frustum=new T.Frustum(), eye=v(), matrix=new T.Matrix4();
  let time=0;
  function install(packet,smooth) {
    const next=new Map(live);
    const keep=new Set(packet.keys);
    for (const k of live.keys()) if (!keep.has(k)) next.delete(k);
    for (const obj of packet.batch) next.set(obj.key,obj);
    if (next.size!==keep.size || packet.pinned.some(k=>!next.has(k))) throw Error('Missing visible tiles');
    pool.replace(live,next,packet,time,smooth);
    live=next;
  }
  function draw(run,alpha) {
    const {pose,previous,active,pending,ready}=run.state;
    time=(run.tick+alpha)*1000/60;
    const node=i=>v().fromArray(previous,i*3).lerp(v().fromArray(pose,i*3),alpha);
    const a=node(0), b=node(1), c=node(3);
    car.position.copy(b).lerp(c,0.5);
    const axis=a.clone().sub(b).normalize(), side=a.clone().sub(c).normalize();
    car.quaternion.setFromRotationMatrix(matrix.makeBasis(axis,v().crossVectors(side,axis).normalize(),side));
    for (const [i,{hinge}] of run.car.wheels.entries()) {
      const wheel=wheels[i];
      wheel.position.copy(node(hinge[3])).lerp(node(hinge[4]),0.5);
      const rim=node(hinge[5]).sub(wheel.position);
      wheel.rotation.z=Math.atan2(rim.y,rim.x);
    }
    const {x,y,z}=car.position;
    shadow.position.set(x,y-0.406,z);
    shadow.rotation.y=car.rotation.z;
    const section=run.tick>=300 && run.tick<840;
    cut.value=Number(section);
    scene.background.set(section?0x132737:0x95c5de);
    centre.value=active*2*span;
    if (section) {
      camera.position.set(x-0.5,4.1,15);
      camera.lookAt(x,2.55,0);
    } else {
      const direction=run.tick<300?1:-1;
      camera.position.set(x-direction*5.1,y+1.5,z+1.12*direction);
      camera.lookAt(x+direction*1.2,y+0.28,z);
    }
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),
      camera.coordinateSystem,camera.reversedDepth);
    // The scene is relative to the fixed polar anchor, including its camera.
    pool.draw(live,frustum,eye.set(0,R,0),time);
    const speed=(pose[0]-previous[0])*60;
    el('title').textContent=section?'Cutaway   /   Collision in teal':run.tick<300?'Through the first arch':'Return through the arches';
    el('speed').textContent=(speed<0?'Reverse   ':'Forward   ')+Math.abs(speed).toFixed(1)+' m/s';
    el('status').textContent=pending===undefined?'Following the rover':ready?'Next section ready':'Next section delayed';
    el('status').style.color=pending===undefined?'white':'#ffc567';
    el('count').textContent=run.data.events.filter(e=>e.swap>0).length+' swaps   ·   '+run.data.crossings+' tile crossings';
    el('band').style.left=(5+2*active)*scale+'%';
    el('dot').style.left=(7+x/span)*scale+'%';
    el('future').style.display=pending===undefined?'none':'block';
    if (pending!==undefined) el('future').style.left=(5+2*pending)*scale+'%';
    renderer.render(scene,camera);
  }
  return {draw,install,stats:pool.stats,done:()=>renderer.backend.device.queue.onSubmittedWorkDone()};
}
