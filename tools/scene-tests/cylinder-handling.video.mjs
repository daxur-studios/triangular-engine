import { defineVideo } from "@daxur-studios/stop-motion-ui";
import { kokoroNarration } from "../kokoro-narration.mjs";
import assert from "node:assert/strict";

export default defineVideo({
  baseURL: process.env.CYLINDER_URL || "http://triangular-demo.localhost:4200",
  viewport: { width: 1600, height: 960 },
  browser: {
    channel: "chrome",
    args: [
      "--use-angle=d3d11",
      "--enable-unsafe-webgpu",
      "--ignore-gpu-blocklist",
    ],
  },
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1190, y: 465 },
  segments: [
    {
      id: "manual",
      caption: "01   /   Take control   ·   Full power selected",
      narration: "I take control during takeoff. Watch the wings flex as the wheels lift off.",
    },
    {
      id: "right",
      caption: "02   /   Hold D   ·   Turn right",
      narration: "I hold D for three seconds.",
    },
    {
      id: "release",
      caption: "03   /   Keys released",
      narration: "I let go. The wings level out. The engine eases back near forty metres per second.",
    },
    {
      id: "left",
      caption: "04   /   Hold A   ·   Turn left",
      narration: "Now a left turn.",
    },
    {
      id: "steady",
      caption: "05   /   Hands off   ·   Watch the wingtips",
      narration: "The tips still bend upward. The plane holds its new heading without swinging back across the horizon.",
    },
  ],
  async ready(page) {
    await page.routeWebSocket(/.*/, () => {});
    await page.goto("/cylinder-coast?hull");
    await page.waitForFunction(() => {
      const el = document.querySelector("app-cylinder-coast");
      return el && (window.lab = window.ng?.getComponent(el))?.frames > 60;
    });
    await page.addStyleTag({
      content:
        ".desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}",
    });
    await page.getByRole("button", { name: "Fly plane", exact: true }).click();
    await page.waitForFunction(() => lab.actorView.actor.step > 485);
    await page.evaluate(() => (lab.zoom = 0.71));
  },
  async run({ page, video }) {
    const waitSteps = async (count) => {
      const target = await page.evaluate((n) => lab.actorView.actor.step + n, count);
      await page.waitForFunction((t) => lab.actorView.actor.step >= t, target);
    };
    const turn = async (key, sign) => {
      await page.keyboard.down(key);
      await waitSteps(180);
      await page.keyboard.up(key);
      assert.ok(await page.evaluate((s) => lab.actorView.actor.bank * s > 9, sign));
    };
    const settle = async () => {
      await waitSteps(360);
      assert.ok(await page.evaluate(() => {
        const a = lab.actorView.actor;
        return !lab.error() && !a.auto && a.throttle === 1 && lab.limitedPower() !== null &&
          a.horizontal < 42 && !a.impact && Math.abs(a.bank) < 3 && Math.abs(a.yaw - a.heading) < 0.5;
      }));
    };
    await video.segment("manual", async () => {
      await video.click(page.getByRole("button", { name: "Take control", exact: true }));
      await page.waitForFunction(() => lab.actorView.actor.step >= 1020);
    });
    await video.segment("right", () => turn("d", -1));
    await video.segment("release", settle);
    await video.segment("left", () => turn("a", 1));
    await video.segment("steady", settle);
  },
});
