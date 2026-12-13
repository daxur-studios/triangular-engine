import { BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector4 } from 'three';

export function clay(hex: string, gloss = 0.025, smoothShadow = false) {
  return new ShaderMaterial({
    defines: smoothShadow ? { SMOOTH_SHADOW: 1 } : {},
    uniforms: { base: { value: new Color(hex) }, gloss: { value: gloss } },
    vertexShader: `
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
      }`,
    fragmentShader: `
      uniform vec3 base;
      uniform float gloss;
      uniform vec4 shade[112];
      varying vec3 n, v, p;
      #ifdef SMOOTH_SHADOW
        varying vec3 broadNormal;
      #endif
      void main(){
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
          float inv=inversesqrt(dot(delta,delta)+.0001);
          float r=min(1.,shade[i].w*inv);
          vec3 dir=delta*inv;
          float horizon=smoothstep(-.74*r,.77,dot(receiver,dir));
          ambient *= 1.-.88*horizon*r*r;
          lit *= 1.-.91*horizon*min(1.,2.3*r)*smoothstep(.32-.48*r,1.-.36*r,dot(L,dir));
        }
        float ao=(.11+.89*ambient)*(.55+.45*smoothstep(-2.,28.,p.y));
        float diffuse=max(0.,(dot(N,L)+.32)/1.32);
        vec3 bounce=mix(vec3(.36,.265,.23),vec3(.36,.39,.48),N.y*.5+.5);
        float shine=pow(max(0.,dot(N,normalize(V+L))),21.)*gloss;
        float rim=pow(1.-clamp(dot(N,V),0.,1.),2.);
        vec3 fill=vec3(.72,.81,1.)*max(0.,dot(N,normalize(vec3(-.93,.32,.15))));
        vec3 c=base*(bounce*ao+(vec3(.79,.74,.68)*diffuse*lit+fill*.22)*sqrt(ao));
        c+=vec3(1.,.93,.82)*shine*lit*ao+fill*.018*ao;
        c+=rim*(.043+.037*N.y)*ao;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

// The soft contact shadows follow each character when the pair is turned.
export function shadows(root: Group, local: Vector4[]) {
  if (local.length > 112) throw Error('Too many occluders');
  const shade = Array.from({ length: 112 }, () => new Vector4());
  root.traverse((o) => {
    if (o instanceof Mesh)
      (o as Mesh<BufferGeometry, ShaderMaterial>).material.uniforms.shade = { value: shade };
  });
  return () => {
    root.updateMatrixWorld();
    local.forEach((p, i) => shade[i].set(p.x, p.y, p.z, 1).applyMatrix4(root.matrixWorld).setW(p.w));
  };
}
