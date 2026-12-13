import { defineVideo } from "@daxur-studios/stop-motion-ui";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { rm, writeFile } from "node:fs/promises";
import { kokoroNarration } from "../../../../tools/kokoro-narration.mjs";
import { rate, voice } from "../capsule-kitty/voice.ts";

const url = pathToFileURL(
  resolve("artifacts/capsule-human/companions.html"),
).href;
const exec = promisify(execFile);
const narrator = kokoroNarration();
const segments = [
  { id: "stroll", narration: "Wherever Shaggy goes, little paws follow." },
  { id: "race", narration: "Uh oh. Somebody has the zoomies." },
  { id: "hello", narration: "A little wave. And a matching jump!" },
];
const calls = ["curious", "mischievous", "happy"];
const delays = [3760, 3560, 4100];
export default defineVideo({
  viewport: { width: 1080, height: 680 },
  captureFps: 30,
  pointer: { x: 1078, y: 678 },
  browser: { channel: "chrome", args: ["--use-angle=d3d11"] },
  segments,
  audioProvider: {
    ...narrator,
    id: "moon-buddies",
    options: { ...narrator.options, rate, calls, delays },
    async synthesize(request) {
      const { outputPath, signal, text } = request;
      const idx = segments.findIndex((s) => s.narration === text);
      const label = outputPath + ".wav",
        raw = outputPath + ".pcm";
      try {
        await narrator.synthesize({ ...request, outputPath: label });
        await writeFile(raw, Buffer.from(voice(calls[idx]).buffer));
        await exec(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-i",
            label,
            "-f",
            "f32le",
            "-ar",
            String(rate),
            "-i",
            raw,
            "-filter_complex",
            "[1:a]adelay=" +
              delays[idx] +
              ":all=1,volume=0.57[cat];[0:a][cat]amix=inputs=2:normalize=0",
            outputPath,
          ],
          { signal },
        );
        return outputPath;
      } finally {
        await Promise.all(
          [label, raw].map((path) => rm(path, { force: true })),
        );
      }
    },
  },
  async ready(page) {
    await page.goto(url + "?still");
    await page.evaluate(() => {
      document.getElementById("cast").click();
      document.getElementById("cast").click();
    });
  },
  async run({ page, video }) {
    for (const [i, { id }] of segments.entries())
      await video.segment(id, async () => {
        await page.evaluate((i) => {
          if (i === 1) document.getElementById("cast").click();
          document.querySelectorAll("nav button")[i].click();
          document.getElementById("play").click();
        }, i);
        // Leave room for recording overhead before autoplay changes scenes.
        await video.hold(5530);
        await page.evaluate(() => document.getElementById("play").click());
      });
  },
});
