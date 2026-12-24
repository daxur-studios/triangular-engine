import * as T from 'three';
import { domain, type Shape } from './domain.ts';
import type { foamMap } from './foam';

// The host supplies spatial phase once per patch, then six time weights per tick.
// These are the three deep-water harmonics in this experiment.
export interface Surface {
  phase(x:number,z:number):number[];
  weights():number[];
  step():void;
  swell?:number;
  amplitudes?:number[];
}
export interface Sea extends Surface {
  level(x:number,z:number):number;
  points():Float64Array;
  dispose():void;
}
export type Factory = (shape:Shape,radius:number,swell:number)=>Sea;

const half=102, n=half*2+1, step=.2, inner=70;
export function coordinate(i:number) {
  const d=Math.abs(i-half);
  return Math.sign(i-half)*(d*step + .052*Math.max(0,d-inner)**2);
}

export function grid(shape:Shape,radius:number,phase?:Surface['phase']) {
  const {curvature:k,axial}=domain(shape,radius);
  const vertices=new Float32Array(n*n*3), index:number[]=[];
  const field=new Float32Array(n*n*8);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const x=coordinate(i), z=coordinate(j), p=j*n+i;
    const q=x*x+axial*z*z;
    const base=-k*q/(1+Math.sqrt(1-k*k*q));
    vertices.set([x,base,z],p*3);
    if(phase) {
      const s=phase(x,z);
      const fade=1-T.MathUtils.smoothstep(Math.hypot(x,z),34,66);
      for(let l=0;l<6;l++) field[8*p+l+(l>=3?1:0)]=s[l]*fade;
      field[p*8+3]=base;
      field[p*8+7]=s[6]??-100;
    }
    if(i && j) index.push(p-n-1,p-1,p-n,p-n,p-1,p);
  }
  return {vertices,index,field};
}

// CPU probe on the same triangle diagonal as the GPU. Used only in checks.
export function sample(field:Float32Array,weights:number[],x:number,z:number) {
  function cell(v:number) {
    let i=0;
    while(i<n-2 && coordinate(i+1)<v) i++;
    const a=coordinate(i);
    if(v<a || v>coordinate(i+1)) throw RangeError('Outside wave patch');
    return [i,(v-a)/(coordinate(i+1)-a)];
  }
  const [i,u]=cell(x), [j,v]=cell(z);
  function height(p:number) {
    const b=8*p;
    return field[b+3]+weights.reduce((sum,w,l)=>sum+w*field[b+l+(l>=3?1:0)],0);
  }
  const p=j*n+i;
  return u+v<=1 ? height(p)*(1-u-v)+height(p+1)*u+height(p+n)*v :
    height(p+n+1)*(u+v-1)+height(p+1)*(1-v)+height(p+n)*(1-u);
}

export const fieldShader=`
  uniform sampler2D phaseMap;
  uniform vec3 cosTime, sinTime;
  #ifdef SHORE
    uniform float swell;
    uniform vec3 amplitudes;
    uniform vec2 inland;
    // Height, breaking intensity, signed water column. Match the host's
    // angle addition and depth response, verified against its sample sites.
    vec3 surfSample(ivec2 at) {
      ivec2 uv=ivec2(at.x*2,at.y);
      vec4 a=texelFetch(phaseMap,uv,0),b=texelFetch(phaseMap,uv+ivec2(1,0),0);
      vec3 c=(a.xyz*cosTime+b.xyz*sinTime)/amplitudes;
      vec3 s=(b.xyz*cosTime-a.xyz*sinTime)/amplitudes;
      float shallow=clamp(1.+b.w/(5.*swell+.01),0.,1.);
      float surf=clamp(2.+b.w/(1.6*swell+.01),0.,1.);
      vec3 crest=(c*c-s*s)*cos(.9)-2.*s*c*sin(.9);
      float wave=dot(amplitudes,c+.23*shallow*crest);
      float y=wave*(1.+.35*shallow)*(1.-.56*surf);
      return vec3(a.w+y,surf*clamp((wave/swell-.05)*2.2,0.,1.),y-b.w);
    }
    // Metres this parcel has been carried inland, and how fast the wash climbs.
    // Only the long swell carries foam. Following every ripple's height would
    // stretch the pattern into streaks. Travel lags the crest offshore, as in
    // water, joins it at the shore and grows up the beach where phase is shared.
    vec2 swash(ivec2 at) {
      ivec2 uv=ivec2(at.x*2,at.y);
      vec4 a=texelFetch(phaseMap,uv,0),b=texelFetch(phaseMap,uv+ivec2(1,0),0);
      float surf=clamp(2.+b.w/(1.6*swell+.01),0.,1.);
      float lag=1.2*(1.-surf);
      float c=a.x*cosTime.x+b.x*sinTime.x,s=b.x*cosTime.x-a.x*sinTime.x;
      float reach=1.2*tanh(1.75*swell)+clamp(b.w,0.,1.6);
      float rise=-dot(b.xyz*cosTime-a.xyz*sinTime,vec3(1.))/dot(amplitudes,vec3(1.));
      return vec2(reach*(c*cos(lag)+s*sin(lag))/amplitudes.x,smoothstep(-.1,.45,rise));
    }
    float foamAt(vec2 sampleData) {
      return sampleData.y<=0.?0.:min(1.,4.*swell)*max(sampleData.x,1.-sampleData.y/(.35*swell+.001));
    }
    float level(ivec2 at){return surfSample(at).x;}
  #else
  float level(ivec2 at) {
    ivec2 uv=ivec2(at.x*2,at.y);
    vec4 c=texelFetch(phaseMap,uv,0);
    return c.w+dot(c.xyz,cosTime)+dot(texelFetch(phaseMap,uv+ivec2(1,0),0).xyz,sinTime);
  }
  #endif
  float lensHeight(vec2 xz) {
    vec2 cell=xz*${1/step}.+${half}.;
    ivec2 at=ivec2(cell);
    vec2 f=fract(cell);
    if(f.x+f.y>1.) { at+=ivec2(1); f-=1.; }
    int d=f.x<0.||f.y<0.?-1:1;
    f=abs(f);
    return level(at)*(1.-f.x-f.y)+level(at+ivec2(d,0))*f.x+level(at+ivec2(0,d))*f.y;
  }
`;

