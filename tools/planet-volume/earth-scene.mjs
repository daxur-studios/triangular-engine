import * as T from 'three/webgpu';
import { attribute, cameraViewMatrix, color, dot, float, length, mix, mx_fractal_noise_float,
  normalFlat, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { R, regions, eye } from './earth.mjs';
import { durations, titles, view } from './flight.mjs';
import { createPool, fadeMs } from './earth-pool.mjs';

const renderer = new T.WebGPURenderer({ antialias:true, reversedDepthBuffer:true });
await renderer.init();
if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU required');
renderer.setSize(1280,720);
document.body.append(renderer.domElement);
const scene = new T.Scene(), camera = new T.PerspectiveCamera(55,16/9,0.15,55000000);
scene.background = new T.Color();
const v = a => new T.Vector3(...a);
const high = uniform(new T.Vector3()), low = uniform(new T.Vector3()), near = uniform(new T.Vector3());
const up = uniform(new T.Vector3()), light = uniform(new T.Vector3()), orbit = uniform(0), debug = uniform(0);
const mat = new T.MeshBasicNodeMaterial();
// Subtract identical body-space pairs at every shared vertex. The camera
// sees small local floats even when a tile on another face meets this one.
mat.positionNode = positionLocal.sub(high).add(attribute('residual','vec3').sub(low));
const p = positionWorld.add(near);
const norm = normalFlat.transformNormalByInverseViewMatrix(cameraViewMatrix);
const h = dot(p,up);
const rock = mx_fractal_noise_float(p.mul(0.062),3);
const bands = sin(h.mul(0.56).add(rock.mul(2)).add(sin(p.x.mul(0.025)).mul(2))).mul(0.23)
  .add(sin(h.mul(0.19).add(rock)).mul(0.23)).add(0.5);
const cliff = mix(color(0x8a3c31),color(0xfca368),bands);
const sand = mix(cliff,color(0xf9c481),smoothstep(0.6,0.98,dot(norm,up)).mul(0.86));
const local = sand.mul(rock.mul(0.18).add(1)).mul(dot(norm,light).max(0).mul(0.98).add(0.34)
  .add(dot(norm,up).mul(0.16)));
const dir = positionWorld.add(high).normalize();
const regionsNoise = mx_fractal_noise_float(dir.mul(5.4),6).add(mx_fractal_noise_float(dir.mul(186),5).mul(0.5))
  .add(mx_fractal_noise_float(dir.mul(2370),4).mul(0.28));
const planet = mix(color(0x633437),color(0xe9a564),smoothstep(-0.71,0.66,regionsNoise))
  .mul(dot(dir,vec3(-0.71,0.46,0.5)).max(0).mul(1.3).add(0.09))
  .add(color(0x73c2ef).mul(float(1).sub(dot(dir,positionWorld.normalize().negate()).max(0)).pow(4)));
const fog = smoothstep(130,1450,length(positionWorld));
const look = mix(mix(local,color(0xc8dde9),fog.mul(0.72)),planet,orbit);
const lod = attribute('resolution','float');
const zones = mix(mix(color(0x263662),color(0x0ababd),smoothstep(13,17,lod)),
  color(0xffb32b),smoothstep(16,18,lod)).mul(dot(norm,light).max(0).add(0.38));
mat.colorNode = mix(look,zones,debug);
const fast=!window.legacy && !window.reference;
const pool=window.legacy ? null : createPool(scene,mat,fast);
let accepted=0;
let simulationTime;
const now=()=>simulationTime ?? performance.now();

const worker = new Worker('/worker.js',{type:'module'});
let live = new Map(), revision = 0, pending = false, deepest = 0, replaced = 0, triangles = 0, bytes = 0;
function request({camera,cut},delay=0,restart=false) {
  if (pending) throw Error('Overlapping request');
  pending = true;
  const id = ++revision;
  return new Promise((resolve,reject) => {
    worker.onerror = e => reject(Error(e.message));
    worker.onmessage = ({data}) => { pending=false; resolve({...data,id}); };
    const resident=fast && accepted && id===accepted+1 ? null : [...live.keys()];
    worker.postMessage({camera,cut,delay,resident,pooled:!!pool,restart,fast,id,accepted});
  });
}
function install(packet,smooth=true) {
  const {keys,batch,deepest:level,id}=packet;
  if (id!==revision) return false;
  if (!keys) {
    if (!fast || batch.length || deepest!==level) throw Error('Invalid unchanged cover');
    pool.replace(live,live,packet,now(),smooth);
    replaced=0;
    accepted=id;
    return true;
  }
  const next = new Map();
  for (const key of keys) if (live.has(key)) next.set(key,live.get(key));
  if (pool) {
    for (const obj of batch) next.set(obj.key,obj);
  } else for (const {key,high,low,indices,level} of batch) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(high,3));
    geo.setAttribute('residual',new T.BufferAttribute(low,3));
    geo.setAttribute('resolution',new T.BufferAttribute(new Float32Array(high.length/3).fill(level),1));
    geo.setIndex(new T.BufferAttribute(indices,1));
    geo.computeBoundingSphere();
    geo.boundingSphere.radius += 1;
    const object = new T.Mesh(geo,mat);
    object.frustumCulled=false;
    object.userData.bytes=high.byteLength+low.byteLength+indices.byteLength+high.byteLength/3;
    next.set(key,object);
  }
  if (next.size!==keys.length || keys.some(k=>!next.has(k))) throw Error('Partial cover');
  if (pool) pool.replace(live,next,packet,now(),smooth);
  else for (const [key,obj] of live) if (!next.has(key)) { scene.remove(obj); obj.geometry.dispose(); }
  triangles=bytes=0;
  for (const obj of next.values()) {
    if (pool) {
      triangles+=obj.indices.length/3;
      bytes+=obj.bytes;
    } else {
      if (!obj.parent) scene.add(obj);
      triangles+=obj.geometry.index.count/3;
      bytes+=obj.userData.bytes;
    }
  }
  live=next;
  deepest=level;
  replaced=batch.length;
  accepted=id;
  return true;
}

