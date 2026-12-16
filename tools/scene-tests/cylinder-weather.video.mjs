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
  captureFps: 30,
  audioProvider: kokoroNarration(),
  pointer: { x: 1160, y: 540 },
  segments: [
    {
      id: "weather",
      caption: "01    /    Four cloud profiles",
      narration:
        "Look across the habitat. Some clouds rise in columns. Others stretch out or break into smaller patches. Their shadows follow the same shapes on the ground.",
    },
    {
      id: "start",
      caption: "02    /    Dock 01   ·   Normal speed",
      narration:
        "Let's drive all the way around with the forests, water, atmosphere and clouds switched on. Watch the tyre count on the left.",
    },
    {
      id: "coast",
      caption: "03    /    Down the ramp   ·   Up to 20× simulation",
      narration:
        "We're speeding up the trip. The simulation still checks all four wheels sixty times per simulated second.",
    },
    {
      id: "cut",
      caption: "04    /    Changing the cut   ·   Up to 20× simulation",
      narration:
        "Open the map and pull the seam through the rover. The edge moves across the road, but the wheels keep following the curved surface.",
    },
    {
      id: "map",
      caption: "05    /    Cloud shadows   ·   Up to 20× simulation",
      narration:
        "From above, you can see the separate cloud banks. Move the seam. The clouds and their shadows wrap around together without recalculating the lighting.",
    },
    {
      id: "home",
      caption: "06    /    Back to the cylinder   ·   Up to 20× simulation",
      narration:
        "Close the cylinder again. The rover is still driving. The road climbs back towards the dock we left at the start.",
    },
    {
      id: "stop",
      caption: "07    /    One full lap   ·   Normal speed",
      narration:
        "The rover has braked on the same dock. All four tyres stayed in contact after landing, through the seam changes and the complete lap.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast?grove");
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return (
        host &&
        (window.lab = window.ng?.getComponent(host))?.frames > 50 &&
        lab.flight?.vehicle?.landed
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
    const drag = async (from, to) => {
      const r = await page
        .getByRole("slider", { name: "Seam", exact: true })
        .boundingBox();
      const x = (f) => r.x + 6 + f * (r.width - 12);
      await video.moveTo(x(from), r.y + r.height / 2);
      await page.mouse.down();
      await video.moveTo(x(to), r.y + r.height / 2);
      await page.mouse.up();
    };
    const until = (distance) =>
      page.waitForFunction((d) => lab.flight.vehicle.distance > d, distance, {
        timeout: 90000,
      });
    await video.segment("weather", async () => {
      await click("Look up");
      await video.hold(2900);
      await click("Bay");
      await video.hold(2300);
    });
    await video.segment("start", async () => {
      await click("Drive lap");
      await page.waitForFunction(() => lab.flight.vehicle.landed);
      await video.hold(2400);
    });
    await video.segment("coast", async () => {
      await click("20× lap");
      await until(2850);
    });
    await video.segment("cut", async () => {
      await click("Flat map");
      await video.hold(550);
      await drag(0, 0.71);
      await page.waitForFunction(() => lab.flat() === 1);
      await video.hold(1000);
    });
    await video.segment("map", async () => {
      await click("Overview");
      await video.hold(700);
      await drag(0.71, 0.15);
      await until(11300);
    });
    await video.segment("home", async () => {
      await click("Cylinder");
      await page.waitForFunction(() => lab.flat() === 0);
      await click("Follow rover");
      await click("Cut at dock");
      await page.waitForFunction(() => !lab.assisted(), undefined, {
        timeout: 105000,
      });
    });
    await video.segment("stop", async () => {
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
            !v.losses &&
            lab.details() &&
            lab.air() &&
            lab.clouds() &&
            lab.models() &&
            lab.water() &&
            lab.coast.weather.volumes.every((v) => v.lightBakes === 1) &&
            !lab.error()
          );
        }),
      );
      await video.hold(1600);
    });
  },
});
