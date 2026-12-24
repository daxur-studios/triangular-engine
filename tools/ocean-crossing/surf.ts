import { Ocean, seaAt } from '@sim/ocean.ts';
import { bed, chart, waveSite } from './beach';
import type { Shape } from './domain';
import type { Surface } from './patch';

export interface Surf extends Surface {
  read(x:number,z:number):{height:number,foam:number,depth:number};
  edge():number;
}

/** Orient the dominant component towards land. Bed and wave heights are
 * relative to the same curved zero. No solver or per-frame grid uploads. */
export function surf(shape:Shape,r:number,swell:number):Surf {
  const ring=shape==='cylinder';
  const ocean=new Ocean(ring?'cylinder':'planet',r);
  function site(u:number,v:number) {
    const [x,z]=waveSite(shape,u,v);
    const y=Math.sqrt(r*r-x*x-(ring?0:z*z));
    return ocean.site(ring?[-z,-y,-x]:[x,shape==='plane'?0:y,-z],bed(shape,u,v));
  }
  let frame=0,read=seaAt(0,swell);
  const basis=Array.from({length:6},(_,i)=>({
    bed:-100,cos:[0,1,2].map(j=>Number(j===i)),sin:[3,4,5].map(j=>Number(j===i)),
  }));
  const amplitudes=basis.slice(0,3).map(s=>read(s).height);
  // Follow the outermost wet point along the stakes at 10 cm intervals.
  const line=Array.from({length:321},(_,i)=>site(...chart(shape,0,8-i*.1)));
  return {
    swell,amplitudes,
    weights:()=>basis.map(s=>read(s).height),
    phase(x,z) {
      const s=site(x,z);
      if(s.cos.length!==3) throw Error('Expected three components');
      return [...s.cos,...s.sin,s.bed];
    },
    read:(x,z)=>read(site(x,z)),
    step(){frame++;read=seaAt(Math.floor(frame/2),swell,!!(frame%2));},
    edge(){return 16-.1*line.findIndex(s=>read(s).depth>0);},
  };
}
