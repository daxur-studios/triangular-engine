const assert = require("node:assert/strict");

// Replay the same inputs through the installed package in Node and the actual
// Angular page in Chrome. Two browser worlds alone miss host math differences.
async function nodeReplays() {
  const { build } = require("esbuild");
  const path = require("node:path");
  const { readFileSync } = require("node:fs");
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Flight } from "./flight";
                 export { Core } from "@daxur-studios/ribcage";`,
      resolveDir: path.resolve(__dirname, "../projects/demo-app/src/app/pages/cylinder-coast"),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const url = Buffer.from(outputFiles[0].contents).toString("base64");
  const { Core, Flight } = await import("data:text/javascript;base64," + url);
  const core = await Core.load(
    readFileSync(require.resolve("@daxur-studios/ribcage/beam_core.wasm")),
  );
  return [1, 10].map((scale) => {
    const flight = new Flight(core, scale);
    const steps = [];
    try {
      for (let i = 0; i < Math.ceil(2250 * Math.sqrt(scale)); i++) {
        const t = i / Math.sqrt(scale);
        const drive = t < 155 ? 0 : t < 1800 ? 1 : -1;
        const steer = t < 350 ? 0 : t < 1700 ? 1 : -0.55;
        const move = i === 1250 ? { x: 1200, s: 450, h: 320 } : null;
        flight.vehicle.drive = drive;
        flight.vehicle.steer = steer;
        if (move) flight.moveDock(move);
        flight.advance(1 / 60);
        steps.push({ drive, steer, move, hash: flight.hash });
      }
      return { scale, steps };
    } finally {
      flight.dispose();
    }
  });
}

module.exports = async function checkRover(page, frame) {
  const press = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const set = (name, value) =>
    page.getByRole("slider", { name, exact: true }).fill(String(value));
  await press("Land again");
  await page.evaluate(() => {
    window.held = lab.flight;
    window.rover = held.vehicle;
    window.deck = held.deck;
    window.startSpin = held.spin;
    if (rover.contacts !== 0) throw Error("Missing drop");
  });
  await page.waitForFunction(() => rover.contacts === 4);
  await frame("landed");
  await page.keyboard.down("w");
  await page.keyboard.down("a");
  await page.waitForFunction(() => rover.forward.x > 0.59);
  await page.keyboard.up("a");
  await press("Flat map");
  await set("Seam", 12);
  await set("Seam", 0);
  await page.waitForFunction(() => rover.centre.z > -8);
  await frame("edge");
  await page.waitForFunction(() => rover.centre.z > 18);
  await page.keyboard.up("w");
  await frame("across");
  await page.waitForFunction(() => Math.abs(rover.speed) < 0.1);
  await press("Reverse");
  await set("Steer", 32);
  await press("Cylinder");
  await set("Seam", 2);
  await set("Seam", 0.1);
  await page.waitForFunction(() => rover.centre.z < -12);
  await press("Brake");
  await press("Straighten");
  await press("Center dock");
  await frame("return");
  console.log(
    "Live",
    await page.evaluate(() => {
      if (
        lab.flight !== held ||
        rover !== held.vehicle ||
        held.deck !== deck ||
        held.spin <= startSpin ||
        rover.contacts !== 4 ||
        rover.losses
      )
        throw Error(
          "World or tyres changed: " + rover.losses + " missed steps",
        );
      return {
        x: rover.centre.x,
        z: rover.centre.z,
        gap: rover.maxGap,
        steps: held.steps,
      };
    }),
  );
  const rows = await page.evaluate(async (replays) => {
    const core = await lab.core,
      Flight = held.constructor,
      rows = [];
    for (const { scale, steps } of replays) {
      const a = new Flight(core, scale),
        b = new Flight(core, scale);
      const v = a.vehicle,
        world = a.deck;
      try {
        const ground = (x, z) =>
          core.groundSample(world.host, x * scale, 0, z * scale).height;
        for (let x = -660; x <= 660; x += 15)
          for (let z = -480; z <= 480; z += 15)
            if (ground(x, z) !== 0) throw Error("Missing deck");
        if (
          ground(-690, 0) >= 0 ||
          ground(0, 510) >= 0 ||
          ground(690, 0) >= 0 ||
          ground(0, -510) >= 0
        )
          throw Error("Infinite roof");
        let last = v.centre.z,
          lifts = 0,
          cuts = 0,
          touch = 0,
          peakX = 0,
          angles = [],
          split = 0;
        for (const [i, { drive, steer, move, hash }] of steps.entries()) {
          for (const f of [a, b]) {
            f.vehicle.drive = drive;
            f.vehicle.steer = steer;
            if (move) f.moveDock(move);
            f.advance(1 / 60);
          }
          if (b.hash !== hash)
            throw Error(
              `Rover ${scale}x step ${i + 1}: Node ${hash}, Chrome ${b.hash}`,
            );
          if (v.contacts === 4 && !touch) touch = i;
          if (touch && v.contacts !== 4) lifts++;
          if (i % 10 === 0) {
            const flat = 1 - Math.abs(1 - (i % 420) / 210);
            const shift =
              i % 40 === 0
                ? a.dock.s +
                  Math.PI * 3200 +
                  3200 * Math.atan2(v.centre.z, 3200 - a.dock.h - v.centre.y)
                : ((i % 720) / 720) * Math.PI * 6400;
            lab.roverView.update(v, a.dock, shift);
            if (lab.roverView.root.children[1].visible) split++;
            else if (i % 40 === 0)
              throw Error("Rover missing from opposite edge");
            lab.dockView.update(
              a.dock,
              flat,
              true,
              shift,
              lab.dockView.sections,
            );
            lab.coast.update(
              lab.engine.camera,
              1080,
              flat,
              a.address(),
              false,
              shift,
            );
            cuts++;
          }
          if (a.hash !== b.hash)
            throw Error("Projection affected state at " + i);
          if (
            world !== a.deck ||
            world.vessels().ids !== 1 ||
            a.world.vessels().ids !== 2
          )
            throw Error("Topology changed");
          if (Math.sign(v.centre.z) !== Math.sign(last))
            angles.push((Math.atan2(v.forward.z, v.forward.x) * 180) / Math.PI);
          last = v.centre.z;
          peakX = Math.max(peakX, Math.abs(v.centre.x));
        }
        rows.push({
          scale,
          touch,
          angles,
          peakX,
          cuts,
          split,
          lifts,
          gap: v.maxGap,
          hash: a.hash,
        });
      } finally {
        a.dispose();
        b.dispose();
      }
    }
    return rows;
  }, await nodeReplays());
  console.log(rows);
  for (const r of rows) {
    assert.ok(
      r.touch > 0 &&
        r.angles[0] > 20 &&
        r.angles[1] < -20 &&
        r.peakX > 400 &&
        r.split > 20,
    );
    assert.equal(r.lifts, 0);
    assert.ok(r.gap < 0.015 * r.scale);
  }
};
