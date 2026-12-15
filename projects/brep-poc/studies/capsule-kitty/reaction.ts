import { MathUtils } from 'three';
import type { Frame } from './walk.ts';

export const emotions = [
  'neutral', 'excited', 'awe', 'angry', 'happy', 'goofy', 'scared', 'suspicious', 'smug',
  'curious', 'sad', 'mischievous',
] as const;
export type Emotion = typeof emotions[number];
export type Reaction = {
  emotion: Emotion;
  seconds: number;
  /** Signed idle weights. Positive haunches bows forward, negative squats. */
  haunches?: number;
  tailSweep?: number;
};

// Attack once on selection, then hold a living expression for portraits.
// Time is in real seconds so a slow walk still matches the voice.
export function expressionAt({emotion, seconds: t}: Reaction, side: number) {
  const rise = (a: number, b: number) => MathUtils.smoothstep(t,a,b);
  const pulse = (a: number, b: number, c: number) => rise(a,b)-rise(b,c);
  const face = {
    x: .52*side, y: .08, pupil: 1, sparkle: 0, ear: 0,
    grin: 0, round: 0, scowl: 0, blep: 0, joy: 0,
    upper: 0, lower: 0, slope: 0, alarm: 0, smirk: 0, pout: 0, tear: 0, fang: 0,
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
    case 'scared': {
      const flinch = pulse(0,.145,.43);
      const tremble = Math.sin(51*t)*(.23+.77*pulse(.13,.32,1.14));
      face.x = .07*side+.052*tremble;
      face.y = .13+.09*flinch;
      face.pupil = .61-.09*flinch;
      face.ear = 1.85+.26*flinch+.13*tremble;
      face.alarm = .72+.24*flinch+.04*tremble;
      face.lift = 13*flinch-4*rise(.19,.42);
      face.tilt = .033*tremble;
      face.flick = .19*tremble;
      break;
    }
    case 'suspicious': {
      // Both eyes follow the same target. The nearer ear listens first.
      const glance = rise(.04,.2)-2*rise(.57,.73);
      const squint = rise(.14,.5);
      face.x = .58*glance;
      face.y = -.09;
      face.upper = (side>0 ? 42 : 24)*squint;
      face.lower = (side>0 ? 17 : 11)*squint;
      face.ear = side>0 ? 1.14 : -.42+.47*pulse(.51,.63,.85);
      face.tilt = -.09*squint;
      face.lift = -5*squint;
      face.flick = -.32*pulse(.55,.78,1.32);
      break;
    }
    case 'smug': {
      const settle = rise(.02,.51);
      face.x = -.14;
      face.y = -.19;
      face.pupil = 1.22;
      face.upper = 42*settle;
      face.lower = 14*settle;
      face.joy = side>0 ? rise(.53,.72)-rise(.89,1.11) : 0;
      face.smirk = settle;
      face.ear = .34-.32*side;
      face.lift = 7*settle;
      face.tilt = .105*settle;
      face.flick = .23*Math.sin(3*t);
      break;
    }
    case 'curious': {
      // The eyes find the moving target just before the ears and body follow.
      const track = rise(.43,.65);
      const tip = rise(.54,.93);
      face.x = .39-.72*track;
      face.y = .1+.23*track;
      face.pupil = 1.43+.3*tip;
      face.sparkle = .56;
      face.ear = -.24+side*(.62-1.24*track)+.18*Math.sin(6*t+side);
      face.round = .38+.19*pulse(.48,.74,1.08);
      face.tilt = -.15*rise(.02,.3)+.39*tip;
      face.lift = 4+3*tip;
      face.flick = .33*pulse(.36,.68,1.4);
      break;
    }
    case 'sad': {
      const droop = rise(.04,.79);
      const quiver = Math.sin(33*t)*pulse(.36,.96,1.67);
      face.x = -.1*side;
      face.y = -.09+.14*droop;
      face.pupil = 1.71+.36*droop;
      face.sparkle = .9;
      face.upper = 24*droop;
      face.slope = -.55*droop;
      face.ear = 2.18*droop;
      face.pout = .84+.16*quiver;
      face.tear = rise(.54,1.19);
      face.lift = -10*droop;
      face.tilt = -.057*droop+.009*quiver;
      break;
    }
    case 'mischievous': {
      const plot = rise(.33,.79);
      const chatter = pulse(.41,.49,.57)+pulse(.61,.69,.77)+pulse(.8,.9,1.07);
      face.x = -.48+.82*rise(.25,.4)-.22*plot;
      face.y = .04;
      face.pupil = 1.19;
      face.upper = (side>0 ? 34 : 26)*plot;
      face.lower = 19*plot;
      face.slope = .37*plot;
      face.ear = -.31+(.54+.56*side)*plot;
      face.fang = .85*rise(.3,.75)+.15*chatter;
      face.lift = -7*plot+3*chatter;
      face.tilt = .085*plot;
      face.flick = .48*Math.sin(16*t)*(.24+.76*pulse(.2,.69,1.45));
      break;
    }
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
  const hips = MathUtils.clamp(reaction.haunches ?? 0,-1,1);
  frame.pitch += hips > 0 ? .23*hips : .14*hips;
  frame.shift.y += hips > 0 ? 6*hips : 21*hips;
  frame.tailPitch += .46*Math.abs(hips);
  frame.tailYaw += .98*MathUtils.clamp(reaction.tailSweep ?? 0,-1,1);
}
