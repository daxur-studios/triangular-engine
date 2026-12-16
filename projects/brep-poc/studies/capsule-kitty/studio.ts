import { Color, Matrix4, ShaderMaterial, Vector3, Vector4 } from 'three';
import { backHairs, type Coat } from './coat.ts';

// A few spheres approximate the volumes that block the broad studio lights.
// All positions are in the cat's rest units so changing scale preserves shading.
export function studio(scale: number, tux: boolean, girth: number, coat: Coat = {}) {
  // Keep the eye planes, mouth and shadow volumes in the cat's local space.
  const toCat = new Matrix4().makeScale(1/scale,1/scale,1/scale);
  const blockers = Array.from({ length: 36 }, () => new Vector4(0, 0, 0, 0));
  const seed = { value: coat.seed ?? 1 };
  const spacing = { value: Math.max(.5, coat.scale ?? 1) };
  const salem = coat.features === 'salem';
  const portrait = coat.features && coat.features !== 'classic';
  const hairs = { value: backHairs(seed.value,salem) };
  const hairCount = { value: Math.min(16, coat.hairs ?? 0) };
  function vary(next: Pick<Coat,'seed'|'scale'|'hairs'>) {
    if (next.seed !== undefined && next.seed !== seed.value) {
      seed.value = next.seed;
      hairs.value = backHairs(seed.value,salem);
    }
    if (next.scale !== undefined) spacing.value = Math.max(.5, next.scale);
    if (next.hairs !== undefined) hairCount.value = Math.min(16, next.hairs);
  }
  let count = 0;
  function block(x: number, y: number, z: number, r: number) {
    return blockers[count++].set(x, y, z, r);
  }
  function paint(colour: string, pattern = 0, gloss = .06) {
    const base = new Color(colour);
    return new ShaderMaterial({
      defines: {
        ...(pattern === 1 && { WALK_SKIN: 1 }),
        ...(pattern === 6 && { TAIL: 1 }),
        ...(salem && pattern === 1 && { SILVER: 1 }),
        ...(coat.features === 'felix' && pattern === 1 && { FELIX: 1 }),
        ...(coat.features === 'mezi' && pattern === 1 && { MEZI: 1 }),
        ...(salem && pattern === 3 && { ROSE_EAR: 1 }),
        ...(portrait && pattern === 4 && { IRIS: 1 }),
      },
      uniforms: {
        base: { value: base }, bib: { value: new Color('#fff4e5') },
        ...(portrait && pattern === 4 && {
          gaze: { value: new Vector3(0,0,1) },
          halo: { value: salem ? new Color(.74,.52,.22) : base.clone().lerp(new Color('#fff2d9'),.25) },
        }),
        gloss: { value: gloss }, blockers: { value: blockers }, toCat: { value: toCat },
        pattern: { value: pattern !== 6 && (tux || pattern >= 3) ? pattern : 0 }, girth: { value: girth },
        ...((pattern === 1 || pattern === 6) && {
          markings: { value: coat.pattern === 'tabby' ? 1 : coat.pattern === 'calico' ? 2 : 0 },
          spacing, seed,
        }),
        ...(pattern === 1 && {
          hairs, hairCount,
          // Centre (x,y), diagonal reach and stroke radius in coat millimetres.
          tailMark: { value: new Vector4(0, -21, 7.5, 2.6) },
          tailInk: { value: new Color(.2126*base.r + .7152*base.g + .0722*base.b < .16 ? '#ffceba' : '#763f3c') },
          toFace: { value: new Matrix4() }, yawn: { value: 0 },
          mouth: { value: new Vector4() }, corners: { value: new Vector4() },
        }),
        outward: { value: new Vector4() }, expression: { value: new Vector4() }, slope: { value: 0 },
        lid: { value: new Vector4() }, blink: { value: 0 }, sleepy: { value: 0 }, fur: { value: new Color() },
      },
      vertexShader: vertex, fragmentShader: clay,
    });
  }
  const glass = new ShaderMaterial({
    transparent: true, depthWrite: false, vertexShader: vertex, fragmentShader: visor,
    uniforms: { toCat: { value: toCat } },
  });
  return { block, paint, glass, toCat, vary, blockers: () => blockers.slice(0, count) };
}

