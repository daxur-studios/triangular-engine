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
      id: "depart",
      caption: "01    /    Start on Dock 01",
      narration:
        "Drive lap puts the rover on the dock. It steers using the same wheels and motors you control by hand.",
    },
    {
      id: "descent",
      caption: "02    /    Down the ramp   ·   up to 20× simulation",
      narration:
        "Speed up the simulation. Watch the orange edge drop behind us. The ramp leads down to the coast, and the tyre count stays at four.",
    },
    {
      id: "map",
      caption: "03    /    Unfold on the move   ·   up to 20× simulation",
      narration:
        "Open the map and move the seam through the rover. The camera switches sides of the cut. The wheels keep rolling on the curved ground.",
    },
    {
      id: "return",
      caption: "04    /    Climbing home   ·   up to 20× simulation",
      narration:
        "Close the map. The route crosses the water on raised ground and climbs the far side of the dock. Watch the angle at the top left as we come around.",
    },
    {
      id: "park",
      caption: "05    /    One full turn   ·   normal speed",
      narration:
        "Three hundred and sixty degrees. The rover brakes on the same dock. You can take over with the steering keys anywhere along the way.",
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
    await video.segment("depart", async () => {
      await click("Drive lap");
      await page.waitForFunction(() => lab.flight.vehicle.landed);
      await video.hold(1800);
    });
    await video.segment("descent", async () => {
      await click("20× lap");
      await page.waitForFunction(() => lab.flight.vehicle.distance > 2700);
    });
    await video.segment("map", async () => {
      await click("Flat map");
      await page.waitForFunction(() => lab.flat() === 1);
      await drag("Seam", 0, 0.7);
      await video.hold(1400);
      await click("Overview");
      await page.waitForFunction(
        () => lab.flight.vehicle.distance > 10900,
        undefined,
        { timeout: 60000 },
      );
    });
    await video.segment("return", async () => {
      await click("Cylinder");
      await page.waitForFunction(() => lab.flat() === 0);
      await video.hold(900);
      await click("Follow rover");
      await click("Cut at dock");
      await page.waitForFunction(() => !lab.assisted(), undefined, {
        timeout: 75000,
      });
    });
    await video.segment("park", async () => {
      await page.waitForFunction(
        () => Math.abs(lab.flight.vehicle.speed) < 0.15,
      );
      assert.ok(
        await page.evaluate(() => {
          const v = lab.flight.vehicle;
          return (
            v.distance >= 6400 * Math.PI &&
            !v.offDeck &&
            v.contacts === 4 &&
            !v.losses
          );
        }),
      );
      await video.hold(900);
    });
  },
});
