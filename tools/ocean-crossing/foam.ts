import * as T from 'three';
import { chart } from './beach';
import { fieldShader } from './patch';
import type { Shape } from './domain';

// Metres covered by the foam map and the still-water offset of its centre.
export const span=64, seaward=-18;
const size=512, tick=1/30;

function random(n:number) {
  const x=Math.sin(n*127.1+11.7)*43758.5453;
  return x-Math.floor(x);
}
/** Tileable foam. R is ranked: a threshold of 1 - amount covers that share of
 * the area, so holes open and leave threads. GB hold its slope, A broad patches. */
export function lace() {
  const n=512, field=new Float32Array(n*n), patches=new Float32Array(n*n);
  function noise(x:number,y:number,cells:number,seed:number) {
    const u=x*cells,v=y*cells,i=Math.floor(u),j=Math.floor(v);
    const s=(t:number)=>t*t*(3-2*t),a=s(u-i),b=s(v-j);
    const at=(p:number,q:number)=>random(((p%cells+cells)%cells)+((q%cells+cells)%cells)*cells+seed);
    return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
  }
  // Unequal bubbles: random weights grow some cells at their neighbours' cost.
  const layers=[7,17,43].map((cells,l)=>({cells,share:[.46,.33,.21][l],
    seeds:Float32Array.from({length:cells*cells*3},(_,i)=>random(i+l*9973))}));
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const p=j*n+i,x=i/n,y=j/n;
    const wx=x+.05*(noise(x,y,6,31)-.5)+.022*(noise(x,y,19,57)-.5);
    const wy=y+.05*(noise(x,y,6,83)-.5)+.022*(noise(x,y,19,97)-.5);
    for(const {cells,share,seeds} of layers) {
      const u=wx*cells,v=wy*cells;
      let nearest=9,second=9;
      for(let b=Math.floor(v)-1;b<=Math.floor(v)+1;b++) for(let a=Math.floor(u)-1;a<=Math.floor(u)+1;a++) {
        const id=3*(((b%cells+cells)%cells)*cells+(a%cells+cells)%cells);
        const d=Math.hypot(a+.08+.84*seeds[id]-u,b+.08+.84*seeds[id+1]-v)-.38*seeds[id+2];
        if(d<nearest){second=nearest;nearest=d;}
        else if(d<second) second=d;
      }
      field[p]+=share*Math.exp(-4.2*(second-nearest));
    }
    patches[p]=.55*noise(x,y,4,7)+.3*noise(x,y,9,13)+.15*noise(x,y,21,19);
    field[p]+=.16*patches[p];
  }
  const sorted=field.slice().sort();
  const lookup=Float32Array.from({length:1025},(_,i)=>sorted[Math.min(n*n-1,Math.floor(i/1024*n*n))]);
  const ranked=field.map(value=>{
    let lo=0,hi=1024;
    while(hi-lo>1) {
      const mid=(lo+hi)>>1;
      if(lookup[mid]<=value) lo=mid;
      else hi=mid;
    }
    return (lo+Math.min(1,(value-lookup[lo])/Math.max(1e-6,lookup[hi]-lookup[lo])))/1024;
  });
  const pixels=new Uint8Array(n*n*4), byte=(v:number)=>Math.max(0,Math.min(255,Math.round(v)));
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const p=j*n+i;
    pixels[4*p]=byte(255*ranked[p]);
    pixels[4*p+1]=byte(128+420*(field[j*n+(i+1)%n]-field[j*n+(i+n-1)%n]));
    pixels[4*p+2]=byte(128+420*(field[(j+1)%n*n+i]-field[(j+n-1)%n*n+i]));
    pixels[4*p+3]=byte(255*(1.9*patches[p]-.45));
  }
  const map=new T.DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.anisotropy=2;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

/** Foam remembered by the water, not the ground. The patch is drawn at the
 * resting place of each parcel, so carrying foam needs no resampling and never
 * blurs it. Two blended draws per tick: fade, then deposit. A second, smaller
 * map stays with the ground and remembers where the sand is wet. */
