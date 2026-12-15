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
  pointer: { x: 480, y: 560 },
  segments: [
    {
      id: "land",
      caption: "01    /    Free steering on Dock 01",
      narration:
        "The rover lands on four sprung wheels. The whole roof is driveable. Watch the tyre count at the top left.",
    },
    {
      id: "drive",
      caption: "02    /    Cross the seam at an angle",
      narration:
        "Steer a little to the left, then unfold the cylinder. The cut runs straight through the rover. The camera switches edges as we drive across.",
    },
    {
      id: "cut",
      caption: "03    /    Move the cut while turning",
      narration:
        "Keep driving and move the seam. Now there's a clear stretch of deck ahead. The wheels are still on the same spinning dock.",
    },
    {
      id: "close",
      caption: "04    /    Roll the habitat back up",
      narration:
        "Bring the cut back and close the cylinder. The same steering and suspension work in every view.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast");
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return (
        host &&
        (window.lab = window.ng?.getComponent(host))?.flight?.vehicle?.landed
      );
    });
    await page.addStyleTag({
      content:
        ".desk{margin-bottom:82px!important;zoom:.76} .capture-controls{display:none!important}",
    });
    await page.getByRole("button", { name: "Dock", exact: true }).click();
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    const drag = async (name, from, to) => {
      const r = await page
        .getByRole("slider", { name, exact: true })
        .boundingBox();
      const x = (f) => r.x + 6 + f * (r.width - 12);
      await video.moveTo(x(from), r.y + r.height / 2);
      await page.mouse.down();
      await video.moveTo(x(to), r.y + r.height / 2);
      await page.mouse.up();
    };
    await video.segment("land", async () => {
      await video.hold(900);
      await click("Land again");
      await page.waitForFunction(() => lab.flight.vehicle.contacts === 4);
      await video.hold(1400);
    });
    await video.segment("drive", async () => {
      await click("Forward");
      await drag("Steer", 0.5, 0.34);
      await click("Flat map");
      await page.waitForFunction(
        () => lab.flat() === 1 && lab.flight.vehicle.centre.z > 18,
      );
      await video.hold(700);
    });
    await video.segment("cut", async () => {
      await drag("Seam", 0, 0.32);
      await drag("Steer", 0.34, 0.84);
      assert.ok(
        await page.evaluate(() => lab.seam() > 90 && lab.steering() > 0.3),
      );
      await video.hold(2800);
    });
    await video.segment("close", async () => {
      await click("Cut at dock");
      await click("Cylinder");
      await page.waitForFunction(() => lab.flat() === 0);
      await click("Brake");
      await click("Straighten");
      await video.hold(1400);
      assert.ok(
        await page.evaluate(
          () => lab.flight.vehicle.contacts === 4 && !lab.flight.vehicle.losses,
        ),
      );
    });
  },
});