const hud = document.createElement('div'), info = document.createElement('div');
hud.style='position:absolute;top:27px;left:31px;padding:13px 20px;background:#101d31ee;border-left:5px solid #ffbe71;color:white;font:600 25px Segoe UI';
info.style='position:absolute;bottom:26px;right:30px;padding:11px 18px;background:#101d31ee;border-radius:5px;color:white;font:600 19px Segoe UI';
document.body.append(hud,info);
const frustum = new T.Frustum(), bound = new T.Sphere();
let submitting;
function render(frame,shot,overlay=true) {
  const {site,from,to,cut}=frame;
  const eyePos = v(from), altitude = eyePos.length()-R;
  high.value.fromArray(from.map(Math.fround));
  low.value.copy(eyePos).sub(high.value);
  near.value.copy(eyePos).sub(v(eye(site,0,0,0)));
  up.value.fromArray(regions[site].up);
  light.value.copy(up.value).multiplyScalar(0.72).addScaledVector(v(regions[site].east),-0.68)
    .addScaledVector(v(regions[site].north),-0.45).normalize();
  camera.up.copy(up.value);
  camera.lookAt(v(to).sub(eyePos));
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),
    camera.coordinateSystem,camera.reversedDepth);
  if (pool) pool.draw(live,frustum,eyePos,now());
  else for (const obj of live.values()) {
    bound.copy(obj.geometry.boundingSphere);
    bound.center.sub(eyePos);
    obj.visible=frustum.intersectsSphere(bound);
  }
  orbit.value = T.MathUtils.smoothstep(altitude,380,3500);
  debug.value = shot===2 ? 1 : 0;
  scene.background.set(0x9ac7e1).lerp(new T.Color(0x030a1b),T.MathUtils.smoothstep(altitude,8000,80000));
  if (overlay) {
    hud.innerHTML='<div style="font:700 14px Segoe UI;letter-spacing:2px;color:#ffc97d;margin-bottom:5px">EARTH RADIUS &nbsp; / &nbsp; 6,371 KM</div>'+titles[shot];
    const note = shot>=6 ? (ms<1800 ? 'Coarse' : ms>=1800+fadeMs*10 || shot===6 ? 'Fine' : 'Blending') :
      shot===2 ? 'Gold is finest &nbsp; • &nbsp; Teal is intermediate' :
      shot===3 ? (cut ? 'Passage open' : 'Solid mesa') : 'Finest level &nbsp; '+deepest;
    info.innerHTML=note+' &nbsp; / &nbsp; '+live.size+' live tiles';
  }
  submitting=performance.now();
  renderer.render(scene,camera);
}

