import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { settings, shot, url } from './video-setup.mjs';
import { voice, rate } from './voice.ts';
import { emotions } from './reaction.ts';

const exec = promisify(execFile);
const delay = 1450;
const cast = {
  excited: { fur:'#f0b589', girth:10, muzzle:false, tux:false, gear:false },
  awe: { fur:'#302d31', girth:10, muzzle:true, tux:true, gear:true },
  angry: { fur:'#a95737', girth:14, muzzle:false, tux:false, gear:false },
  happy: { fur:'#8090a5', girth:13, muzzle:true, tux:true, gear:false },
  goofy: { fur:'#f0b589', girth:10, muzzle:false, tux:false, gear:false },
  scared: { fur:'#302d31', girth:10, muzzle:true, tux:true, gear:true },
  suspicious: { fur:'#8090a5', girth:12, muzzle:false, tux:true, gear:false },
  smug: { fur:'#f0b589', girth:10, muzzle:false, tux:false, gear:false },
  curious: { fur:'#f0b589', girth:10, muzzle:false, tux:false, gear:false },
  sad: { fur:'#8090a5', girth:12, muzzle:true, tux:true, gear:false },
  mischievous: { fur:'#302d31', girth:10, muzzle:true, tux:true, gear:true },
};
const reels = {
  attitude: ['scared','suspicious','smug'],
  personality: ['curious','sad','mischievous'],
};
const selection = reels[process.env.KITTY_REEL] ?? emotions.slice(1);
const segments = selection.map(id => ({id,narration:id[0].toUpperCase()+id.slice(1)+'.'}));
const calls = segments.map(({id}) => Buffer.from(voice(id).buffer));

// Stop Motion UI records narration separately from the page. Mix the
// viewer's PCM after each spoken label at the same cue used for playback.
const narrator = settings.audioProvider;
const version = calls.reduce((hash,call) => hash.update(call),createHash('sha256')).digest('hex');
export default defineVideo({
  ...settings, segments,
  audioProvider: {
    ...narrator, id: 'kitty-and-kokoro', version,
    options: {...narrator.options,delay,rate},
    async synthesize(request) {
      const {text,outputPath,signal} = request;
      const label = outputPath+'.label.wav';
      const raw = outputPath+'.pcm';
      try {
        await narrator.synthesize({...request,outputPath:label});
        await writeFile(raw,calls[segments.findIndex(s => s.narration === text)]);
        await exec('ffmpeg',['-y','-loglevel','error','-i',label,'-f','f32le','-ar',String(rate),'-i',raw,
          '-filter_complex','[1:a]adelay='+delay+':all=1,volume=0.66[cat];[0:a][cat]amix=inputs=2:normalize=0',
          outputPath],{signal});
        return outputPath;
      } finally {
        await Promise.all([raw,label].map(path => rm(path,{force:true})));
      }
    }
  },
  async ready(page) {
    await page.goto(url+'?still');
    // The mix already contains the calls. Avoid opening an audio device during capture.
    await shot(page,cast[selection[0]],'sound','idle','face');
    await page.waitForFunction(() => document.getElementById('phase').valueAsNumber>30);
  },
  async run({page,video}) {
    for (const [index,{id}] of segments.entries()) {
      await video.segment(id, async () => {
        await video.hold(delay);
        await page.evaluate(id => document.getElementById(id).click(),id);
        await video.hold(['happy','goofy','suspicious','smug',...reels.personality].includes(id) ? 2460 : 1790);
        // Finish the next mesh before its narration clock starts.
        const next = segments[index+1];
        if (next) await shot(page,cast[next.id],'neutral','face');
      });
    }
  }
});