const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute float limb;
  attribute vec3 coatPosition;
  varying float leg;
  uniform mat4 toCat;
  varying vec3 p, n, v, local;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    p = (toCat * world).xyz;
    v = cameraPosition - world.xyz;
    n = (vec4(normalMatrix * normal, 0.) * viewMatrix).xyz;
    #ifdef WALK_SKIN
      local = coatPosition;
    #elif defined(TAIL)
      local = vec3(uv.x,0.,0.);
    #else
      local = position;
    #endif
    leg = limb;
    gl_Position = projectionMatrix * viewMatrix * world;
    #include <logdepthbuf_vertex>
  }
`;

const clay = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying float leg;
  uniform vec3 base, bib;
  uniform vec4 lid, outward;
  uniform vec4 expression;
  uniform float blink, sleepy, slope;
  uniform vec3 fur;
  uniform vec4 blockers[36];
  uniform mat4 toCat;
  uniform float gloss, girth;
  uniform int pattern;
  #ifdef IRIS
    uniform vec3 gaze, halo;
  #endif
  #if defined(WALK_SKIN) || defined(TAIL)
    uniform int markings;
    uniform float spacing, seed;
  #endif
  #ifdef WALK_SKIN
    uniform vec4 hairs[16];
    uniform int hairCount;
    uniform vec4 tailMark;
    uniform vec3 tailInk;
    uniform mat4 toFace;
    uniform float yawn;
    uniform vec4 mouth;
    uniform vec4 corners;
  #endif
  varying vec3 p, n, v, local;

  float edge(float x) {
    float d = max(.15, fwidth(x) * .55);
    return smoothstep(-d, d, x);
  }
  vec3 coat() {
    float x = abs(local.x);
    float y = local.y;
    float z = local.z;
    vec3 colour = base;
    #ifdef TAIL
      float band = cos(31.*x/spacing + .4*sin(seed));
      if (markings == 1) return mix(base, base*vec3(.49,.31,.24), max(edge(9.*(band-.25)),smoothstep(.91,.94,x)));
      if (markings == 2) return mix(vec3(.86,.32,.08),vec3(.038,.032,.04),smoothstep(.54,.56,x));
    #endif
    #ifdef WALK_SKIN
    if (markings == 1) {
      // Curve the bands over the spine and taper them at different heights.
      float u = z/spacing + 13.*sin(y*.025) + 7.*sin(x*.045+seed) + 4.*sin(.061*z+seed);
      float band = cos(u*.14+seed);
      float stripe = edge(8.*(band-.27+.002*y));
      stripe *= smoothstep(-47.,36.,y+24.*sin(.086*z+seed))*(1.-smoothstep(61.,116.,z));
      vec3 d = local-vec3(0.,48.,147.);
      float cheek = abs(.982*d.x-.189*d.z);
      float brow = edge(8.*(cos(.24*cheek-.006*d.y)-.35)) * smoothstep(32.,76.,d.y+cheek*.4);
      stripe = max(stripe,brow*smoothstep(134.,180.,z)*(1.-smoothstep(40.,57.,cheek)));
      colour = mix(base,base*vec3(.49,.31,.24),stripe);
    } else if (markings == 2) {
      // Two smooth 3D fields wrap around the curved sides without a UV seam.
      vec3 a = local/(45.*spacing) + seed*vec3(.7,.33,.91);
      a += .27*sin(a.yzx*2.3 + cos(a.zxy));
      float charcoal = sin(a.z*1.56+a.x)+cos(a.x*1.37+a.y)+.56*sin(a.y*2.-a.z);
      float orange = cos(a.y*1.5-a.x)+sin(a.z+a.y)+.7*cos(a.x+a.z*1.8);
      float mask = 1.-smoothstep(.45,1.6,leg);
      colour = mix(colour,vec3(.88,.32,.078),smoothstep(.36,.45,orange)*mask);
      colour = mix(colour,vec3(.038,.032,.04),smoothstep(.42,.51,charcoal)*mask);
    }
    // Take derivatives outside the bounds test so neighbouring fragments
    // agree on the edge width even along the boundary of the patch.
    float feather = clamp(.45*length(fwidth(local.xz)),.22,2.5);
    if (hairCount > 0 && y > 25. && z < -42. && z > -168. && x < 66.) {
      float white = 0.;
      for (int i=0; i<16; ++i) {
        if (i>=hairCount) break;
        vec4 hair = hairs[i];
        float t = clamp((hair.y-z)/hair.z,0.,1.);
        float curve = hair.w*t + 1.3*sin(3.14159*t);
        float dist = length(local.xz - hair.xy - vec2(curve,-t*hair.z));
        #ifdef SILVER
          float width = .56*sin(3.14159*t);
          white = max(white, smoothstep(-feather,feather,width-dist)*width*.47);
        #else
          white = max(white,smoothstep(-feather,feather,1.13-.8*t-dist));
        #endif
      }
      colour = mix(colour,bib,white*.74);
    }
    #endif
    if (pattern == 1) {
      // Map the blaze into the tilted face frame, then flow into the bib.
      float h = 102. + (girth-1.)*80.;
      vec3 d = local - vec3(0.,48.,147.);
      float across = .982*d.x - .189*d.z;
      float u = abs(across);
      float f = .189*d.x + .982*d.z;
      float up = .989*d.y - .149*f;
      float width = 13. + 28.*smoothstep(-8., 48., -up);
      float blaze = min(width-length(vec2(u,.56*max(0.,up-26.))), f-66.);
      float chin = -up - 33. - 23.*smoothstep(15., 87., u);
      float belly = -y - h*(.51+.08*cos(z*.033)) - .007*pow(max(0., -z-12.),2.);
      float sock = (leg-1.5)*20.;
      #ifdef FELIX
        // Two small white lobes, with a dark chin scooped out of the bib.
        blaze = min(7.-length(vec2(u-6.8,up+25.+.18*u)),f-80.);
        float crescent = length(vec2(across+2.,(up+36.)*1.34))-21.;
        chin = min(crescent, -up - 39. - 19.*smoothstep(20.,82.,u)
                 + 3.*smoothstep(0.,24.,across));
        belly -= 32.;
        sock = (leg-mix(.91,1.36,smoothstep(8.,38.,z)))*20.;
      #endif
      #ifdef MEZI
        width = 18. + 36.*smoothstep(-5.,36.,-up) - 13.*smoothstep(5.,56.,up);
        float bridge = abs(across+2.5*sin(.064*up));
        blaze = min(width-length(vec2(bridge,.65*max(0.,up-48.))),f-60.);
        chin = -up - 24. - 18.*smoothstep(24.,90.,u);
        belly += 9.;
        sock = (leg-.78)*20.;
      #endif
      float bibEdge = mix(belly, chin, smoothstep(42., 208., z));
      float join = max(0., 14. - abs(blaze-bibEdge));
      float bibMask = max(blaze, bibEdge)+join*join/56.;
      #if defined(FELIX) || defined(MEZI)
        bibMask -= 230.*leg + .004*x*x*(1.-smoothstep(80.,175.,z));
      #else
        bibMask -= 200.*leg;
      #endif
      return mix(colour, bib, edge(max(bibMask, sock)));
    }
    if (pattern == 3) {
      #ifdef ROSE_EAR
        float cup = smoothstep(1.,4.,z)*(1.-smoothstep(7.,14.,z))*smoothstep(22.,51.,y)*(1.-smoothstep(70.,88.,y));
        float across = local.x - .34*(y-45.);
        cup *= 1.-smoothstep(10.,16.,abs(across)+.26*(y-48.));
        float wisp = y + .2*across - .016*across*across;
        float tips = max(edge(1.1-abs(wisp-48.)),edge(.85-abs(wisp-56.)));
        cup *= 1.-.65*tips*smoothstep(-5.,16.,across);
        return mix(base, vec3(.27,.124,.106), cup);
      #endif
      float inner = smoothstep(2.,5.,z)*(1.-smoothstep(7.,13.,z))*smoothstep(24.,50.,y);
      return mix(base, base*vec3(.7,.37,.38), .86*inner);
    }
    #ifdef IRIS
      // The eye is a unit sphere. Centre the halo on the moving pupil.
      float facing = dot(normalize(local),gaze);
      vec3 iris = mix(base,halo,smoothstep(.6,.98,facing));
      return mix(vec3(.04,.031,.027),iris,smoothstep(.24,.53,facing));
    #endif
    return colour;
  }

  void main() {
    #include <logdepthbuf_fragment>
    vec3 N = normalize(n);
    vec3 V = normalize(v);
    vec3 L = normalize(vec3(.5, 1., .39));
    vec3 localLight = normalize(mat3(toCat)*L);
    vec3 localNormal = normalize(mat3(toCat)*N);
    float ambient = 1.;
    float lit = 1.;
    for (int i=0; i<36; ++i) {
      vec3 delta = blockers[i].xyz - p;
      float radius = blockers[i].w;
      float inv = inversesqrt(dot(delta, delta) + .001);
      vec3 dir = delta * inv;
      float spread = min(1., radius * inv);
      float horizon = smoothstep(-.28*spread, .85, dot(localNormal,dir));
      ambient *= 1. - .88*horizon*spread*spread;
      lit *= 1. - .93*horizon*smoothstep(.32-.48*spread,1.-.36*spread,dot(localLight,dir))*min(1.,spread*2.1);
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
    #ifdef WALK_SKIN
      // Fold both diagonals onto a single rounded line in the first quadrant.
      vec2 q = abs(local.xy - tailMark.xy);
      float along = min(.5 * (q.x + q.y), tailMark.z);
      float mark = edge(tailMark.w - length(q - along));
      pigment = mix(pigment, tailInk, mark * step(local.z, -160.));
    #endif
    if (blink > 0. || expression.y > 0. || expression.z > 0.) {
      // The same lid plane clips both the pupil and its glint.
      float h = dot(lid,vec4(p,1.));
      // Curve the sleeping seam down in the middle of the globe.
      h += sleepy * (7. * pow(max(0.,dot(localNormal,normalize(vec3(.19,.15,1.)))),2.) - 4.);
      float border = abs(h+3.*blink) - 39.*(1.-blink);
      float lateral = dot(outward,vec4(p,1.));
      // Bring the half-lidded eye to a single curved seam during a wink.
      if (expression.z > 0.) {
        float top = 39.-expression.z+slope*lateral;
        float bottom = -39.+expression.w+.008*lateral*lateral;
        float wink = 4.-.016*lateral*lateral;
        border = max(h-mix(top,wink,expression.x),mix(bottom,wink,expression.x)-h);
      }
      // A raised crescent for joy and a low inward corner for a glare.
      else if (expression.x > 0.) border = abs(h - 4. + .016*lateral*lateral) - 40.*(1.-expression.x);
      if (expression.y > 0.) border = h - .59*lateral - 2. - 39.*(1.-expression.y);
      if (pattern == 5 && (expression.x >= .999 || border >= 0.)) discard;
      float seam = smoothstep(.0,2.+2.*expression.x,abs(border));
      pigment = mix(pigment, fur*(.14+.86*seam), edge(border+1.5));
      if (expression.x > 0. || expression.y > 0. || expression.z > 0.) {
        vec3 line = mix(vec3(.008,.004,.007),vec3(.7,.56,.45),1.-smoothstep(.04,.14,length(fur)));
        pigment = mix(line,pigment,smoothstep(1.05,2.65,abs(border)));
      }
      shine *= 1.-edge(border);
    }
    vec3 c = pigment * (bounce*ao + (vec3(.77,.73,.68)*diffuse*lit + fill*.23)*sqrt(ao));
    c += vec3(1.,.93,.82)*shine*lit*ao + fill*.025*ao;
    c += rim * (.047 + .04*N.y) * ao;
    #ifdef WALK_SKIN
      // Project the opening onto the bent chin so the edge stays flush
      // even when a slim cat stretches its neck away from the paws.
      float strength = mouth.x+mouth.y+mouth.z+dot(corners,vec4(1.));
      if (strength > 0.) {
        vec3 f = (toFace * vec4(p,1.)).xyz;
        float x = f.x;
        float y = f.y + 34. + 4.*mouth.w;
        float mask;
        vec3 lip = vec3(.018,.004,.009);
        if (corners.x > 0.) {
          // A trembling bean-shaped opening with two tiny upper teeth.
          float arch = y+13.+.017*x*x;
          mask = 22.-length(vec2(x,arch/(.26+.32*corners.x)));
          float tooth = min(4.-abs(abs(x)-12.),arch-1.5-1.6*abs(abs(x)-12.));
          lip = mix(lip,bib,edge(tooth));
        } else if (corners.y > 0.) {
          float u = (x-3.)/26.;
          float curl = y+9.-corners.y*(9.*u+10.*u*u);
          mask = 3.-length(vec2(max(0.,abs(x-3.)-26.),curl));
          if (mouth.w < .5 && length(pigment) < .13) lip = vec3(.54,.38,.33);
        } else if (corners.z > 0.) {
          float pout = y+9.+.024*x*x+6.*(.84-corners.z);
          mask = 3.-length(vec2(max(0.,abs(x)-18.),pout));
          if (mouth.w < .5 && length(pigment) < .13) lip = vec3(.54,.38,.33);
        } else if (corners.w > 0.) {
          // One canine on the high side of a broad, lopsided grin.
          float u = x/32.;
          float top = y+6.-6.*u-9.*u*u;
          mask = min(-top,top+(9.+12.*corners.w)*(1.-u*u));
          float tooth = min(5.-abs(x-15.),top+13.-2.4*abs(x-15.));
          lip = mix(lip,bib,edge(tooth));
        } else if (mouth.x > 0.) {
          float span = 21.+10.*mouth.x;
          float u = x/span;
          float height = 9.+16.*mouth.x;
          float top = y-5.*u*u-3.*(1.-mouth.w);
          mask = min(-top,top+height*(1.-u*u));
          float tip = edge(1.-length(vec2(x/16.,(y+height+2.)/(height*.52))));
          lip = mix(lip,vec3(.92,.21,.29),tip);
          lip *= .64+.36*smoothstep(0.,4.,mask);
        } else if (mouth.y > 0.) {
          float radius = 6.+6.*mouth.y;
          mask = radius-length(vec2(x,(y+radius+5.)*.82));
        } else {
          float arch = y + .023*x*x;
          if (mouth.w < .5 && length(pigment) < .13) lip = vec3(.54,.38,.33);
          mask = 2.6-length(vec2(max(0.,abs(x)-19.),arch));
        }
        c = mix(c,lip,edge(mask)*step(45.,f.z)*smoothstep(0.,.38,strength));
      }
      if (yawn > 0.) {
        vec3 f = (toFace * vec4(p,1.)).xyz;
        float depth = 20.*yawn;
        vec2 uv = vec2(f.x/(12.+10.*yawn), (f.y+29.+depth)/(1.+depth));
        uv.x *= 1.-.16*uv.y;
        float lip = length(uv);
        vec3 inside = mix(vec3(.012,.003,.006),vec3(.16,.025,.032),smoothstep(-.3,.95,-uv.y));
        inside *= 1.-.7*smoothstep(.77,1.,lip);
        c = mix(c,inside, smoothstep(0.,.14,yawn)*edge((1.-lip)*depth)*step(45.,f.z));
      }
    #endif
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }
`;

const visor = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying vec3 n, v, local;
  void main() {
    #include <logdepthbuf_fragment>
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