let shot=0,ms=0,last=-1;
window.setShot = async n => { shot=n; ms=0; last=-1; await window.show(0); };
window.show = async dt => {
  ms+=dt;
  const t=Math.min(ms/durations[shot],1), frame=view(shot,t);
  // Stepped video waits for the worker at each sample. Real-time measurement below never waits to draw.
  simulationTime=shot>=6 ? ms/10 : ms;
  const step=shot>=6 ? Number(ms>=1800) : Math.round(ms*0.03);
  if (last!==step) {
    // Reset selector hysteresis for both endpoints of the fixed-camera
    // comparison, including when revisiting them in a different order.
    if (!install(await request(frame,0,shot>=6),last!==-1 && shot!==6)) throw Error('Stale shot');
    last=step;
  }
  render(frame,shot);
};

// Capture the actual WebGPU canvas, excluding DOM labels. An intermediate
// pixel should match one endpoint. A transient hole would expose sky instead.
window.transitions = async () => {
  const ctx=new OffscreenCanvas(1280,720).getContext('2d',{willReadFrequently:true});
  const capture=async dt=>{
    await window.show(dt);
    ctx.drawImage(renderer.domElement,0,0);
    return ctx.getImageData(0,0,1280,720).data;
  };
  const delta=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
  const changes=(a,b)=>{
    let changed=0;
    for (let i=0;i<a.length;i+=4) if (delta(a,b,i)>12) changed++;
    return changed;
  };
  await window.setShot(6);
  const coarse=await capture(0), fine=await capture(1800);
  const instant=changes(coarse,fine);
  await window.setShot(7);
  let before=await capture(0), unexpected=0;
  const blended=[];
  if (changes(coarse,before)) throw Error('Coarse endpoints disagree');
  for (let i=0;i<=7;i++) {
    const frame=await capture(i ? 10000/60 : 1800);
    for (let p=0;p<frame.length;p+=4) {
      if (delta(coarse,frame,p)>12 && delta(fine,frame,p)>12) unexpected++;
    }
    blended.push(changes(before,frame));
    before=frame;
  }
  if (changes(fine,before)) throw Error('Fine endpoints disagree');
  // Reverse twice within one fade, then interrupt it. Returning keys must
  // not reuse the previous interval or leave holes in the older cover.
  let overlapping=0;
  for (const [t,smooth] of [[0,true],[1,true],[0,true],[1,false]]) {
    simulationTime+=20;
    const pose=view(7,t);
    install(await request(pose,0,true),smooth);
    simulationTime+=15;
    render(pose,7,false);
    ctx.drawImage(renderer.domElement,0,0);
    const frame=ctx.getImageData(0,0,1280,720).data;
    if (!smooth && changes(fine,frame)) throw Error('Old terrain persisted: '+changes(fine,frame));
    for (let p=0;p<frame.length;p+=4) {
      if (delta(coarse,frame,p)>12 && delta(fine,frame,p)>12) overlapping++;
    }
  }
  return {instant,blended,unexpected,overlapping};
};