/** Nearest displaced surface beyond the dry lens, including waves above the horizon. */
export function wavePatch(shape:Shape,radius:number,sea:Surface,pass:T.ShaderMaterial,shore=false,
                          memory?:typeof foamMap) {
  const {vertices,index,field}=grid(shape,radius,sea.phase);
  const map=new T.DataTexture(field,n*2,n,T.RGBAFormat,T.FloatType);
  map.needsUpdate=true;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(vertices,3));
  geo.setIndex(index);
  const depthTexture=new T.DepthTexture(1,1);
  const target=new T.WebGLRenderTarget(1,1,{depthTexture,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const u=pass.uniforms;
  u.phaseMap.value=map;
  u.surfaceDepth.value=depthTexture;
  u.surfaceNormal.value=target.texture;
  if(shore) {
    if(!sea.swell || !sea.amplitudes?.every(a=>a>0)) throw Error('Expected positive swell and amplitudes');
    u.swell.value=sea.swell;
    u.amplitudes.value.fromArray(sea.amplitudes);
  }
  const mat=new T.ShaderMaterial({
    defines:shore?{SHORE:1}:{},
    uniforms:{phaseMap:u.phaseMap,cosTime:u.cosTime,sinTime:u.sinTime,lens:u.lens,
      swell:u.swell,amplitudes:u.amplitudes,
      ...(shore?{inland:u.inland,foamMap:u.foamMap,foamCentre:u.foamCentre,lace:u.lace,
        time:u.time,foamLook:u.foamLook,stylized:u.stylized,foamEnabled:u.foamEnabled}:{})},
    side:T.DoubleSide,
    vertexShader:fieldShader+`
      varying vec2 slope;
      varying vec2 breakers;
      varying vec2 parcel;
      varying vec3 offset;
      float axis(int i) {
        float d=float(i-${half});
        float e=max(abs(d)-${inner}.,0.);
        return d*${step}+.052*sign(d)*e*e;
      }
      void main(){
        ivec2 at=ivec2(gl_VertexID%${n},gl_VertexID/${n});
        #ifdef SHORE
          vec3 data=surfSample(at);
          breakers=data.yz;
          parcel=position.xz-inland*swash(at).x;
          float y=data.x;
        #else
          float y=level(at);
        #endif
        ivec2 lo=max(at-ivec2(1),ivec2(0)),hi=min(at+ivec2(1),ivec2(${n-1}));
        slope=vec2(level(ivec2(lo.x,at.y))-level(ivec2(hi.x,at.y)),
                   level(ivec2(at.x,lo.y))-level(ivec2(at.x,hi.y))) /
              vec2(axis(hi.x)-axis(lo.x),axis(hi.y)-axis(lo.y));
        vec3 point=vec3(position.x,y,position.z);
        offset=point-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:(shore?fieldShader:'')+`
      varying vec2 slope;
      varying vec2 breakers;
      varying vec2 parcel;
      varying vec3 offset;
      uniform float lens;
      #ifdef SHORE
        uniform sampler2D foamMap,lace;
        uniform vec2 foamCentre;
        uniform vec4 foamLook; // Pattern scale, edge softness, relief, fine detail.
        uniform float time,stylized;
        uniform bool foamEnabled;
      #endif
      void main(){
        if(dot(offset,offset)<lens*lens) discard;
        #ifdef SHORE
          if(breakers.y<=0.) discard;
          vec2 tilt=slope;
          float cover=0.,air=0.;
          if(foamEnabled) {
            vec2 place=(parcel-foamCentre)/64.;
            vec2 rim=smoothstep(.5,.44,abs(place));
            vec2 kept=texture2D(foamMap,place+.5).rg;
            float now=foamAt(breakers);
            kept=mix(vec2(.8*now,.6*now),kept,rim.x*rim.y);
            // Explicit derivatives let open water skip the pattern altogether.
            vec2 q=parcel*foamLook.x,qx=dFdx(q),qy=dFdy(q);
            if(kept.r>.015) {
              // The pattern rides with the water. Slow opposed drift renews it.
              const mat2 turn=mat2(.8,.6,-.6,.8);
              vec4 broad=textureGrad(lace,q*.13+time*vec2(.0041,.0023),qx*.13,qy*.13);
              vec4 fine=textureGrad(lace,turn*q*.41-time*vec2(.0052,-.0037),turn*qx*.41,turn*qy*.41);
              float web=mix(broad.r,fine.r,foamLook.w);
              float amount=clamp(kept.r*(.3+.75*broad.a)+.5*kept.g*kept.g,0.,mix(.97,.84,stylized));
              float soft=foamLook.y+min(.35,1.6*max(length(qx),length(qy)));
              cover=smoothstep(1.-amount-soft,1.-amount+soft,web+.02)*smoothstep(.015,.12,kept.r);
              vec2 bump=broad.gb-.5+foamLook.w*mat2(.8,-.6,.6,.8)*(fine.gb-.5);
              tilt-=bump*foamLook.z*cover;
              // Bubbles below the surface need water to hang in.
              air=clamp(.5*kept.r+.6*kept.g,0.,1.)*smoothstep(.02,.5,breakers.y);
            }
          }
          gl_FragColor=vec4(.5+.42*tilt,cover,air);
        #else
          gl_FragColor=vec4(.5+.42*slope,0.,1.);
        #endif
      }`,
  });
  const foam=shore?memory?.(shape,geo,n,u):undefined;
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;
  // Top-down diagnostic. Sample eight mooring stations or eleven by
  // thirteen beach sites. Match the 20 cm grid before reading every metre.
  const probe=new T.ShaderMaterial({
    uniforms:mat.uniforms,defines:mat.defines,vertexShader:mat.vertexShader,side:T.DoubleSide,
    fragmentShader:(shore?fieldShader:'')+`varying vec2 breakers;
    void main(){
      float d=floor(gl_FragCoord.z*65535.+.5);
      vec2 info=vec2(0.,1.);
      #ifdef SHORE
        info=vec2(foamAt(breakers),step(0.,breakers.y));
      #endif
      gl_FragColor=vec4(floor(d/256.)/255.,mod(d,256.)/255.,info);
    }`,
  });
  const width=shore?11:4,height=shore?13:2;
  const spacing=shore?1:2; // Metres between diagnostic sites on both axes.
  const dx=width*spacing/2,dy=height*spacing/2;
  const view=new T.OrthographicCamera(-dx,dx,dy,-dy,0,20);
  view.position.set(0,10,shore?-8:-12);
  view.rotation.x=-Math.PI/2;
  if(shore && shape==='cylinder') {
    view.position.set(-8,10,0);
    view.rotateZ(Math.PI/2);
  }
  const stride=shore?5:1;
  const tiny=new T.WebGLRenderTarget(width*stride,height*stride);
  const pixels=new Uint8Array(tiny.width*tiny.height*4);
  return {
    field,
    /** One 30 Hz foam tick at the current wave phase. */
    churn(renderer:T.WebGLRenderer) {
      const w=sea.weights();
      u.cosTime.value.fromArray(w);
      u.sinTime.value.fromArray(w,3);
      foam?.step(renderer);
    },
    probe(renderer:T.WebGLRenderer) {
      mesh.material=probe;
      renderer.setRenderTarget(tiny);
      renderer.render(mesh,view);
      renderer.readRenderTargetPixels(tiny,0,0,tiny.width,tiny.height,pixels);
      renderer.setRenderTarget(null);
      mesh.material=mat;
      return Array.from({length:width*height},(_,i)=>{
        const x=Math.floor((i%width+.5)*stride),row=Math.floor((Math.floor(i/width)+.5)*stride);
        const offset=4*(x+tiny.width*row);
        const y=10-20*(pixels[offset]*256+pixels[offset+1])/65535;
        return {y,foam:pixels[offset+2]/255,wet:pixels[offset+3]>0};
      });
    },
    draw(renderer:T.WebGLRenderer,camera:T.Camera,width:number,height:number) {
      const w=sea.weights();
      const fade=1-T.MathUtils.smoothstep(camera.position.y,80,150);
      u.cosTime.value.fromArray(w).multiplyScalar(fade);
      u.sinTime.value.fromArray(w,3).multiplyScalar(fade);
      target.setSize(width,height);
      renderer.setRenderTarget(target);
      renderer.render(mesh,camera);
      renderer.setRenderTarget(null);
    },
    dispose(){foam?.dispose();map.dispose();mat.dispose();geo.dispose();target.dispose();tiny.dispose();probe.dispose();}
  };
}
