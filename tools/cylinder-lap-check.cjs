const assert = require("node:assert/strict");
const loadFlight = require("./cylinder-node-flight.cjs");

// Keep the uninterrupted reference alive alongside a fresh flight loaded
// from the first tick at or beyond 180 degrees of travel.
function nodeLap({ core, Flight, ring }, scale) {
  const flight = new Flight(core, scale);
  const hashes = [];
  let checkpoint, resumed;
  try {
    flight.vehicle.assist = true;
    while (flight.steps < Math.ceil(55000 * Math.sqrt(scale))) {
      flight.advance(1 / 60);
      hashes.push(flight.hash);
      if (resumed) {
        resumed.advance(1 / 60);
      } else if (flight.vehicle.distance >= ring / 2) {
        assert.ok(flight.vehicle.assist && flight.vehicle.offDeck);
        checkpoint = JSON.stringify(flight.saveRover());
        resumed = Flight.restoreRover(core, JSON.parse(checkpoint));
        console.log(`Lap replay ${scale}x saved at step ${flight.steps}, ${checkpoint.length} bytes, ${flight.hash}`);
      }
      if (resumed) {
        assert.equal(resumed.steps, flight.steps);
        assert.equal(resumed.hash, hashes.at(-1), `Node ${scale}x restore at step ${flight.steps}`);
        assert.equal(resumed.vehicle.assist, flight.vehicle.assist);
      }
      if (!flight.vehicle.assist && Math.abs(flight.vehicle.speed) < 0.1) {
        assert.ok(resumed, "Missed halfway checkpoint");
        assert.deepEqual(resumed.saveRover(), flight.saveRover());
        return { hashes, checkpoint };
      }
    }
    throw Error(`Node ${scale}x did not finish the lap`);
  } finally {
    resumed?.dispose();
    flight.dispose();
  }
}

