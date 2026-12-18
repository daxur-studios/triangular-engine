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
      #ifdef TIPPED
        varying float alongLock;
      #endif
      #if defined(TRIM) || defined(CROP)
        varying vec3 facePoint;
      #endif
      #ifdef SMOOTH_SHADOW
        attribute vec3 shadowNormal;
        varying vec3 broadNormal;
      #endif
      void main() {
        p = (modelMatrix * vec4(position,1.)).xyz;
        #ifdef TIPPED
          alongLock = uv.x;
        #endif
        #if defined(TRIM) || defined(CROP)
          facePoint = position;
        #endif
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
      #if defined(TRIM) || defined(CROP)
        varying vec3 facePoint;
      #endif
      #if defined(CROP) || defined(TIPPED)
        uniform vec3 roots;
      #endif
      #ifdef TIPPED
        varying float alongLock;
      #endif
      #ifdef TRIM
        uniform vec3 stubble;
        uniform float chin;
      #endif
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
        #ifdef TIPPED
          pigment=mix(roots,base,smoothstep(.32,.96,alongLock));
        #endif
        #ifdef GOATEE
          // A short crescent wrapping under the chin. Limit the pigment
          // to the front of the loft so the cheeks and neck stay bare.
          float x=abs(facePoint.x);
          float y=facePoint.y-max(chin,295.);
          float edge=y-.014*x*x;
          float tuft=length(vec2(x/18.,(edge-8.)/6.8));
          float lipY=facePoint.y-318.;
          float lip=length(vec2(x/(5.+.55*clamp(lipY,-3.,3.)),lipY/2.6));
          float amount=max(.87*(1.-smoothstep(.74,1.12,tuft)),
                           .79*(1.-smoothstep(.66,1.14,lip)));
          pigment=mix(pigment,stubble,amount*smoothstep(32.,45.,facePoint.z));
        #elif defined(TRIM)
          // Follow the loft around the jaw, fading towards the temples.
          float side=abs(facePoint.x);
          float height=facePoint.y-chin;
          float jaw=15.+.004*side*side+19.*smoothstep(43.,62.,side);
          float trim=(1.-smoothstep(jaw-5.,jaw+1.,height))*smoothstep(-4.,4.,height);
          trim*=smoothstep(-6.,12.,facePoint.z)*(1.-.26*smoothstep(30.,61.,side));
          float soul=length((facePoint.xy-vec2(0.,318.))/vec2(6.,3.4));
          trim=max(trim, (1.-smoothstep(.48,1.15,soul))*step(45.,facePoint.z)*.94);
          pigment=mix(pigment,stubble,1.-pow(1.-trim,1.5));
        #endif
        #ifdef CROP
          // Mid skin fade. Leave the ear and nape completely clear, dropping
          // the blend towards the back. Keep a defined edge at the forehead.
          float z=facePoint.z;
          float start=350.+21.*smoothstep(-58.,9.,z);
          float temple=smoothstep(20.,33.,z);
          float line=mix(start,399.,temple)+17.*smoothstep(31.,49.,z);
          float width=mix(36.,5.,temple);
          float density=smoothstep(line,line+width,facePoint.y);
          pigment=mix(pigment,roots,density*(2.-density));
          float spot=min(distance(facePoint.xy,vec2(-34.,332.)),distance(facePoint.xy,vec2(43.,342.)));
          pigment*=1.-.73*step(20.,facePoint.z)*(1.-smoothstep(.85,1.7,spot));
        #endif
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
