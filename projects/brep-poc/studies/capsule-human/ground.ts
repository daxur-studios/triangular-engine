import { Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
export function groundShadow() {
  const shadow = new Mesh(
    new PlaneGeometry(520, 440),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        boots: { value: [new Vector3(-49, 6, 13), new Vector3(49, 6, 13)] },
      },
      vertexShader: `
        varying vec2 xz;
        void main(){
          xz=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 xz;
        uniform vec3 boots[2];
        float contact(vec3 boot){
          float lift = max(0.,boot.y-6.);
          vec2 f=(xz-vec2(boot.x,-boot.z))/(vec2(41.,53.)+.24*lift);
          return (.5*exp(-dot(f,f))+.28*(1.-smoothstep(.6,1.36,length(f))))*exp(-.047*lift);
        }
        void main(){
          vec2 q=(xz-vec2(-18.,20.))/vec2(111.,84.);
          float a=.21*exp(-dot(q,q))+max(contact(boots[0]),contact(boots[1]));
          gl_FragColor=vec4(.18,.09,.055,a);
        }`,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}
