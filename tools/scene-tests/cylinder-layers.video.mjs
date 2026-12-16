import { defineVideo } from "@daxur-studios/stop-motion-ui";
import { kokoroNarration } from "../kokoro-narration.mjs";
import assert from "node:assert/strict";

export default defineVideo({
  baseURL: "http://triangular-demo.localhost:4200",
  viewport: { width: 1600, height: 960 },
  browser: {
    channel: "chrome",
    args: [
      "--use-angle=d3d11",
      "--enable-unsafe-webgpu",
      "--ignore-gpu-blocklist",
    ],
  },
  audioProvider: kokoroNarration(),
  captureFps: 30,
  pointer: { x: 1130, y: 620 },
  segments: [
    {
      id: "trees",
      caption: "01    /    One forest at two distances",
      narration:
        "Watch the trees beside the beach. Switch to paint only, and you see the same trees drawn directly onto the ground. This is how the far wall looks.",
    },
    {
      id: "sky",
      caption: "02    /    Across the habitat",
      narration:
        "Look up. The villages above us are on the opposite wall. The clouds in between have volume. Switch them off, and their shadows disappear too.",
    },
    {
      id: "air",
      caption: "03    /    Daylight through the opening",
      narration:
        "As the cylinder opens, the far wall rolls away. The sky comes into view. The clouds keep the same lighting throughout the bend.",
    },
    {
      id: "shore",
      caption: "04    /    The same shore on the map",
      narration:
        "Back at the grove, the trees still stand above their footprints. The shallows use the planet's water shader. You can compare that with the original painted coast.",
    },
    {
      id: "cut",
      caption: "05    /    Move the seam",
      narration:
        "Zoom out to the whole map. Now every tree is painted. Move the cut across the land and clouds, then roll the habitat closed.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast?grove");
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return (
        host &&
        (window.lab = window.ng?.getComponent(host))?.frames > 40 &&
        lab.coast.woods.submitted
      );
    });
    await page.addStyleTag({
      content:
        ".desk{margin-bottom:86px!important;zoom:.78} .capture-controls{display:none!important}",
    });
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    await video.segment("trees", async () => {
      await video.hold(2000);
      await click("Trees · Auto LOD");
      await video.hold(3300);
      await click("Trees · Paint only");
      await video.hold(1300);
    });
    await video.segment("sky", async () => {
      await click("Look up");
      await video.hold(3500);
      await click("Clouds");
      await video.hold(1800);
      await click("Clouds");
    });
    await video.segment("air", async () => {
      await click("Flat map");
      await page.waitForFunction(() => lab.flat() === 1);
      await video.hold(1300);
    });
    await video.segment("shore", async () => {
      await click("Grove");
      await video.hold(2500);
      await click("Planet layers");
      await video.hold(1800);
      await click("Bare coast");
      await video.hold(1100);
    });
    await video.segment("cut", async () => {
      await click("Overview");
      await page.waitForFunction(() => !lab.coast.woods.submitted);
      await video.hold(1200);
      const r = await page
        .getByRole("slider", { name: "Seam", exact: true })
        .boundingBox();
      await video.moveTo(r.x + 6, r.y + r.height / 2);
      await page.mouse.down();
      await video.moveTo(r.x + r.width * 0.63, r.y + r.height / 2);
      await page.mouse.up();
      await video.hold(1100);
      await click("Cylinder");
      await page.waitForFunction(() => lab.flat() === 0);
      assert.ok(
        await page.evaluate(
          () =>
            lab.seam() > 180 &&
            lab.coast.weather.volume.lightBakes === 1 &&
            !lab.error(),
        ),
      );
      await video.hold(1100);
    });
  },
});
