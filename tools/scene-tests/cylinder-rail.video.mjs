import { defineVideo } from "@daxur-studios/stop-motion-ui";
import { kokoroNarration } from "../kokoro-narration.mjs";
import assert from "node:assert/strict";

export default defineVideo({
  baseURL: "http://triangular-demo.localhost:4200",
  viewport: { width: 1440, height: 960 },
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
  pointer: { x: 450, y: 560 },
  segments: [
    {
      id: "land",
      caption: "01    /    Touchdown on Dock 01",
      narration:
        "Watch the red shuttle drop onto the two rails. Ribcage detects four points of contact.",
    },
    {
      id: "move",
      caption: "02    /    Cross the map edge",
      narration:
        "Drive forward and unfold the cylinder. The camera follows the shuttle from one edge of the map to the other. Watch the contact count at the top left.",
    },
    {
      id: "map",
      caption: "03    /    Move the seam",
      narration:
        "Brake and pull back. The dock is split across the map. Slide the seam to bring both halves together.",
    },
    {
      id: "back",
      caption: "04    /    Keep the editing area intact",
      narration:
        "Center the dock for editing. The shuttle can reverse along the same track while the cylinder rolls back up.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast");
    await page.getByRole("button", { name: "Use rails" }).click();
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return (
        host &&
        (window.lab = window.ng?.getComponent(host))?.flight?.vehicle?.landed
      );
    });
    await page.addStyleTag({
      content:
        ".desk{margin-bottom:78px!important;zoom:0.78} .capture-controls{display:none!important}",
    });
    await page.getByRole("button", { name: "Dock", exact: true }).click();
    await page.waitForFunction(() => lab.mode() === "Dock");
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    await video.segment("land", async () => {
      await click("Land again");
      await page.waitForFunction(() => !lab.flight.vehicle.contacts);
      await page.waitForFunction(() => lab.flight.vehicle.contacts === 4);
      await video.hold(1800);
    });
    await video.segment("move", async () => {
      await click("Forward");
      await click("Flat map");
      await page.waitForFunction(
        () => lab.flat() === 1 && lab.flight.vehicle.centre.z > 80,
      );
      await click("Brake");
      await video.hold(1100);
    });
    await video.segment("map", async () => {
      await click("Overview");
      await video.hold(2100);
      const b = await page.getByRole("slider", { name: "Seam" }).boundingBox();
      const y = b.y + b.height / 2;
      await video.moveTo(b.x + 6, y);
      await page.mouse.down();
      await video.moveTo(b.x + b.width * 0.36, y);
      await page.mouse.up();
      assert.ok(await page.evaluate(() => lab.seam() > 90 && lab.seam() < 170));
      await video.hold(2300);
    });
    await video.segment("back", async () => {
      await click("Center dock");
      await video.hold(1200);
      await click("Reverse");
      await click("Cylinder");
      await page.waitForFunction(
        () => lab.flat() === 0 && lab.flight.vehicle.centre.z < -45,
      );
      await video.hold(1300);
      assert.ok(
        await page.evaluate(
          () => lab.flight.vehicle.contacts === 4 && !lab.flight.vehicle.losses,
        ),
      );
    });
  },
});
