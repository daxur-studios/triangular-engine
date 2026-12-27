import { Core } from 'rover-physics';
import { drive,lengthTicks } from './rover-drive.mjs';

// Keep the world and its preparation tickets together. Transfer visual tiles
// only at activation, in the same message as the first pose on that ground.
let run, visual;
function install({mesh,...packet}) { visual=packet; }
function publish() {
  const {tick,data,car,state:{previous,...state}}=run;
  const transfer=visual?.batch.flatMap(t=>[t.vertices.buffer,t.indices.buffer])??[];
  self.postMessage({tick,state,visual,crossings:data.crossings,
    wheels:tick===0?car.wheels.map(({hinge})=>({hinge})):undefined},[...new Set(transfer)]);
  visual=undefined;
}

async function simulate({delay,epoch,port}) {
  if (epoch===undefined) {
    const core=await Core.load(new Uint8Array(await (await fetch('/core.wasm')).arrayBuffer()));
    run=drive(core,delay,install,port);
    await run.init();
    publish();
    return;
  }
  // Independent wall clock. Publish each completed tick before spending
  // the slack on collision. Never skip a step to catch up after a build.
  const start=epoch-performance.timeOrigin;
  while (run.tick<lengthTicks) {
    const due=start+(run.tick+1)*1000/60;
    while (performance.now()<due)
      await new Promise(resolve=>setTimeout(resolve,Math.ceil(due-performance.now())));
    if (!run.advance()) {
      run.data.blocked++;
      await run.waiting;
      continue;
    }
    publish();
    run.prepareNext();
  }
  self.postMessage({result:run.finish()});
}
self.onmessage=({data})=>simulate(data).catch(error=>self.postMessage({error:String(error.stack??error)}));
