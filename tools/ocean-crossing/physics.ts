// Optional experiment adapter, resolved against a local engine checkout at build time.
import { Core } from '@sim/core.ts';
import { World } from '@sim/world.ts';
import { CommandBatch, NO_SEGMENT, SEG_NEVER_LIVE } from '@sim/commands.ts';
import { Ocean, seaAt } from '@sim/ocean.ts';
import type { Factory } from './patch';

const stations=[[-3,-1],[-3,1],[-1,-1],[-1,1],[1,-1],[1,1],[3,-1],[3,1]];
const perNode=520, hz=60, berth=-12;

export async function connect(bytes:Uint8Array<ArrayBuffer>):Promise<Factory> {
  const core=await Core.load(bytes);
  return (shape,r,swell)=>{
    const ring=shape==='cylinder';
    const ocean=new Ocean(ring?'cylinder':'planet',r);
    const world=new World(core), batch=new CommandBatch();
    const apply=()=>{
      if(world.apply(batch).rejected) throw Error('Rejected hull commands');
      batch.clear();
    };
    const gravity={pivot:[0,r,0],residual:[0,0,0],omega:[0,0,Math.sqrt(9.81/r)],alpha:[0,0,0]} as const;
    if(shape==='planet') batch.setPlanet({centre:[0,-r,0],radius:r,g0:9.81});
    // Intersect the local vertical with the reference shape. The habitat's
    // longitudinal axis in the sampler is X. Our view looks down local -Z.
    function site(x:number,z:number) {
      const y=Math.sqrt(r*r-x*x-(ring?0:z*z));
      return ocean.site(ring?[-z,-y,x]:[x,shape==='plane'?0:y,z],-100);
    }
    let frame=0;
    const at=(i:number)=>seaAt(Math.floor(i/2),swell,!!(i%2));
    let read=at(0);
    function level(x:number,z:number) {
      const q=x*x+(ring?0:z*z);
      const base=shape==='plane'?0:(ring?1:-1)*q/(r+Math.sqrt(r*r-q));
      return base+read(site(x,z)).height;
    }
    // Probe the linear deep-water basis through the actual sampler. Breaking
    // shallows are nonlinear and must not use this adapter.
    const basis=Array.from({length:6},(_,i)=>({
      bed:-100,cos:[0,1,2].map(j=>Number(j===i)),sin:[3,4,5].map(j=>Number(j===i)),
    }));
    batch.addSegment(NO_SEGMENT,SEG_NEVER_LIVE,0,0);
    const initial=stations.reduce((s,[x,z])=>s+level(x,z+berth),0)/stations.length;
    stations.forEach(([x,z],i)=>{
      batch.addNode(x,initial-.45,z+berth,1/perNode,.08);
      batch.setNodeSegment(i,0);
    });
    batch.makeRigid(0);
    apply();
    let p=world.positions(),last=p;
    return {
      level,
      weights:()=>basis.map(s=>read(s).height),
      phase(x,z) {
        const s=site(x,z);
        if(s.cos.length!==3) throw Error('Expected three deep-water components');
        return [...s.cos,...s.sin];
      },
      step(){
        const next=at(frame+1);
        for(let i=0;i<stations.length;i++) {
          const k=3*i,x=p[k],y=p[k+1],z=p[k+2];
          const immersion=Math.min(1.45,Math.max(0,level(x,z)-y));
          const s=site(x,z);
          const rise=(next(s).height-read(s).height)*hz;
          const relative=(y-last[k+1])*hz-rise;
          const lift=immersion/.45*9.81-Math.min(1,immersion/.32)*relative*4.1;
          // Soft horizontal moorings keep the vessel at the test berth.
          const tie=(j:number,d:number)=>-perNode*(.85*d+1.9*(p[j]-last[j])*hz);
          batch.addForce(i,tie(k,x-stations[i][0]),perNode*lift,tie(k+2,z-berth-stations[i][1]));
        }
        apply();
        if(ring) world.stepInFrame(gravity);
        else world.step();
        last=p;
        p=world.positions();
        frame++;
        read=next;
      },
      points:()=>p,
      dispose:()=>world.free(),
    };
  };
}