export function foamMap(shape:Shape,geometry:T.BufferGeometry,side:number,u:T.ShaderMaterial['uniforms']) {
  const map=(size:number,format:T.PixelFormat)=>new T.WebGLRenderTarget(size,size,{format,type:T.HalfFloatType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false});
  const target=map(size,T.RGFormat),damp=map(size/2,T.RedFormat);
  u.foamMap.value=target.texture;
  u.dampMap.value=damp.texture;
  u.foamCentre.value.set(...chart(shape,0,seaward));
  u.inland.value.set(...chart(shape,0,1));
  // Every second vertex is enough for the broad shape of a breaker.
  const index:number[]=[];
  for(let j=2;j<side;j+=2) for(let i=2;i<side;i+=2) {
    const p=j*side+i,row=2*side;
    index.push(p-row-2,p-2,p-row,p-row,p-2,p);
  }
  const coarse=new T.BufferGeometry();
  coarse.setAttribute('position',geometry.getAttribute('position'));
  coarse.setIndex(index);
  const blend={depthTest:false,depthWrite:false,side:T.DoubleSide,blending:T.CustomBlending};
  const brushes=[false,true].map(ground=>new T.ShaderMaterial({...blend,
    defines:ground?{SHORE:1,GROUND:1}:{SHORE:1},
    blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    uniforms:{phaseMap:u.phaseMap,cosTime:u.cosTime,sinTime:u.sinTime,swell:u.swell,amplitudes:u.amplitudes,
      inland:u.inland,foamCentre:u.foamCentre,lace:u.lace},
    vertexShader:fieldShader+`
      varying vec3 source;
      varying vec2 parcel;
      uniform vec2 foamCentre;
      void main(){
        ivec2 at=ivec2(gl_VertexID%${side},gl_VertexID/${side});
        vec3 data=surfSample(at);
        vec2 wash=swash(at,data);
        parcel=position.xz-inland*wash.x;
        source=vec3(data.y,wash.y,data.z);
        #ifdef GROUND
          parcel=position.xz;
        #endif
        gl_Position=vec4((parcel-foamCentre)/${span/2}.,0.,1.);
      }`,
    fragmentShader:`
      varying vec3 source;
      varying vec2 parcel;
      uniform sampler2D lace;
      uniform float swell;
      void main(){
        if(source.z<=0.) discard;
        #ifdef GROUND
          // Grade the edge by depth. A hard edge would show the map's texels.
          gl_FragColor=vec4(smoothstep(0.,.16,source.z));
          return;
        #endif
        float uneven=texture2D(lace,parcel*.037).a;
        // Breakers make foam. A rising front gathers it, the backwash does not.
        float front=clamp(1.-source.z/(.3*swell+.001),0.,1.)*source.y*min(1.,4.*swell);
        float made=max(smoothstep(.12,.85,source.x),.62*front)*(.28+.8*uneven);
        gl_FragColor=vec4(made,made,0.,1.);
      }`}));
  // Lingering lace, and a short-lived channel that marks fresh churn. Sand dries slowly.
  const fades=[[2.6,.55],[3.5,3.5]].map(([slow,fast])=>new T.ShaderMaterial({...blend,blendSrc:T.ZeroFactor,blendDst:T.SrcColorFactor,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`void main(){gl_FragColor=vec4(${Math.exp(-tick/slow)},${Math.exp(-tick/fast)},1.,1.);}`}));
  const full=new T.BufferGeometry();
  full.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const eraser=new T.Mesh(full,fades[0]), brush=new T.Mesh(coarse,brushes[0]), eye=new T.Camera();
  eraser.frustumCulled=brush.frustumCulled=false;
  let ticks=0;
  return {
    step(renderer:T.WebGLRenderer) {
      const auto=renderer.autoClear;
      renderer.autoClear=false;
      [target,damp].forEach((layer,i)=>{
        // Sand changes slowly. Every other tick is enough.
        if(i && ticks%2) return;
        renderer.setRenderTarget(layer);
        if(!ticks) {
          const colour=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
          renderer.setClearColor(0,0);
          renderer.clear(true,false,false);
          renderer.setClearColor(colour,alpha);
        }
        eraser.material=fades[i];
        brush.material=brushes[i];
        renderer.render(eraser,eye);
        renderer.render(brush,eye);
      });
      ticks++;
      renderer.setRenderTarget(null);
      renderer.autoClear=auto;
    },
    dispose(){
      for(const asset of [target,damp,coarse,full,...brushes,...fades]) asset.dispose();
    },
  };
}
