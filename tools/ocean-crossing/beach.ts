import * as T from 'three';
import { domain, type Shape } from './domain.ts';
import { grid } from './patch.ts';

// Alongshore, landward. The habitat's coast wraps around the inside wall.
export function chart(shape:Shape,along:number,land:number):[number,number] {
  return shape==='cylinder'?[land,-along]:[along,land];
}
function contour(a:number) {
  return -8-1.1*Math.sin(.39*a)-.38*Math.sin(.97*a)-.14*Math.sin(1.73*a);
}
// Continue the last in-water phase across exposed sand. Evaluating an
// independent deep-water phase inland could spawn a crest on dry land.
export function waveSite(shape:Shape,x:number,z:number):[number,number] {
  return shape==='cylinder'?[Math.min(x,contour(-z)),z]:[x,Math.min(z,contour(x))];
}
export function bed(shape:Shape,x:number,z:number) {
  const [a,b]=shape==='cylinder'?[-z,x]:[x,z];
  const edge=b-contour(a);
  return .205*edge + .055*Math.sin(.74*edge)*Math.cos(.62*a);
}

/** Local test fixture only. Triangle edges exactly match the displaced grid. */
export function beach(shape:Shape,radius:number,swell:number,noise:T.Texture,u:T.ShaderMaterial['uniforms']) {
  const {vertices,index}=grid(shape,radius);
  const height=new Float32Array(vertices.length/3);
  for(let i=0;i<height.length;i++){
    height[i]=bed(shape,vertices[3*i],vertices[3*i+2]);
    vertices[3*i+1]+=height[i];
  }
  const geometry=new T.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new T.BufferAttribute(vertices,3));
  geometry.setAttribute('elevation',new T.BufferAttribute(height,1));
  geometry.computeVertexNormals();
  const sand=new T.ShaderMaterial({
    uniforms:{noiseMap:{value:noise},swell:{value:swell},
      dampMap:u.dampMap,foamCentre:u.foamCentre,sun:u.sun},
    vertexShader:`
      attribute float elevation;
      varying vec3 site,up,away;
      void main(){
        site=vec3(position.x,elevation,position.z);
        up=normal;
        away=position-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 site,up,away;
      uniform sampler2D dampMap;
      uniform vec2 foamCentre;
      uniform vec3 sun;
      uniform sampler2D noiseMap;
      uniform float swell;
      void main(){
        float grain=texture2D(noiseMap,site.xz*.41).b-.5;
        float dune=texture2D(noiseMap,site.xz*.039).g-.5;
        vec2 place=(site.xz-foamCentre)/64.+.5;
        // Water drains out of the surface sheen first. The dark stain stays longer.
        float damp=max(texture2D(dampMap,place).r,1.-smoothstep(.0,.05,site.y));
        float wet=max(.55*(1.-smoothstep(.04,.14+swell*.62,site.y+.07*dune)),smoothstep(.12,.62,damp+.45*dune+.12*grain));
        float sheen=smoothstep(.45,.95,damp+.15*dune);
        vec3 col=mix(vec3(1.,.84,.61),vec3(.67,.48,.32),wet);
        col+=.13*grain+.17*dune+.013*sin(41.*site.y+5.*dune);
        col*=.92+.28*dot(up,normalize(vec3(.5,.2,-.8)));
        vec3 v=normalize(away),n=normalize(up+vec3(grain,0.,dune)*.05);
        float mirror=sheen*(.04+.75*pow(1.-max(0.,-dot(v,n)),4.));
        vec3 r=reflect(v,n);
        col=mix(col,mix(vec3(.84,.91,.97),vec3(.3,.56,.84),max(0.,r.y)),mirror);
        col+=sheen*vec3(1.,.9,.7)*.5*pow(max(0.,dot(r,sun)),90.);
        gl_FragColor=vec4(col*col,1.);
      }`,
  });
  const group=new T.Group();
  group.add(new T.Mesh(geometry,sand));
  const {curvature:k,axial}=domain(shape,radius);
  function position(a:number,b:number):[number,number,number] {
    const [x,z]=chart(shape,a,b);
    const q=x*x+axial*z*z;
    return [x,bed(shape,x,z)-k*q/(1+Math.sqrt(1-k*k*q)),z];
  }
  // A fixed row of alternating metre stakes and two rocky outcrops for scale.
  const stake=new T.CylinderGeometry(.055,.071,1.45,8);
  const cap=new T.CylinderGeometry(.073,.073,.21,8);
  const dark=new T.MeshStandardMaterial({color:0x42332e});
  const paint=[0xff7028,0xfffae9].map(color=>new T.MeshStandardMaterial({color}));
  for(let i=-9;i<=9;i++) {
    const p=position(0,i-8);
    const post=new T.Mesh(stake,dark),tip=new T.Mesh(cap,paint[i&1]);
    post.position.set(...p);
    tip.position.set(...p);
    post.position.y+=.61;
    tip.position.y+=1.32;
    group.add(post,tip);
  }
  const rock=new T.DodecahedronGeometry(1);
  const stone=[0x73675e,0x554c49,0x8b8278].map(color=>new T.MeshStandardMaterial({color,flatShading:true}));
  for(let i=0;i<42;i++) {
    const size=.22+1.5*(.5+.5*Math.cos(i*21.7))**3;
    const mesh=new T.Mesh(rock,stone[i%3]);
    mesh.position.set(...position((i%2?14:-17)+5*Math.sin(i*11),-10+4*Math.cos(i*25.8)));
    mesh.scale.set(size*1.24,size*.84,size);
    mesh.rotation.set(i*2.3,i*.6,i*.07);
    group.add(mesh);
  }
  return {group,dispose(){
    for(const asset of [geometry,sand,stake,cap,dark,...paint,rock,...stone]) asset.dispose();
  }};
}
