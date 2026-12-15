import { defineVideo } from "@daxur-studios/stop-motion-ui";
import { kokoroNarration } from "../kokoro-narration.mjs";

export default defineVideo({
  baseURL: "http://triangular-demo.localhost:4200",
  viewport: { width: 1440, height: 900 },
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
  pointer: { x: 270, y: 670 },
  segments: [
    {
      id: "end",
      caption: "01    /    Inside the habitat",
      narration:
        "We are looking along a spinning cylinder, thirty two kilometres long. The camera turns with the coast.",
    },
    {
      id: "map",
      caption: "02    /    Unfold the coastline",
      narration:
        "Open the cylinder into a rectangle. Watch the striped towers stay on the shoreline as the walls straighten.",
    },
    {
      id: "pin",
      caption: "03    /    Choose a site",
      narration:
        "Click the map to move the gold survey pin. Its address is measured along the cylinder, and around the wall.",
    },
    {
      id: "close",
      caption: "04    /    Return to the same site",
      narration:
        "Fold the map back up. The survey pin follows the ground, and the habitat keeps spinning.",
    },
    {
      id: "bay",
      caption: "05    /    A moving reference",
      narration:
        "Down at the bay, the pink ball follows a throw calculated by Ribcage. Only the view changes when we unfold.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast");
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return host && window.ng?.getComponent(host)?.frames > 90;
    });
    await page.addStyleTag({
      content:
        ".desk {margin-bottom:76px!important;zoom:0.9} .capture-controls {display:none!important}",
    });
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    const settle = (target) =>
      page.waitForFunction(
        (v) =>
          window.ng
            .getComponent(document.querySelector("app-cylinder-coast"))
            .flat() === v,
        target,
      );
    await video.segment("end", async () => {
      await video.hold(5400);
    });
    await video.segment("map", async () => {
      await click("Flat map");
      await settle(1);
      await video.hold(1600);
    });
    await video.segment("pin", async () => {
      const old = await page.locator(".hint b").textContent();
      await click("Bay");
      await video.hold(850);
      await video.clickAt(804, 372);
      await page.waitForFunction(
        (text) => document.querySelector(".hint b").textContent !== text,
        old,
      );
      await video.hold(3000);
    });
    await video.segment("close", async () => {
      await click("Cylinder");
      await settle(0);
      await video.hold(1000);
    });
    await video.segment("bay", async () => {
      await video.hold(2200);
      await click("Flat map");
      await settle(1);
      await video.hold(1500);
    });
  },
});
