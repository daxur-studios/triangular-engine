import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  ShaderMaterial, Vector2, Vector3, Vector4, Matrix3 } from 'three';
import { fieldShader } from './patch';
import { lace } from './foam';

// Periodic height gradients. Mips average slopes instead of aliasing narrow glints.
function ripples(shore:boolean) {
  const size = 256, pixels = new Uint8Array(size * size * 4);
  const waves = Array.from({length: 24}, (_, i) => [
    Math.round(2 + i * Math.cos(i * 4.3)), Math.round(3 + i * Math.sin(i * 4.3)),
  ]);
  for (let i = 0; i < size*size; i++) {
    let dx = 0, dz = 0;
    for (const [x,z] of waves) {
      const a = Math.sin(((i%size)*x + Math.floor(i/size)*z) * 2*Math.PI/size + x*z);
      dx += x*a;
      dz += z*a;
    }
    pixels[i*4] = Math.max(0, Math.min(255, 128 + dx));
    pixels[i*4+1] = Math.max(0, Math.min(255, 128 + dz));
    if(shore) {
      pixels[i*4+2]=Math.round(127+126*Math.sin(17.735*i+Math.sin(i)*35));
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

/** Experimental perspective pass. Supply a linear colour buffer and standard depth.
 * Local Y points into air and the ocean is tangent to the origin. Metres, seconds.
 * The caller owns the input textures and updates the camera uniforms per view.
 */
export function oceanPass(displaced=false,shore=false) {
  const slopes = ripples(shore), threads = shore ? lace() : null;
  const material = new ShaderMaterial({
    defines:shore ? {WAVE_PATCH:1,SHORE:1} : displaced ? { WAVE_PATCH:1 } : {},
    depthWrite: false, depthTest: false,
    uniforms: {
      image: {value: null}, depthMap: {value: null}, slopes: {value: slopes},
      surfaceDepth:{value:null}, surfaceNormal:{value:null}, phaseMap:{value:null},
      swell:{value:1}, amplitudes:{value:new Vector3()}, foamEnabled:{value:true},
      foamMap:{value:null}, dampMap:{value:null}, foamCentre:{value:new Vector2()}, inland:{value:new Vector2()}, lace:{value:threads},
      foamLook:{value:new Vector4(1,.13,.55,.42)}, stylized:{value:0},
      cosTime:{value:new Vector3()}, sinTime:{value:new Vector3()}, localSea:{value:false},
      basis: {value: new Matrix3()}, extent: {value: new Vector2()},
      clip: {value: new Vector2()}, sun: {value: new Vector3()},
      h: {value: 0}, k: {value: 0}, axial: {value: 1}, time: {value: 0},
      lens: {value: 0.7}, strength: {value: 1}, enabled: {value: true},
      deep: {value: new Vector3(0.012, 0.16, 0.33)},
      shallows: {value: new Vector3(0.034, 0.61, 0.64)},
    },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform sampler2D image, depthMap, slopes;
      uniform mat3 basis;
      uniform vec2 extent, clip;
      uniform vec3 sun, deep, shallows;
      uniform float h, k, axial, time, lens, strength;
      uniform bool enabled;
      const float INF = 1.e15;
      const vec3 haze = vec3(.79,.91,.96);
      #ifdef WAVE_PATCH
        ${fieldShader}
        uniform sampler2D surfaceDepth, surfaceNormal;
        uniform bool localSea;
      #endif
      #ifdef SHORE
        uniform bool foamEnabled;
        uniform float stylized;
        // Bubbles scatter light in every direction, so foam is matt, lit from
        // most of the sky and never fully dark on the side away from the sun.
        vec3 whitewater(vec3 colour,vec3 n,vec3 up,vec2 foam) {
          float sunlit=max(0.,(dot(n,sun)+.45)/1.45);
          float open=.5+.5*dot(n,up);
          vec3 lit=vec3(.31,.39,.44)*open*open+vec3(1.02,.93,.79)*sunlit;
          vec3 natural=sqrt(min(lit*.9,vec3(1.)));
          // Two flat tones: fresh churn is white, older foam and thread edges are tinted.
          vec3 graphic=mix(vec3(.63,.90,.94),vec3(1.),smoothstep(.46,.54,foam.x)*smoothstep(.27,.31,foam.y));
          vec3 aerated=mix(colour,vec3(.24,.62,.62),.55*foam.y*(1.-.6*stylized));
          return mix(aerated,mix(natural,graphic,stylized),foam.x*mix(.96,1.,stylized));
        }
      #endif

      vec3 water(vec3 background, vec3 v, float object) {
        // Solve a*t*t + 2*b*t + c. The product of the roots gives
        // the short distance accurately even a centimetre above a planet.
        float a = k * dot(v, v*vec3(1.,1.,axial));
        float b = (1.+k*h)*v.y;
        float c = h*(2.+k*h);
        float disc = b*b-a*c;
        float q = -b - (b < 0. ? -1. : 1.) * sqrt(max(disc,0.));
        float t0 = q == 0. ? 0. : c/q;
        float t1 = a == 0. ? INF : q/a;
        float t = disc < 0. ? INF : t0 > lens ? t0 : t1 > lens ? t1 : INF;
        float side = (a*lens+2.*b)*lens+c;
        vec2 gradient=vec2(0.);
        vec2 foam=vec2(0.);
        #ifdef WAVE_PATCH
          if(localSea) {
            #if !defined(SHORE) && !defined(DRY_VIEW)
              side=2.*(h+v.y*lens-lensHeight(v.xz*lens));
            #endif
            float depth=texture2D(surfaceDepth,screen).r;
            // Remove the analytic surface beneath the patch. A ray through
            // a trough may still meet the opposite wall of a habitat.
            float reach=length(v.xz);
            if(t*reach<66. && t<300.) t=(t1>t && t1*reach>=66.)?t1:INF;
            if(depth<1.) {
              float hit=length(vec3((screen*2.-1.)*extent,-1.))*clip.x/(1.-depth*(1.-clip.x/clip.y));
              if(hit<t) {
                t=hit;
                vec4 surface=texture2D(surfaceNormal,screen);
                gradient=(surface.rg-.5)/.42-k*hit*v.xz*vec2(1.,axial);
                foam=surface.ba;
              }
            }
          }
        #endif
        float line = side / (2.*lens);
        float fringe = max(fwidth(line), .0015);
        bool wet = side < 0.;
        if (!wet && (t >= INF || object < t)) return background;

        vec3 p = v*min(t, 4.e7);
        p.y += h;
        vec3 up = vec3(k*p.x, 1.+k*p.y, k*p.z*axial);
        float detail = 1.-smoothstep(40., 1350., t);
        #ifdef SHORE
          detail *= 1.-.7*stylized;
        #endif
        vec2 slope = vec2(0.);
        if (detail > 0.) {
          vec2 st = p.xz;
          vec2 r = mat2(.8,.6,-.6,.8)*st;
          slope = texture2D(slopes, st*.026 + time*vec2(.014,.023)).rg - .5;
          slope += .63*(texture2D(slopes, r*.110 + time*vec2(-.028,.031)).gr - .5);
          slope += .35*(texture2D(slopes, st*.41 + time*vec2(.019,.078)).rg - .5);
          slope *= detail * strength;
        }
        vec3 n = normalize(up + vec3(slope.x,0.,slope.y)*.73 + vec3(gradient.x,0.,gradient.y));
        float nv = clamp(abs(dot(n,v)),0.,1.);
        vec3 colour;
        if (wet) {
          float path = min(t,object);
          vec3 trans = exp(-vec3(.23,.095,.069)*path);
          float sky = smoothstep(.43,.73,nv);
          vec3 top = mix(shallows*.8, mix(background,vec3(.91,1.,1.),.62), sky);
          if (object < t) top = background;
          float beam = pow(max(0.,dot(v,sun)),16.);
          vec3 fog = mix(deep*.41,shallows,clamp(.31+.64*v.y+.4*beam,0.,1.));
          colour = mix(fog,top,trans);
        } else {
          float light = smoothstep(-.17,.62,dot(up,sun));
          float facing = max(0.,dot(reflect(v,n),sun));
          float glint = pow(facing, 360.)*.53 + pow(facing, 2200.)*1.7;
          // Broad colour variation stays in the body frame as the observer descends.
          vec2 uv = (p.xz + p.y*vec2(.29,.67));
          float variation = texture2D(slopes,uv*.00000013).r-.5;
          variation += texture2D(slopes,uv*.0000047).g-.5;
          variation += texture2D(slopes,uv*.00015).r-.5;
          float mixDepth = .28+.21*n.z+.25*n.x+variation*.61;
          vec3 body = mix(deep,shallows,clamp(mixDepth,.02,.89));
          #ifdef SHORE
            float tone = clamp(mixDepth+.55*gradient.y,0.,1.);
            vec3 paint = mix(vec3(.02,.36,.62),vec3(.16,.78,.82),(floor(tone*4.)+smoothstep(.42,.58,fract(tone*4.)))/4.);
            body = mix(body,paint,stylized);
          #endif
          float fresnel = .045 + .92*pow(1.-nv,4.);
          vec3 reflection = mix(haze,vec3(.22,.58,.91),clamp(reflect(v,n).y,0.,1.));
          float air = k>0. ? exp(-max(0.,h)*.000027) : 1.;
          float mist = (1.-exp(-t*.00008))*air*pow(1.-nv,2.);
          vec3 sea = mix(body, reflection, fresnel)*(.36+.64*light);
          sea += vec3(1.,.88,.63)*glint*light;
          sea = mix(sea, haze, .9*mist);
          if (k < 0.) {
            // Inner wall remains visible across the axis, even above the local horizon.
            float azimuth = atan(up.x,up.y);
            float bands = sin(azimuth*12.+p.z*.0008);
            float rings = smoothstep(.95,1.,cos(p.z*.005));
            float wall = smoothstep(.018,.32,-k*t);
            vec3 farSea = mix(deep,shallows,.52+.18*bands+variation*.58)*(.57+.43*light);
            farSea += .13*rings*vec3(.74,.95,1.);
            sea = mix(sea, mix(farSea,haze,smoothstep(2.,11.,-k*t)), wall);
          } else {
            float rim = pow(1.-nv,3.);
            sea = mix(sea,vec3(.33,.78,1.), (1.-air)*rim*.72);
          }
          vec3 through = exp(-vec3(.92,.41,.29)*max(0.,object-t));
          #ifdef WAVE_PATCH
            colour = mix(sea,background,through*(1.-fresnel*smoothstep(0.,.3,object-t)));
          #else
            colour = mix(sea,background,through*(1.-fresnel));
          #endif
          #ifdef SHORE
            if(foamEnabled && foam.x+foam.y>0.) colour=whitewater(colour,n,up,foam);
          #endif
        }
        float edge = 1.-smoothstep(fringe,fringe*2.+.011,abs(line));
        return mix(colour,vec3(.49,.92,.93),.67*edge);
      }

      void main() {
        vec3 original = sqrt(texture2D(image,screen).rgb);
        vec3 ray = vec3((screen*2.-1.)*extent,-1.);
        float d = texture2D(depthMap,screen).r;
        float distanceToObject = d>=1. ? INF : length(ray)*clip.x/(1.-d*(1.-clip.x/clip.y));
        vec3 v = basis * normalize(ray);
        gl_FragColor = vec4(enabled ? water(original,v,distanceToObject) : original,1.);
      }`,
  });
  material.addEventListener('dispose', () => { slopes.dispose(); threads?.dispose(); });
  return material;
}
