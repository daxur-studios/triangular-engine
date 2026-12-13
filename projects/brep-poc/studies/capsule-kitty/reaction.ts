import { MathUtils } from 'three';
import type { Frame } from './walk.ts';

export const emotions = ['neutral', 'excited', 'awe', 'angry', 'happy', 'goofy'] as const;
export type Emotion = typeof emotions[number];
export type Reaction = { emotion: Emotion; seconds: number };

// Attack once on selection, then hold a living expression for portraits.
// Time is in real seconds so a slow walk still matches the voice.
export function expressionAt({emotion, seconds: t}: Reaction, side: number) {
  const rise = (a: number, b: number) => MathUtils.smoothstep(t,a,b);
  const pulse = (a: number, b: number, c: number) => rise(a,b)-rise(b,c);
  const face = {
    x: .52*side, y: .08, pupil: 1, sparkle: 0, ear: 0,
    grin: 0, round: 0, scowl: 0, blep: 0, joy: 0,
    lift: 0, tilt: 0, flick: 0,
  };
  const rest = {...face};
  switch (emotion) {
    case 'excited': {
      const hop = pulse(.03,.19,.36)+pulse(.37,.56,.81);
      face.x = .14*side;
      face.y = .09+.12*hop;
      face.pupil = 1.6+.19*hop;
      face.sparkle = .72;
      face.ear = -.54-.22*hop;
      face.grin = .64+.36*hop;
      face.lift = 11*hop+1.6*Math.sin(13*t);
      face.flick = .45*Math.sin(t*14);
      break;
    }
    case 'awe': {
      const inhale = rise(0,.44);
      face.x = -.1*side;
      face.y = .13+.15*inhale;
      face.pupil = 1.75+.65*inhale;
      face.sparkle = 1;
      face.ear = -.28;
      face.round = .59+.41*pulse(.08,.49,1.23);
      face.lift = 6*inhale;
      face.tilt = -.055*inhale;
      break;
    }
    case 'angry':
      face.scowl = .93+.07*Math.sin(11*t);
      face.x = -.21*side;
      face.y = -.18;
      face.ear = 2.45+.1*Math.sin(16*t+side);
      face.lift = -6;
      face.flick = .55*Math.sin(8*t);
      break;
    case 'happy':
      face.joy = 1;
      face.grin = .48+.12*Math.sin(5*t);
      face.ear = .48+.22*Math.sin(t*5+side);
      face.tilt = .075*Math.sin(3.5*t);
      face.flick = .25*Math.sin(4*t);
      break;
    case 'goofy':
      face.pupil = .68;
      face.x = side*(.43+.29*rise(.16,.85));
      face.y = side*(.1+.34*rise(.29,1.04));
      face.ear = side>0 ? 1.48 : -.26;
      face.blep = rise(.34,.57);
      face.tilt = .115*rise(.1,.86);
      break;
  }
  const amount = rise(0,emotion === 'awe' ? .38 : .135);
  for (const key of Object.keys(face) as (keyof typeof face)[]) {
    face[key] = MathUtils.lerp(rest[key],face[key],amount);
  }
  return face;
}

export function reactBody(frame: Frame, reaction: Reaction) {
  const { lift, tilt, flick } = expressionAt(reaction,1);
  frame.shift.y += lift;
  frame.pitch -= lift*.004;
  frame.roll += tilt;
  frame.tailYaw += flick;
}
