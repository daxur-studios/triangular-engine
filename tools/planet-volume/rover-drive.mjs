import { CommandBatch, World, compileRover, driveRover, rover } from 'rover-physics';
import { R, span } from './rover-field.mjs';

const mean=(p,k)=>(p[k]+p[k+3]+p[k+6]+p[k+9])/4;
export const lengthTicks=1200;
export function drive(core,delay,install,terrainPort) {
  const world=new World(core), setup=new CommandBatch();
  setup.setPlanet({centre:[0,-R,0],radius:R,g0:9.81});
  setup.setPlanetGround(0.8);
  const car=rover({length:2,width:1.2,height:0.5,x:-4*span,z:0,axleHeight:0.56,chassisMass:340,stub:0.3,
    wheel:{rimNodes:24,radius:0.4,material:'steel',memberArea:2e-4,mass:30,nodeRadius:0.05}});
  compileRover(setup,car);
  for (const {hinge} of car.wheels) setup.addWheel(hinge[3],hinge[4],0.45,0.12,0.012);
  const apply=batch=>{if (world.apply(batch).rejected) throw Error('Rejected rover command')};
  apply(setup);
  function motor(speed,cap) {
    const batch=new CommandBatch();
    driveRover(batch,car,speed/0.45,cap);
    apply(batch);
  }

  const worker=terrainPort??new Worker('/worker.js',{type:'module'});
  let active, pending, failure, tick=0, reversed=false, previous=world.positions(), pose=previous;
  let tile=-4;
  const data={events:[],path:[],physics:[],blocked:0,crossings:0,under:0,minMargin:Infinity,maxGap:0,maxDelta:0};
  const now=()=>performance.now();
  function request(index) {
    const start=now(), event={index,request:tick};
    data.events.push(event);
    const job={event};
    job.done=new Promise(resolve=>{
      worker.onerror=e=>{failure=Error(e.message);resolve()};
      worker.onmessage=({data:packet})=>{
        job.packet=packet;
        Object.assign(event,{arrival:now()-start,worker:packet.worker,faces:packet.mesh.indices.length/3,tiles:packet.batch.length});
        resolve();
      };
    });
    worker.postMessage({index,resident:active?.keys??[]});
    pending=job;
  }
  const sample=(x,y,z)=>core.groundSample(world.host,x,y,z).height;
  const feet=()=>car.wheels.map(({hinge})=>{
    const i=hinge[3]*3;
    return sample(pose[i],1.5,pose[i+2]);
  });
  function prepare() {
    const {packet,event}=pending;
    const start=now();
    pending.ticket=world.prepareTerrainMesh(packet.mesh);
    event.build=now()-start;
    event.buildEnd=performance.timeOrigin+now();
    event.prepared=tick;
  }
  function prepareNext() {
    if (pending && pending.ticket===undefined && pending.packet && tick-pending.event.request>=delay) prepare();
  }
  function activate() {
    const {packet,event,ticket}=pending;
    const old=active && feet();
    if (active && packet.pinned.filter(key=>active.pinned.includes(key)).length!==4)
      throw Error('Lost half-window overlap');
    const start=now();
    world.activateTerrainMesh(ticket);
    event.activate=now()-start;
    install(packet,!!active);
    event.replace=now()-start;
    event.swap=tick;
    if (old && !feet().every((h,i)=>Math.abs(h-old[i])<1e-6)) throw Error('Surface moved at swap');
    active=packet;
    pending=undefined;
  }
  async function init() {
    request(-2);
    await pending.done;
    if (failure) throw failure;
    prepare();
    activate();
  }
  // Preload four metres from centre. A late packet must never change
  // the simulation tick of the handoff. Yield that step if necessary.
  function advance() {
    if (failure) throw failure;
    const x=mean(pose,0), dx=x-active.index*2*span;
    const target=active.index+Math.sign(dx);
    if (pending && (pending.event.index!==target || Math.abs(dx)<3)) {
      if (!pending.packet) return false;
      pending.event.discard=tick;
      pending=undefined;
    }
    if (!pending && Math.abs(dx)>=4 && dx*(x-mean(previous,0))>0) request(target);
    if (!terrainPort || Math.abs(dx)>=11) prepareNext();
    if (Math.abs(dx)>=11) {
      if (pending?.ticket===undefined) return false;
      activate();
    }
    const start=now();
    if (tick===30) motor(8,180);
    if (!reversed && x>=2*span+4) {
      motor(-8,340);
      reversed=true;
    }
    world.step();
    previous=pose;
    pose=world.positions();
    data.physics.push(now()-start);
    tick++;
    const next=mean(pose,0), y=mean(pose,1), z=mean(pose,2);
    data.path.push([next,y,z]);
    // Spawn is on a seam. Require a centimetre of travel into the next tile.
    if (next<tile*span-0.01 || next>(tile+1)*span+0.01) {
      tile=Math.floor(next/span);
      data.crossings++;
    }
    const {minM,maxM}=active.mesh;
    const margin=Math.min(next-minM[0],maxM[0]-next,z-minM[2],maxM[2]-z);
    data.minMargin=Math.min(data.minMargin,margin);
    data.maxDelta=Math.max(data.maxDelta,Math.abs(mean(previous,1)-y));
    const heights=feet();
    for (let i=0;i<4;i++) {
      const gap=pose[car.wheels[i].hinge[3]*3+1]-heights[i];
      if (Math.abs(gap-0.45)>data.maxGap) data.gapTick=tick;
      data.maxGap=Math.max(data.maxGap,Math.abs(gap-0.45));
      if (!(gap>0.2 && gap<1 && margin>2)) throw Error('Lost floor '+JSON.stringify({tick,next,y,z,gap,margin}));
    }
    if (Math.abs(next-(2*Math.floor(next/(2*span))+1)*span)<2) {
      if (!(sample(next,11,z)>4.9 && heights.every(h=>h>0.24))) throw Error('Missing roof or raised road');
      data.under++;
    }
    return true;
  }
  function finish() {
    if (terrainPort) terrainPort.close();
    else worker.terminate();
    data.hash=String(world.stateHash);
    world.free();
    return data;
  }
  return {init,advance,prepareNext,finish,car,data,get tick(){return tick},get waiting(){return pending?.done},
    get state(){return {active:active.index,pending:pending?.event.index,ready:pending?.ticket!==undefined,previous,pose,reversed}}};
}