module.exports = async function checkLap(page, frame) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const set = (name, v) =>
    page.getByRole("slider", { name, exact: true }).fill(String(v));
  await click("Drive lap");
  await page.waitForFunction(() => lab.flight.vehicle.landed);
  await page.evaluate(() => {
    window.live = lab.flight.deck;
    while (lab.flight.steps < 2300) lab.flight.advance(1 / 60);
  });
  await frame("ramp");
  await set("Unfold", 500);
  await set("Seam", 180);
  await page.evaluate(() => {
    while (lab.flight.steps < 14500) lab.flight.advance(1 / 60);
  });
  await frame("coast");
  await set("Unfold", 1000);
  await set(
    "Seam",
    await page.evaluate(
      () =>
        Math.round(
          ((lab.flight.vehicle.station * 180) / (Math.PI * 3200)) * 10,
        ) / 10,
    ),
  );
  await frame("lap-cut");
  await page.keyboard.down("a");
  await page.waitForFunction(() => lab.flight.vehicle.forward.x > 0.04);
  await page.keyboard.up("a");
  await click("Brake");
  const result = await page.evaluate(() => {
    const v = lab.flight.vehicle;
    return {
      same: live === lab.flight.deck,
      manual: !v.assist,
      off: v.offDeck,
      contacts: v.contacts,
      losses: v.losses,
    };
  });
  console.log("Manual takeover", result);
  assert.deepEqual(result, {
    same: true,
    manual: true,
    off: true,
    contacts: 4,
    losses: 0,
  });
  if (process.argv.includes("--lap-live")) return;
  const node = await loadFlight();
  page.on("console", (message) => {
    if (message.text().startsWith("Lap replay ")) console.log(message.text());
  });
  for (const scale of [1, 10]) {
    console.log(`Lap replay ${scale}x in Node`);
    const { hashes, checkpoint } = nodeLap(node, scale);
    console.log(`Lap replay ${scale}x in Chrome, ${hashes.length} steps`);
    // One string avoids a Playwright protocol object for every step.
    const row = await page.evaluate(async ({ scale, trace, checkpoint }) => {
      const expected = trace.split("\n");
      const saved = JSON.parse(checkpoint);
      let resumed;
      const core = await lab.core;
      const Flight = lab.flight.constructor;
      const a = new Flight(core, scale),
        b = new Flight(core, scale);
      const v = a.vehicle,
        world = a.deck;
      v.assist = b.vehicle.assist = true;
      let cuts = 0,
        splits = 0,
        changes = 0,
        off = 0,
        last = 0,
        prev = 0,
        peak = 0,
        step = 0,
        low = Infinity,
        high = -Infinity;
      const radius = 3200,
        ring = 2 * Math.PI * radius;
      try {
        for (; step < expected.length; step++) {
          a.advance(1 / 60);
          b.advance(1 / 60);
          const moved = last !== v.ground.station;
          if (moved) changes++;
          last = v.ground.station;
          peak = Math.max(peak, Math.abs(v.distance - prev));
          prev = v.distance;
          if (v.offDeck) {
            off++;
            const h =
              radius - Math.hypot(v.centre.z, radius - a.dock.h - v.centre.y);
            low = Math.min(h, low);
            high = Math.max(h, high);
          }
          if (step % 60 === 0 || moved || !v.assist) {
            const flat = 1 - Math.abs(1 - (cuts % 40) / 20);
            const split = cuts % 4 === 0;
            const shift = split
              ? (a.dock.s + v.station + 1.5 * ring) % ring
              : (ring * (cuts % 73)) / 73;
            lab.roverView.update(v, a.dock, shift);
            if (lab.roverView.root.children[1].visible) splits++;
            else if (split) throw Error("Missed cut at " + step);
            lab.dockView.update(
              a.dock,
              flat,
              false,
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
            if (
              a.deck !== world ||
              world.vessels().ids !== 1 ||
              a.world.vessels().ids !== 2
            )
              throw Error("Vessel changed at " + step);
          }
          const fixed = b.hash;
          if (fixed !== expected[step])
            throw Error(
              `Lap ${scale}x step ${a.steps}, sector change ${changes}: Node ${expected[step]}, Chrome ${fixed}`,
            );
          if (a.hash !== fixed)
            throw Error(`Projection changed ${scale}x physics at step ${a.steps}`);
          if (resumed) {
            resumed.advance(1 / 60);
          } else if (a.steps === saved.steps) {
            if (prev < ring / 2 || prev > ring / 2 + 0.6)
              throw Error("Checkpoint outside the halfway crossing");
            if (JSON.stringify(b.saveRover()) !== checkpoint)
              throw Error(`Node and Chrome ${scale}x halfway saves differ`);
            resumed = Flight.restoreRover(core, saved);
          }
          if (resumed && (
            resumed.steps !== a.steps ||
            resumed.hash !== fixed ||
            resumed.vehicle.assist !== v.assist ||
            resumed.vehicle.contacts !== v.contacts ||
            resumed.vehicle.losses !== v.losses
          ))
            throw Error(`Chrome ${scale}x restore at step ${a.steps}: expected ${fixed}, got ${resumed.hash}`);
          if (moved && changes % 10 === 0)
            console.log(
              `Lap replay ${scale}x matched through change ${changes} at step ${a.steps}`,
            );
          if (!v.assist && Math.abs(v.speed) < 0.1) break;
        }
        if (v.assist || b.vehicle.assist)
          throw Error(`Chrome ${scale}x did not finish the lap`);
        if (!resumed || JSON.stringify(resumed.saveRover()) !== JSON.stringify(b.saveRover()))
          throw Error(`Chrome ${scale}x final saves differ after restore`);
        return {
          scale,
          steps: a.steps,
          savedAt: saved.steps,
          resumedSteps: a.steps - saved.steps,
          changes,
          off,
          peak,
          low,
          high,
          cuts,
          splits,
          losses: v.losses,
          gap: v.maxGap,
          angle: (v.distance * 360) / ring,
          docked: !v.offDeck,
          contacts: v.contacts,
          speed: v.speed,
          hash: a.hash,
        };
      } finally {
        resumed?.dispose();
        a.dispose();
        b.dispose();
      }
    }, { scale, trace: hashes.join("\n"), checkpoint });
    console.log("Lap", row);
    assert.equal(row.steps, hashes.length, "Stopping steps differ");
    assert.ok(
      row.angle >= 360 &&
        row.angle < 362 &&
        row.docked &&
        Math.abs(row.speed) < 0.1,
    );
    assert.ok(
      row.peak < 0.6 &&
        row.changes === 46 &&
        row.high - row.low > 300 &&
        row.off > 40000 &&
        row.splits > 150,
    );
    assert.equal(row.contacts, 4);
    assert.equal(row.losses, 0);
  }
};
