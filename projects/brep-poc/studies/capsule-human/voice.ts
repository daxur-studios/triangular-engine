import type { Mood } from './expressions.ts';

export const rate = 24000;
type Voiced = Exclude<Mood, 'Natural'>;

// A syllable glides between two vowel shapes. The short gaps give the
// chuckles and the double take their rhythm.
const vowels = {
  m: [320, 1080, 2370],
  oo: [410, 890, 2630],
  oh: [620, 1070, 2780],
  ah: [900, 1440, 2860],
  eh: [710, 2100, 3020],
  ee: [380, 2630, 3310],
};
type Vowel = keyof typeof vowels;
type Syllable = [
  start: number,
  duration: number,
  from: Vowel,
  to: Vowel,
  pitch: number[],
];
const calls: Record<Voiced, Syllable[]> = {
  Excited: [
    [0, 0.22, 'oo', 'ah', [280, 425, 510, 470]],
    [0.24, 0.39, 'eh', 'ee', [355, 550, 620, 540, 436]],
  ],
  Terrified: [
    [0, 0.11, 'eh', 'ah', [340, 505]],
    [0.14, 0.48, 'ah', 'ah', [520, 685, 633, 608, 485, 325]],
  ],
  Delighted: [
    [0, 0.19, 'ah', 'eh', [420, 480, 299]],
    [0.21, 0.18, 'ah', 'eh', [403, 448, 285]],
    [0.42, 0.27, 'ah', 'oh', [365, 384, 245, 210]],
  ],
  Clueless: [[0.13, 0.53, 'ah', 'oh', [201, 178, 183, 175, 242, 358]]],
  Angry: [
    [0, 0.32, 'm', 'oh', [144, 180, 198, 188]],
    [0.32, 0.17, 'ah', 'm', [233, 141, 110]],
  ],
  Suspicious: [
    [0.02, 0.16, 'm', 'm', [186, 170, 150]],
    [0.29, 0.39, 'm', 'oo', [167, 166, 196, 303, 360]],
  ],
  Sad: [
    [0, 0.13, 'eh', 'ee', [330, 390, 315]],
    [0.19, 0.76, 'eh', 'oo', [351, 385, 322, 275, 258, 214, 163]],
  ],
  Mischievous: [
    [0, 0.125, 'ee', 'ee', [306, 358, 247]],
    [0.175, 0.13, 'ee', 'ee', [337, 379, 261]],
    [0.35, 0.25, 'ee', 'ee', [382, 406, 299, 203]],
  ],
};

const tau = 2 * Math.PI;
// Parallel resonators colour the same voiced pulse and breath.
function resonance(width: number) {
  const r = Math.exp((-Math.PI * width) / rate);
  let last = 0,
    prev = 0;
  return (source: number, hz: number) => {
    const y =
      (1 - r) * source +
      2 * r * Math.cos((tau * hz) / rate) * last -
      r * r * prev;
    prev = last;
    last = y;
    return y;
  };
}

/** Render one wordless exclamation independently of the browser audio graph. */
export function voice(mood: Voiced, pitchScale = 1) {
  const notes = calls[mood];
  const duration = Math.max(...notes.map(([start, length]) => start + length));
  const samples = new Float32Array(Math.ceil(rate * duration));
  let seed = 71;
  const noise = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) | 0) / 2147483648;
  const rough = mood === 'Angry';
  const laugh = mood === 'Mischievous' || mood === 'Delighted';
  for (const [start, length, from, to, pitches] of notes) {
    const a = vowels[from],
      b = vowels[to];
    const low = resonance(145),
      mid = resonance(195),
      high = resonance(280);
    let phase = 0;
    for (let i = 0; i < Math.floor(rate * length); i++) {
      const t = i / rate,
        u = t / length;
      const x = u * (pitches.length - 1),
        j = Math.floor(x);
      const hz = pitches[j] + (pitches[j + 1] - pitches[j]) * (x - j);
      const tremble = Math.sin(tau * t * (rough ? 32 : 6.7));
      const depth = rough ? 0.075 : mood === 'Sad' ? 0.044 : 0.012;
      phase = (phase + (hz * pitchScale * (1 + depth * tremble)) / rate) % 1;
      const mix = 0.5 - 0.5 * Math.cos(Math.PI * u);
      const formant = (index: number) =>
        (a[index] + mix * (b[index] - a[index])) * Math.sqrt(pitchScale);
      const hum = (from === 'm' ? 1 - mix : 0) + (to === 'm' ? mix : 0);
      // A breathy H before the pitch comes in separates the laughs.
      const voiced = laugh ? Math.min(1, Math.max(0, (t - 0.019) / 0.021)) : 1;
      const air =
        noise() *
        (0.014 +
          0.14 * Math.exp(-t * 46) +
          (rough ? 0.045 : 0) +
          (1 - voiced) * 0.235);
      const pulse = Math.sin(tau * phase) * Math.exp(-6 * phase) * voiced;
      const source = pulse + air;
      const tone =
        low(source, formant(0)) +
        (1 - 0.91 * hum) *
          (1.55 * mid(source, formant(1)) + high(source, formant(2)));
      const attack = Math.min(1, t / 0.025);
      const release = Math.min(
        1,
        (length - t) / Math.min(length * 0.39, 0.125),
      );
      const gain = attack * release * (rough ? 0.82 + 0.18 * tremble : 1);
      samples[Math.round(rate * start) + i] =
        gain * (tone + voiced * (0.12 + 0.14 * hum) * Math.sin(tau * phase));
    }
  }
  let peak = 0.001;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return samples.map((s) => 0.5 * Math.tanh((1.55 * s) / peak));
}

/** Mouth scale on the syllable clock. Ease back to the held expression at the end. */
export function articulation(mood: Voiced, time: number) {
  const notes = calls[mood];
  const [start, length] = notes[notes.length - 1];
  const weight = Math.max(
    0,
    Math.min(1, time / 0.045, (start + length - time) / 0.075),
  );
  if (!weight) return 1;
  for (const [at, duration] of notes) {
    if (time < at || time > at + duration) continue;
    const u = (time - at) / duration;
    return 1 + weight * (0.48 * Math.sin(Math.PI * u) - 0.38);
  }
  return 1 - 0.38 * weight;
}

/** One channel per preview. Use a short fade when replacing a call mid-syllable. */
export function speaker() {
  let context: AudioContext | undefined;
  let current:
    | {
        source: AudioBufferSourceNode;
        gain: GainNode;
        mood: Voiced;
        start: number;
      }
    | undefined;
  function stop() {
    if (!context || !current) return;
    const end = context.currentTime + 0.012;
    current.gain.gain.setValueAtTime(1, context.currentTime);
    current.gain.gain.linearRampToValueAtTime(0, end);
    current.source.stop(end);
    current = undefined;
  }
  return {
    stop,
    jaw() {
      return current && context
        ? articulation(current.mood, context.currentTime - current.start)
        : 1;
    },
    play(mood: Mood, pitchScale: number) {
      stop();
      if (mood === 'Natural') return;
      const ctx = (context ??= new AudioContext());
      if (ctx.state === 'suspended') void ctx.resume();
      const pcm = voice(mood, pitchScale);
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const buffer = ctx.createBuffer(1, pcm.length, rate);
      buffer.copyToChannel(pcm, 0);
      source.buffer = buffer;
      source.connect(gain).connect(ctx.destination);
      current = { source, gain, mood, start: ctx.currentTime };
      source.onended = () => {
        if (current?.source === source) current = undefined;
        source.disconnect();
        gain.disconnect();
      };
      source.start();
    },
  };
}
