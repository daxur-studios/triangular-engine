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
      id: "start",
      caption: "01   /   Coast flight   ·   Large habitat",
      narration:
        "Coast flight takes the flexible trainer beyond the runway. The air rotates with the cylinder.",
    },
    { id: "launch", caption: "02   /   Takeoff", speed: 4 },
    {
      id: "turn",
      caption: "03   /   Assisted left turn",
      narration:
        "Watch the left wing dip. The wingtip jets help the pilot hold the turn as Ribcage accounts for the spin.",
    },
    {
      id: "edge",
      caption: "04   /   Leaving the runway",
      narration:
        "Look at the clearance in the top left. As the wheels pass the edge, the ground drops away hundreds of metres below.",
    },
    {
      id: "map",
      caption: "05   /   Same aircraft   ·   Moving cut",
      narration:
        "Open the map and move its seam through the wings. The same aircraft keeps flying on the curved wall.",
    },
    {
      id: "control",
      caption: "06   /   Manual right turn",
      narration:
        "Back inside, I can take control and turn right. The trainer still has help keeping its wings level when I release the key.",
    },
    {
      id: "drop",
      caption: "07   /   Separate test   ·   Engine off",
      narration:
        "Now a separate test. Drop the trainer onto the road from twenty four metres and watch the gear buckle.",
    },
    {
      id: "end",
      caption: "08   /   Inspect the damage",
      narration:
        "Ribcage counts the broken beams. The aircraft pauses after impact so we can inspect the damage.",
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
    await page.waitForFunction(() => lab.actorView.actor.step > 50);
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    const until = (fn) =>
      page.waitForFunction(fn, undefined, { timeout: 100000 });
    await video.segment("start", async () => {
      await click("Coast flight");
      await video.hold(2300);
    });
    await video.segment("launch", async () => {
      await until(() => lab.actorView.actor.z > 418);
    });
    await video.segment("turn", async () => {
      await until(() => lab.actorView.actor.z > 640);
    });
    await video.segment("edge", async () => {
      await until(() => lab.actorView.actor.clearance > 150);
      await video.hold(1800);
    });
    await video.segment("map", async () => {
      await click("Flat map");
      await until(() => lab.flat() === 1);
      await click("Cut here");
      await video.hold(1000);
      await click("Center here");
      await click("Cylinder");
      await until(() => lab.flat() === 0);
    });
    await video.segment("control", async () => {
      await click("Take control");
      await page.keyboard.down("d");
      await until(() => lab.actorView.actor.yaw < 32);
      await page.keyboard.up("d");
      await video.hold(1500);
      assert.ok(
        await page.evaluate(
          () =>
            lab.actorView.actor.ground.angle > 0 && !lab.actorView.actor.impact,
        ),
      );
    });
    await video.segment("drop", async () => {
      await video.hold(1200);
      await click("Gear drop");
      await until(() => lab.actorView.actor.broken > 0);
      await video.hold(2500);
    });
    await video.segment("end", async () => {
      await until(
        () => lab.actorView.actor.step - lab.actorView.actor.impact >= 150,
      );
      assert.ok(
        await page.evaluate(
          () => !lab.error() && lab.actorView.actor.sink < -10,
        ),
      );
      await video.hold(3200);
    });
  },
});
