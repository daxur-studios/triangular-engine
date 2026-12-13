import type { Emotion } from './reaction.ts';

export const rate = 24000;
type Voice = Exclude<Emotion,'neutral'>;
type Note = [start: number, duration: number, pitches: number[]];
const calls: Record<Voice, Note[]> = {
  excited: [[.035,.28,[430,560,756,660,545]], [.39,.44,[439,511,670,700,616,545,368]]],
  awe: [[.06,1.17,[350,367,422,547,533,514,499,440,360,287]]],
  angry: [[.025,1.23,[148,195,218,205,219,212,186,145,97]]],
  happy: [[.02,1.93,[116,130,125,113,110,126,128,112]], [.07,.48,[293,340,515,494,417,328]]],
  goofy: [[.29,.6,[315,360,440,456,368,242,201,189,258]]],
  scared: [[.018,.53,[513,856,1020,987,905,745,647,490,403]]],
  suspicious: [[.11,.34,[199,231,229,190]], [.61,.55,[211,212,233,322,415,468]]],
  smug: [[.04,1.37,[137,158,151,123,114,110]], [.27,.72,[419,487,455,385,304,293,240]]],
  curious: [[.07,.21,[328,378,365,342]], [.49,.5,[321,342,373,440,588,679,733]]],
  sad: [[.07,1.63,[521,597,585,544,532,501,497,448,420,349,320,253,231,217]]],
  mischievous: [[.4,.15,[326,523,378,269]], [.6,.15,[384,542,446,284]], [.79,.29,[454,555,520,359,280,223]]],
};

// A gliding, buzzing throat source through moving vocal resonances. The
// viewer and the film render exactly the same PCM, without recorded samples.
export function voice(emotion: Voice) {
  const notes = calls[emotion];
  const end = Math.max(...notes.map(([offset,d]) => offset+d));
  const samples = new Float32Array(Math.ceil(rate*end));
  let seed = 123;
  const noise = () => (seed = Math.imul(1664525,seed)+1013904223 | 0) / 2147483648;
  const tau = 2*Math.PI;
  const angry = emotion === 'angry';
  for (const [start,duration,pitches] of notes) {
    const purr = (emotion === 'happy' || emotion === 'smug') && duration > 1;
    const trill = purr ? 25 : angry ? 31 : emotion === 'excited' ? 29 : emotion === 'suspicious' ? 21 :
      emotion === 'curious' ? 27 : emotion === 'mischievous' ? 37 : 0;
    let cycle = 0, flutter = 0, breath = 0, rumble = 0;
    const filters = Array.from({length:3}, () => {
      let a = 0, b = 0;
      return (signal: number, centre: number, bandwidth: number) => {
        const r = Math.exp(-Math.PI*bandwidth/rate);
        const out = (1-r)*signal + 2*r*Math.cos(tau*centre/rate)*a-r*r*b;
        b = a;
        a = out;
        return out;
      };
    });
    for (let i=0;i<Math.floor(duration*rate);i++) {
      const t = i/rate, u = t/duration, index = Math.round(start*rate)+i;
      const x = u*(pitches.length-1), j = Math.floor(x);
      const pitch = pitches[j]+(pitches[j+1]-pitches[j])*(x-j);
      breath += .09*(noise()-breath);
      rumble += .048*(breath-rumble);
      flutter += trill*(1+.055*Math.sin(9*t)+.09*breath)/rate;
      const pulse = .5+.5*Math.sin(tau*flutter);
      const jitter = (angry ? .28 : .069)*breath + (emotion === 'sad' ? .039 : .012)*Math.sin(39*t);
      cycle += pitch*(1+jitter+(angry ? .13 : .015)*(pulse-.5))/rate;
      const f = cycle % 1;
      const reed = Math.sin(f*tau)*Math.exp(-(purr ? 4 : 8)*f);
      const buzz = .14*Math.sin(2*tau*f)+.095*Math.sin(3*tau*f)+.047*Math.sin(4*tau*f);
      const air = noise()*(angry ? .074 : purr ? .22 : .01);
      const source = reed+air+(angry||purr ? 0 : buzz);
      const open = Math.sin(Math.PI*Math.pow(u,1.45))**1.6;
      const low = purr ? 320 : angry ? 560 : 710;
      const high = emotion === 'suspicious' ? 245 : emotion === 'awe' ? 575 : emotion === 'goofy' ? 475 : 690;
      const nasal = filters[0](source,low+high*open*(purr ? .07 : 1),purr ? 200 : 270);
      const vowel = filters[1](source, (angry ? 1460 : 2880)-1620*u*u,320);
      const rasp = filters[2](source,4250-810*u,580);
      const amp = purr ? .27+.73*pulse*pulse : angry ? .62+.38*pulse :
        emotion === 'mischievous' ? .41+.59*pulse : emotion === 'curious' ? .66+.34*pulse : .92+.08*pulse;
      const attack = Math.min(1,t/(purr ? .16 : .044));
      const release = Math.min(1,(duration-t)/(duration*.29));
      const level = attack*release*amp*(.6+.4*open);
      const oral = (nasal+1.25*vowel+.9*rasp)*(.29+.71*open);
      samples[index] += level*(purr ? .22*nasal+.81*rumble+.033*Math.sin(4*tau*flutter) : oral+.83*reed*(1-open)+.14*reed);
    }
  }
  let max = .001;
  for (const s of samples) max = Math.max(max,Math.abs(s));
  return samples.map(s => .64*Math.tanh(1.4*s/max));
}

let context: AudioContext | undefined;
let current: AudioBufferSourceNode | undefined;
export function stopVoice() {
  current?.stop();
  current = undefined;
}

export function playVoice(emotion: Voice) {
  const ctx = context ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  const pcm = voice(emotion);
  const buffer = ctx.createBuffer(1,pcm.length,rate);
  buffer.copyToChannel(pcm,0);
  current = ctx.createBufferSource();
  current.buffer = buffer;
  current.connect(ctx.destination);
  current.start();
}
