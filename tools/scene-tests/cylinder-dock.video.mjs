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
  pointer: { x: 370, y: 540 },
  segments: [
    {
      id: "pick",
      caption: "01    /    Move the dock on the wall",
      narration:
        "This dock sits across the map cut. Drag the roof to move the whole building.",
    },
    {
      id: "open",
      caption: "02    /    Follow the cut",
      narration:
        "Open the spinning habitat. Look for the two halves at the top and bottom of the map.",
    },
    {
      id: "edges",
      caption: "03    /    Either edge moves both halves",
      narration:
        "Pull the top half to the right. Both halves move. Now pull the bottom half back.",
    },
    {
      id: "close",
      caption: "04    /    One connected frame",
      narration:
        "Fold the wall back together. Ribcage kept one building, with eight corners and eighteen beams, the entire time.",
    },
  ],
  async ready(page) {
    await page.goto("/cylinder-coast");
    await page.waitForFunction(() => {
      const host = document.querySelector("app-cylinder-coast");
      return host && (window.lab = window.ng?.getComponent(host))?.frames > 80;
    });
    await page.addStyleTag({
      content:
        ".desk{margin-bottom:88px!important;zoom:0.82;transform:translateX(-500px)} .capture-controls{display:none!important}",
    });
    await page.getByRole("button", { name: "Dock", exact: true }).click();
    await page.waitForFunction(
      () => lab.mode() === "Dock" && lab.coast.fine > 0,
    );
  },
  async run({ page, video }) {
    const click = (name) =>
      video.click(page.getByRole("button", { name, exact: true }));
    const settle = (f) =>
      page.waitForFunction((value) => lab.dockView.flat === value, f);
    async function drag(side, dx, dy) {
      const [x, y, old] = await page.evaluate((side) => {
        const p = lab.flight.dock,
          v = lab.coast.pin.position.clone();
        if (side) v.set(p.x, p.h + 226, side * (Math.PI * 3200 - 225));
        else v.set(0, 6400 - p.h - 235, 0);
        v.project(lab.engine.camera);
        return [720 * (1 + v.x), 480 * (1 - v.y), p.x];
      }, side);
      await video.moveTo(x, y);
      await page.mouse.down();
      assert.ok(await page.evaluate(() => !!lab.grab));
      await video.hold(420);
      await video.moveTo(x + dx, y + dy);
      await page.mouse.up();
      assert.ok(
        await page.evaluate(
          (old) => lab.selected() && Math.abs(lab.flight.dock.x - old) > 40,
          old,
        ),
      );
    }
    await video.segment("pick", async () => {
      await video.hold(1700);
      await drag(0, 115, 38);
      await video.hold(2100);
    });
    await video.segment("open", async () => {
      await click("Overview");
      await video.hold(670);
      await click("Flat map");
      await settle(1);
      await video.hold(1300);
    });
    await video.segment("edges", async () => {
      await drag(-1, 105, 0);
      await video.hold(1080);
      await drag(1, -95, 0);
      await video.hold(1050);
    });
    await video.segment("close", async () => {
      await click("Dock");
      await video.hold(660);
      await click("Cylinder");
      await settle(0);
      await video.hold(1950);
    });
  },
});
