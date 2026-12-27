import { lengthTicks } from './rover-drive.mjs';

const now=()=>performance.now();
const next=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(now())));

// Compare the displayed chassis and wheel centres with what we would
// have drawn at this exact time with every true physics pose available.
function checkMotion(poses,wheels,frames) {
  const pairs=[[1,3],...wheels.map(({hinge})=>[hinge[3],hinge[4]])];
  function at(t,a,b,k) {
    const hi=Math.ceil(t), lo=Math.floor(t), i=a*3+k, j=b*3+k;
    const start=poses[lo][i]+poses[lo][j];
    return (start+(poses[hi][i]+poses[hi][j]-start)*(t-lo))/2;
  }
  for (const f of frames) {
    const {tick,alpha,target}=f;
    const prev=poses[Math.max(0,tick-1)], pose=poses[tick];
    const value=i=>prev[i]+(pose[i]-prev[i])*alpha;
    const errors=pairs.map(([a,b])=>Math.hypot(...[0,1,2].map(k=>
      (value(a*3+k)+value(b*3+k))/2-at(target,a,b,k))));
    f.bodyError=errors[0];
    f.wheelError=Math.max(...errors.slice(1));
  }
}

export async function threaded(scene,delay) {
  const solver=new Worker('/solver.js',{type:'module'});
  const terrain=new Worker('/worker.js',{type:'module'});
  const run={tick:-1,data:{events:[]}}, frames=[], poses=[], arrivals=[];
  const packets=[];
  const ready=Promise.withResolvers(), done=Promise.withResolvers();
  let failure;
  function fail(error) {
    failure=error;
    if (run.tick<0) ready.reject(error);
    else done.resolve();
  }
  solver.onerror=terrain.onerror=e=>fail(Error(e.message||'Worker failed to load'));
  solver.onmessage=({data})=>{
    if (data.error) return fail(Error(data.error));
    if (data.result) return done.resolve(data.result);
    if (data.tick!==poses.length) return fail(Error('Missing solver pose'));
    poses.push(data.state.pose);
    arrivals.push(now());
    packets.push(data);
    if (!data.tick) ready.resolve();
  };
  function consume() {
    if (failure) throw failure;
    for (const {tick,state,wheels,crossings,visual} of packets) {
      if (visual) {
        scene.install(visual,tick>0);
        run.data.events.push({swap:tick?tick-1:0});
      }
      if (wheels) run.car={wheels};
      run.data.crossings=crossings;
      run.tick=tick;
      run.state={...state,previous:poses[Math.max(0,tick-1)]};
    }
    packets.length=0;
  }
  try {
    const init=now();
    const {port1,port2}=new MessageChannel();
    terrain.postMessage({port:port1},[port1]);
    solver.postMessage({delay,port:port2},[port2]);
    await ready.promise;
    consume();
    scene.draw(run,0);
    await scene.done();
    const startup=now()-init;
    const startTime=await next();
    const epoch=performance.timeOrigin+startTime;
    arrivals[0]=startTime;
    solver.postMessage({epoch});
    let endTime=startTime;
    while (run.tick<lengthTicks) {
      const start=now(), before=run.tick;
      consume();
      // Same one-tick interpolation lag as the original drive. For a late
      // pose allow at most one tick of visual prediction, never feed it back.
      const target=Math.max(0,Math.min(lengthTicks-1,(start-startTime)*0.06-1));
      const alpha=run.tick?Math.min(2,Math.max(0,target-run.tick+1)):0;
      const draw=now();
      scene.draw(run,alpha);
      const end=now();
      endTime=await next();
      frames.push({tick:run.tick,steps:run.tick-before,alpha,target,start:start-startTime,
        sim:draw-start,render:end-draw,cpu:end-start,interval:endTime-start});
      if (endTime-startTime>120000) throw Error('Solver failed to complete');
    }
    await scene.done();
    const result=await done.promise;
    if (failure) throw failure;
    checkMotion(poses,run.car.wheels,frames);
    return {...result,frames,epoch,startup,stats:scene.stats,duration:endTime-startTime,
      arrivals:arrivals.map(t=>t-startTime)};
  } finally {
    solver.terminate();
    terrain.terminate();
  }
}
