import * as T from 'three';

/** A fixed navigation marker and its submerged anchor give the waterline a scale. */
export function markers() {
  const group = new T.Group();
  const orange = new T.MeshStandardMaterial({color:0xff4808});
  const ivory = new T.MeshStandardMaterial({color:0xfffadb});
  const navy = new T.MeshStandardMaterial({color:0x17324a});
  const glass = new T.MeshBasicMaterial({color:0xffee82});
  function part(y: number, top: number, bottom: number, height: number, material: T.Material) {
    const mesh = new T.Mesh(new T.CylinderGeometry(top,bottom,height,40),material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  }
  part(-4.65,.52,.8,.5,navy);
  part(-2.3,.028,.028,4.2,ivory);
  part(-.58,.27,.12,.54,navy);
  part(-.18,.83,.51,.34,orange);
  part(.06,.86,.86,.2,navy);
  part(.22,.78,.83,.18,orange);
  part(.43,.35,.76,.25,ivory);
  part(.8,.23,.35,.5,orange);
  part(1.14,.18,.23,.2,ivory);
  part(1.34,.14,.18,.2,orange);
  part(1.48,.24,.24,.08,navy);
  part(1.66,.11,.13,.3,glass);
  part(1.84,.07,.17,.09,navy);
  for (let i=0; i<6; i++) {
    const ring = new T.Mesh(new T.TorusGeometry(.23,.036,10,36), i%2 ? orange : ivory);
    ring.position.y = -1.2-i*.55;
    ring.rotation.x = Math.PI/2;
    group.add(ring);
  }
  const line = new T.Group();
  for (const [x,z] of [[-1.6,-7],[3.4,-12],[10,-24],[17,-36],[24,-48]]) {
    const marker = group.clone();
    marker.position.set(x,0,z);
    line.add(marker);
  }
  return line;
}

export function sky() {
  return new T.ShaderMaterial({
    depthWrite:false, depthTest:false,
    uniforms: {
      basis:{value:new T.Matrix3()}, extent:{value:new T.Vector2()},
      sun:{value:new T.Vector3()}, altitude:{value:0}, planet:{value:0},
    },
    vertexShader:`
      varying vec2 positionXY;
      void main(){positionXY=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      varying vec2 positionXY;
      uniform mat3 basis;
      uniform vec2 extent;
      uniform vec3 sun;
      uniform float altitude, planet;
      float hash(vec2 p) {
        vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      void main() {
        vec3 v=basis*normalize(vec3(positionXY*extent,-1.));
        float day=exp(-max(altitude,0.)*.000027);
        float facing=max(0.,dot(sun,v));
        vec3 col=mix(vec3(.84,.91,.97),vec3(.08,.35,.73),sqrt(max(0.,v.y)));
        col+=vec3(1.,.77,.41)*(.46*pow(facing,18.)+pow(facing,900.));
        vec2 starUV = v.xz/(1.+abs(v.y));
        float star=smoothstep(.9988,1.,hash(floor(starUV*960.)));
        vec3 space=vec3(.018,.036,.084)+star*.72;
        if(planet>0.) {
          float tangent=(1.+planet*altitude)*length(v.xz)-1.;
          float glow=exp(-max(0.,tangent)*65.)*(1.-smoothstep(0.,.12,v.y));
          space+=vec3(.38,.75,1.)*glow;
        }
        col=mix(space,col,day);
        col+=smoothstep(.9999,.99997,facing)*vec3(1.,.92,.84);
        gl_FragColor=vec4(col*col,1.);
      }`,
  });
}
