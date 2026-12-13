import { Color, ShaderMaterial, Vector4 } from 'three';

// A few spheres approximate the volumes that block the broad studio lights.
// All positions are in the cat's rest units so changing scale preserves shading.
export function studio(scale: number, tux: boolean, girth: number) {
  const blockers = Array.from({ length: 36 }, () => new Vector4(0, 0, 0, 0));
  let count = 0;
  function block(x: number, y: number, z: number, r: number) {
    return blockers[count++].set(x, y, z, r);
  }
  function paint(colour: string, pattern = 0, gloss = .06) {
    return new ShaderMaterial({
      defines: pattern === 1 ? { WALK_SKIN: 1 } : {},
      uniforms: {
        base: { value: new Color(colour) }, bib: { value: new Color('#fff4e5') },
        gloss: { value: gloss }, blockers: { value: blockers }, scale: { value: scale },
        pattern: { value: tux || pattern >= 3 ? pattern : 0 }, girth: { value: girth },
        lid: { value: new Vector4() }, blink: { value: 0 }, sleepy: { value: 0 }, fur: { value: new Color() },
      },
      vertexShader: vertex, fragmentShader: clay,
    });
  }
  const glass = new ShaderMaterial({
    transparent: true, depthWrite: false, vertexShader: vertex, fragmentShader: visor,
    uniforms: { scale: { value: scale } },
  });
  return { block, paint, glass, blockers: () => blockers.slice(0, count) };
}

const vertex = /* glsl */ `
  attribute float limb;
  attribute vec3 coatPosition;
  varying float leg;
  uniform float scale;
  varying vec3 p, n, v, local;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    p = world.xyz / scale;
    v = cameraPosition - world.xyz;
    n = (vec4(normalMatrix * normal, 0.) * viewMatrix).xyz;
    #ifdef WALK_SKIN
      local = coatPosition;
    #else
      local = position;
    #endif
    leg = limb;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const clay = /* glsl */ `
  varying float leg;
  uniform vec3 base, bib;
  uniform vec4 lid;
  uniform float blink, sleepy;
  uniform vec3 fur;
  uniform vec4 blockers[36];
  uniform float gloss, girth;
  uniform int pattern;
  varying vec3 p, n, v, local;

  float edge(float x) {
    float d = max(.15, fwidth(x) * .55);
    return smoothstep(-d, d, x);
  }
  vec3 coat() {
    float x = abs(local.x);
    float y = local.y;
    float z = local.z;
    if (pattern == 1) {
      // Map the blaze into the tilted face frame, then flow into the bib.
      float h = 102. + (girth-1.)*80.;
      vec3 d = local - vec3(0.,48.,147.);
      float u = abs(.982*d.x - .189*d.z);
      float f = .189*d.x + .982*d.z;
      float up = .989*d.y - .149*f;
      float width = 13. + 28.*smoothstep(-8., 48., -up);
      float blaze = min(width-length(vec2(u,.56*max(0.,up-26.))), f-66.);
      float chin = -up - 33. - 23.*smoothstep(15., 87., u);
      float belly = -y - h*(.51+.08*cos(z*.033)) - .007*pow(max(0., -z-12.),2.);
      float bibEdge = mix(belly, chin, smoothstep(42., 208., z));
      float join = max(0., 14. - abs(blaze-bibEdge));
      float bibMask = max(blaze, bibEdge)+join*join/56. - 200.*leg;
      return mix(base, bib, edge(max(bibMask, (leg-1.5)*20.)));
    }
    if (pattern == 3) {
      float inner = smoothstep(2.,5.,z)*(1.-smoothstep(7.,13.,z))*smoothstep(24.,50.,y);
      return mix(base, base*vec3(.7,.37,.38), .86*inner);
    }
    return base;
  }

  void main() {
    vec3 N = normalize(n);
    vec3 V = normalize(v);
    vec3 L = normalize(vec3(.5, 1., .39));
    float ambient = 1.;
    float lit = 1.;
    for (int i=0; i<36; ++i) {
      vec3 delta = blockers[i].xyz - p;
      float radius = blockers[i].w;
      float inv = inversesqrt(dot(delta, delta) + .001);
      vec3 dir = delta * inv;
      float spread = min(1., radius * inv);
      float horizon = smoothstep(-.28*spread, .85, dot(N,dir));
      ambient *= 1. - .88*horizon*spread*spread;
      lit *= 1. - .93*horizon*smoothstep(.32-.48*spread,1.-.36*spread,dot(L,dir))*min(1.,spread*2.1);
    }
    float ground = smoothstep(-6., 55., p.y);
    float ao = (.08 + .92*ambient)*(.61+.39*ground);
    float diffuse = max(0., (dot(N,L)+.3)/1.3);
    vec3 bounce = mix(vec3(.30,.24,.20), vec3(.35,.38,.47), N.y*.5+.5);
    vec3 H = normalize(V+L);
    float shine = pow(max(0.,dot(N,H)), 16.) * gloss * 1.45;
    float rim = pow(1.-clamp(dot(N,V),0.,1.), 2.);
    vec3 fill = vec3(.72,.81,1.)*max(0.,dot(N,normalize(vec3(-.93,.32,.15))));
    vec3 pigment = coat();
    if (blink > 0.) {
      // The same lid plane clips both the pupil and its glint.
      float h = dot(lid,vec4(p,1.));
      // Curve the sleeping seam down in the middle of the globe.
      h += sleepy * (7. * pow(max(0.,dot(N,normalize(vec3(.19,.15,1.)))),2.) - 4.);
      float border = abs(h+3.*blink) - 39.*(1.-blink);
      if (pattern == 5 && border >= 0.) discard;
      float seam = smoothstep(.0,2.,abs(border));
      pigment = mix(pigment, fur*(.14+.86*seam), edge(border+1.5));
      shine *= 1.-edge(border);
    }
    vec3 c = pigment * (bounce*ao + (vec3(.77,.73,.68)*diffuse*lit + fill*.23)*sqrt(ao));
    c += vec3(1.,.93,.82)*shine*lit*ao + fill*.025*ao;
    c += rim * (.047 + .04*N.y) * ao;
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }
`;

const visor = /* glsl */ `
  varying vec3 n, v, local;
  void main() {
    if (local.z < -109.) discard;
    vec3 N = normalize(n);
    vec3 V = normalize(v);
    vec3 a = mat3(viewMatrix)*N;
    float f = 1.-max(dot(N,V),0.);
    float rim = pow(f, 2.4);
    float stripe = exp(-pow(abs(f-.59)*15., 2.));
    vec2 spot = mat2(.82,-.57,.57,.82)*(a.xy-vec2(.39,.62));
    float box = length(spot/vec2(.115,.26));
    float glint = .31*exp(-box*box*1.5) + .24*(1.-smoothstep(.42,.95,box));
    glint += .35*exp(-pow(abs(f-.46)*20., 2.))*smoothstep(.4,.88,-a.x)*smoothstep(.0,.45,a.y);
    vec3 colour = mix(vec3(.76,.84,.95),vec3(.16,.22,.27),smoothstep(.42,.9,f));
    gl_FragColor = vec4(mix(colour, vec3(1.,.98,.91), min(1.,glint*3.)), .022+.99*rim+.28*stripe+glint);
    #include <colorspace_fragment>
  }
`;