window.measure = async () => {
  const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
  const device=renderer.backend.device;
  const samples={baseline:[],frames:[],swaps:[],worker:[],selection:[],assembly:[],install:[],latency:[],delayed:[],tiles:[],resident:[],triangles:[],bytes:[]};
  const flights={};
  const start=performance.now();
  install(await request(view(0,0)));
  render(view(0,0),0,false);
  await device.queue.onSubmittedWorkDone();
  const cold=performance.now()-start;
  // Reverse course before a delayed response arrives.
  const original=live;
  const old=request(view(1,0.5),130);
  revision++;
  if (install(await old) || live!==original) throw Error('Stale result installed');
  for (let i=0;i<30;i++) { await tick();render(view(0,0),0,false); }
  let previous=await tick(), delayedFrames=0, swaps=0;
  for (const [shot,steps] of [[0,32],[1,24],[3,16],[4,24],[5,16]]) {
    for (let i=0;i<=steps;i++) {
      const frame=view(shot,i/steps), delay=shot===3 && i===7 ? 220 : 0;
      const before=live, sent=performance.now();
      let result, failure;
      request(frame,delay).then(r=>{result=r;},e=>{failure=e;});
      let time;
      do {
        time=await tick();
        samples.frames.push(time-previous);
        previous=time;
        if (failure) throw failure;
        if (live!==before) throw Error('Cover changed before completion');
        if (!result) {
          if (delay) delayedFrames++;
          render(view(shot,Math.min(1,(Math.max(0,i-1)+Math.min(1,(time-sent)/100))/steps)),shot,false);
        }
      } while (!result);
      const begin=performance.now();
      if (!install(result,i>0)) throw Error('Dropped request');
      const cost=performance.now()-begin;
      render(frame,shot,false);
      await device.queue.onSubmittedWorkDone();
      const finished=performance.now();
      if (replaced) {
        samples.swaps.push(finished-begin);
        samples.worker.push(result.generation);
        samples.selection.push(result.selection);
        samples.assembly.push(result.generation-result.selection);
        samples.install.push(cost);
        samples[delay?'delayed':'latency'].push(finished-sent);
        samples.tiles.push(replaced);
        swaps++;
      }
      samples.resident.push(live.size);
      samples.triangles.push(triangles);
      samples.bytes.push(bytes);
      if (shot===4 && i===12) {
        previous=await tick();
        for(let n=0;n<90;n++) {
          const time=await tick();
          samples.baseline.push(time-previous);
          previous=time;
          render(frame,shot,false);
        }
      }
    }
  }
  if (delayedFrames<1 || !samples.delayed.length) throw Error('Missing delay');
  // Independent fixed-speed pass. Sample the latest eye as soon as the
  // worker is free. No waiting for either generation or GPU completion.
  const routes=[['tunnel',[4]],['descent',[0,1]]];
  if (window.repeatTunnel) routes.push(['tunnel2',[4]],['tunnel3',[4]]);
  for (const [name,shots] of routes) {
    install(await request(view(shots[0],0)),false);
    render(view(shots[0],0),shots[0],false);
    await device.queue.onSubmittedWorkDone();
    let packet, error, sent;
    const intervals=samples[name]=[], age=samples[name+'Age']=[], costs=samples[name+'SwapFrames']=[];
    const trace=flights[name]=[];
    const first=previous=await tick();
    let swapped=false;
    for (;;) {
      const time=await tick();
      if (trace.length) trace.at(-1).interval=time-previous;
      intervals.push(time-previous);
      if (swapped) costs.push(time-previous);
      swapped=false;
      previous=time;
      if (error) throw error;
      const received=packet;
      const wraps=pool?.stats.wraps;
      if (packet) {
        if (!install(packet)) throw Error('Unexpected revision');
        if (replaced) { swapped=true; age.push(time-sent); }
        packet=undefined;
      }
      let elapsed=time-first, shot=shots[0];
      if (shots.length>1 && elapsed>=durations[shot]) {
        elapsed-=durations[shot];
        shot=shots[1];
      }
      const t=Math.min(elapsed/durations[shot],1), frame=view(shot,t);
      const ageMs=received ? time-sent : 0;
      if (!pending && t<1) {
        sent=time;
        request(frame).then(data=>{packet=data;},e=>{error=e;});
      }
      const drawing=performance.now();
      render(frame,shot,false);
      const end=performance.now();
      trace.push({shot,t,tiles:received?.batch.length,worker:received?.generation,ageMs,
        prepare:drawing-time,draw:submitting-drawing,submit:end-submitting,cpu:end-time,
        upload:pool?.stats.upload,wrap:pool?.stats.wraps!==wraps});
      if (t===1 && !pending && !swapped) break;
    }
    if (!age.length || error) throw error ?? Error('No continuous swaps');
  }
  return {cold,delayedFrames,swaps,samples,stats:pool?.stats,flights};
};
