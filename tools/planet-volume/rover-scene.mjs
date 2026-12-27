import { Core } from 'rover-physics';
import { drive,lengthTicks } from './rover-drive.mjs';
import { view } from './rover-view.mjs';
import { threaded } from './rover-threaded.mjs';

const core=await Core.load(new Uint8Array(await (await fetch('/core.wasm')).arrayBuffer()));
const scene=await view();
const now=()=>performance.now(), next=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(now())));
let run,elapsed;
async function start(delay) {
  const start=now();
  run=drive(core,delay,scene.install);
  elapsed=0;
  await run.init();
  scene.draw(run,0);
  await scene.done();
  run.data.startup=now()-start;
}

window.begin=()=>start(27);
window.show=async dt=>{
  elapsed+=dt;
  const target=Math.min(lengthTicks,elapsed*0.06);
  while (run.tick<Math.floor(target)) {
    if (!run.advance()) await run.waiting;
  }
  scene.draw(run,target%1);
  await scene.done();
};
window.finish=()=>run.finish();

// Continuous wall-clock run. No GPU fence between frames during the drive.
window.measure=async (delay,worker=false)=>{
  if (worker) return threaded(scene,delay);
  await start(delay);
  const frames=[], startTime=await next();
  let last=startTime, debt=0;
  while (run.tick<lengthTicks) {
    const start=now(), before=run.tick, eventCount=run.data.events.length;
    let blocked=false;
    while (debt>=1 && run.tick<lengthTicks) {
      if (!run.advance()) { blocked=true;run.data.blocked++;break; }
      debt--;
    }
    const draw=now();
    scene.draw(run,Math.min(debt,1));
    const end=now();
    last=await next();
    frames.push({tick:run.tick,steps:run.tick-before,start:start-startTime,requested:run.data.events.length>eventCount,blocked,
      sim:draw-start,render:end-draw,cpu:end-start,interval:last-start});
    debt=(last-startTime)*0.06-run.tick;
    if (last-startTime>120000) throw Error('Drive failed to complete');
  }
  await scene.done();
  const data=run.finish();
  return {...data,frames,epoch:performance.timeOrigin+startTime,stats:scene.stats,duration:last-startTime};
};
