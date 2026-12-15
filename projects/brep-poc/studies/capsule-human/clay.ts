import {
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';

export function eyelid(centre: Vector3, skin: string) {
  return {
    blink: { value: 0 },
    delighted: { value: false },
    upper: { value: 31 },
    lower: { value: -31 },
    slope: { value: 0 },
    skin: { value: new Color(skin) },
    centre: { value: centre },
    toHead: { value: new Matrix4() },
  };
}

export function clay(
  hex: string,
  gloss = 0.025,
  smoothShadow = false,
  lid?: ReturnType<typeof eyelid>,
  pupil = false,
) {
  return new ShaderMaterial({
    defines: {
      ...(smoothShadow && { SMOOTH_SHADOW: 1 }),
      ...(lid && { EYE: 1 }),
      ...(pupil && { PUPIL: 1 }),
    },
    uniforms: {
      base: { value: new Color(hex) },
      gloss: { value: gloss },
      ...lid,
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 n, v, p;
      #ifdef SMOOTH_SHADOW
        attribute vec3 shadowNormal;
        varying vec3 broadNormal;
      #endif
      void main() {
        p = (modelMatrix * vec4(position,1.)).xyz;
        v = cameraPosition - p;
        n = (vec4(normalMatrix * normal,0.) * viewMatrix).xyz;
        #ifdef SMOOTH_SHADOW
          broadNormal = (vec4(normalMatrix * shadowNormal,0.) * viewMatrix).xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform vec2 floorScale;
      uniform vec3 base;
      uniform float gloss;
      uniform vec4 shade[112];
      #ifdef EYE
        uniform mat4 toHead;
        uniform vec3 centre, skin;
        uniform float blink, upper, lower, slope;
        uniform bool delighted;
      #endif
      varying vec3 n, v, p;
      #ifdef SMOOTH_SHADOW
        varying vec3 broadNormal;
      #endif
      void main(){
        #include <logdepthbuf_fragment>
        vec3 pigment=base;
        float sheen=gloss;
        #ifdef EYE
          // One curved opening cuts the pupil and highlight together, even
          // when the eyes look up or the entire head is tilted.
          vec3 eye=(toHead*vec4(p,1.)).xyz-centre;
          float seam=blink*(.009*eye.x*eye.x-5.);
          float top=seam+(upper+slope*eye.x)*(1.-blink);
          float bottom=seam+lower*(1.-blink);
          float edge=max(eye.y-top,bottom-eye.y);
          #ifdef PUPIL
            if(edge>=-1.) discard;
          #else
            pigment=mix(base,skin,smoothstep(-.7,.7,edge));
            pigment=mix(pigment,vec3(.08,.037,.025),1.-smoothstep(.65,1.7,abs(edge)));
            sheen=mix(gloss,.014,smoothstep(-1.,1.,edge));
            if(delighted){
              // A short upturned arc with soft, rounded ends on the closed lid.
              float x=clamp(eye.x,-15.,15.);
              float d=length(eye.xy-vec2(x,5.-.041*x*x));
              pigment=mix(skin,vec3(.036,.015,.012),1.-smoothstep(1.5,2.7,d));
            }
          #endif
        #endif
        vec3 N=normalize(n), V=normalize(v);
        // Broad eye shadows follow the cheek. The tiny nose still catches
        // the key light without its upward slope falling into eye shadow.
        vec3 receiver=N;
        #ifdef SMOOTH_SHADOW
          receiver=normalize(broadNormal);
        #endif
        vec3 L=normalize(vec3(.56,1.,.68));
        float ambient=1., lit=1.;
        for(int i=0;i<112;i++){
          vec3 delta=shade[i].xyz-p;
          float inv=inversesqrt(dot(delta,delta)+.0001*floorScale.y*floorScale.y);
          float r=min(1.,shade[i].w*inv);
          vec3 dir=delta*inv;
          float horizon=smoothstep(-.74*r,.77,dot(receiver,dir));
          ambient *= 1.-.88*horizon*r*r;
          lit *= 1.-.91*horizon*min(1.,2.3*r)*smoothstep(.32-.48*r,1.-.36*r,dot(L,dir));
        }
        float ao=(.11+.89*ambient)*(.55+.45*smoothstep(-2.,28.,(p.y-floorScale.x)/floorScale.y));
        float diffuse=max(0.,(dot(N,L)+.32)/1.32);
        vec3 bounce=mix(vec3(.36,.265,.23),vec3(.36,.39,.48),N.y*.5+.5);
        float shine=pow(max(0.,dot(N,normalize(V+L))),21.)*sheen;
        float rim=pow(1.-clamp(dot(N,V),0.,1.),2.);
        vec3 fill=vec3(.72,.81,1.)*max(0.,dot(N,normalize(vec3(-.93,.32,.15))));
        vec3 c=pigment*(bounce*ao+(vec3(.79,.74,.68)*diffuse*lit+fill*.22)*sqrt(ao));
        c+=vec3(1.,.93,.82)*shine*lit*ao+fill*.018*ao;
        c+=rim*(.043+.037*N.y)*ao;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

// The soft contact shadows follow each character when the pair is turned.
export function shadows(root: Group, local: { parent: Group; p: Vector4 }[]) {
  if (local.length > 112) throw Error('Too many occluders');
  const shade = Array.from({ length: 112 }, () => new Vector4(0, 0, 0, 0));
  const floorScale = new Float32Array([0, 1]);
  root.traverse((o) => {
    if (o instanceof Mesh) {
      o.material.uniforms.floorScale = { value: floorScale };
      (o as Mesh<BufferGeometry, ShaderMaterial>).material.uniforms.shade = {
        value: shade,
      };
    }
  });
  return () => {
    root.updateWorldMatrix(true, true);
    floorScale[0] = root.matrixWorld.elements[13];
    floorScale[1] = root.matrixWorld.getMaxScaleOnAxis();
    local.forEach(({ parent, p }, i) =>
      shade[i]
        .set(p.x, p.y, p.z, 1)
        .applyMatrix4(parent.matrixWorld)
        .setW(p.w * parent.matrixWorld.getMaxScaleOnAxis()),
    );
  };
}
