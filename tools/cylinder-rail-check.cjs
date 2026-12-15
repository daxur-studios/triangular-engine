const assert = require("node:assert/strict");

module.exports = async function checkRail(page, frame) {
  const press = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const set = async (name, value) => {
    await page.getByRole("slider", { name, exact: true }).fill(String(value));
    await page.waitForFunction(
      ([name, value]) =>
        name === "Seam" ? lab.seam() === value : lab.flat() === value / 1000,
      [name, value],
    );
  };
  await press("Land again");
  await page.evaluate(() => {
    window.held = lab.flight;
    window.dock = held.dock;
    window.pin = lab.coast.anchor;
    window.spin = held.spin;
    if (held.vehicle.contacts !== 0) throw Error("Did not start airborne");
  });
  await frame("air");
  await page.waitForFunction(() => held.vehicle.contacts === 4);
  await frame("touch");
  await press("Flat map");
  await press("Forward");
  await page.waitForFunction(
    () => lab.flat() === 1 && held.vehicle.centre.z > -36,
  );
  await frame("cut");
  await page.waitForFunction(() => held.vehicle.centre.z > 65);
  await press("Brake");
  await page.waitForFunction(() => Math.abs(held.vehicle.speed) < 0.01);
  await frame("across");
  await press("Reverse");
  await press("Cylinder");
  await page.waitForFunction(
    () => lab.flat() === 0 && held.vehicle.centre.z < -50,
  );
  await press("Brake");
  await press("Overview");
  await set("Unfold", 1000);
  for (const seam of [0, 35.5, 180, 264.7, 359.9, 360]) {
    await set("Seam", seam);
    await frame("seam-" + seam);
    const expected = seam % 36 === 0 ? 160 : 176;
    assert.equal(await page.evaluate(() => lab.coast.visible), expected);
  }
  await press("Center dock");
  await frame("centred");
  await set("Seam", 187.4);
  await frame("offset");
  const before = await page.evaluate(() => {
    const s = held.vehicle;
    if (
      lab.flight !== held ||
      lab.flight.dock !== dock ||
      pin !== lab.coast.anchor ||
      held.spin <= spin ||
      s.losses ||
      s.contacts !== 4
    )
      throw Error("Projection changed simulation or selection");
    const p = lab.coast.marker.position;
    const target =
      ((pin.s - lab.shift + Math.PI * 9600) % (Math.PI * 6400)) -
      Math.PI * 3200;
    if (Math.abs(p.z - target) > 1e-6) throw Error("Pin not following seam");
    const v = p
      .clone()
      .set(dock.x, dock.h + 245, (-7.4 * Math.PI * 3200) / 180)
      .project(lab.engine.camera);
    return {
      x: 960 * (1 + v.x),
      y: 540 * (1 - v.y),
      site: dock,
      spin: held.spin,
      gap: s.maxGap,
      losses: s.losses,
    };
  });
  console.log("Live", before);
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  assert.ok(await page.evaluate(() => !!lab.grab), "missed shifted dock");
  // The Dock camera has 0.35 radians of yaw. Drag along the physical axis.
  await page.mouse.move(before.x + 95, before.y + 95 * Math.tan(0.35), {
    steps: 14,
  });
  await page.mouse.up();
  await press("Cut at dock");
  await frame("reposition");
  await page.waitForFunction(() => lab.flight.steps > 10);
  console.log("Moved", await page.evaluate(() => held.dock));
  assert.ok(
    await page.evaluate(
      () =>
        Math.abs(held.dock.x - dock.x) > 50 &&
        Math.abs(Math.sin((held.dock.s - dock.s) / 3200) * 3200) < 5 &&
        held.vehicle.contacts === 4 &&
        !held.vehicle.losses,
    ),
  );
  const results = await page.evaluate(async () => {
    const core = await lab.core,
      Flight = held.constructor;
    const out = [];
    for (const scale of [1, 10]) {
      const a = new Flight(core, scale, undefined, true),
        b = new Flight(core, scale, undefined, true);
      try {
        const deck = a.deck;
        let touchdown = 0,
          crossings = 0,
          last = -1,
          peak = 0,
          clearance = 0,
          cutFrames = 0;
        for (let i = 0; i < 8400; i++) {
          if (i === 500 || i === 5800) a.vehicle.drive = b.vehicle.drive = 1;
          if (i === 2950) a.vehicle.drive = b.vehicle.drive = -1;
          if (i === 1800) {
            const site = { x: 1600, s: 3000, h: 290 };
            a.moveDock(site);
            b.moveDock(site);
          }
          a.advance(1 / 60);
          b.advance(1 / 60);
          const v = a.vehicle;
          if (i % 12 === 0) {
            const f = 1 - Math.abs(1 - (i % 360) / 180);
            const shift = ((i % 720) * Math.PI * 6400) / 720;
            lab.dockView.update(a.dock, f, true, shift);
            lab.coast.update(
              lab.engine.camera,
              1080,
              f,
              a.address(),
              false,
              shift,
            );
            cutFrames++;
          }
          if (a.hash !== b.hash) throw Error("Diverged on step " + i);
          const ids = a.world.vessels(), track = deck.vessels();
          if (
            a.deck !== deck ||
            ids.ids !== 2 ||
            ids.nodeVessel.length !== 9 ||
            ids.nodeVessel[0] !== 0 ||
            ids.nodeVessel.slice(1).some((n) => n !== 1) ||
            track.ids !== 2 ||
            track.nodeVessel.length !== 8 ||
            track.nodeVessel.slice(0, 4).some((n) => n !== 0) ||
            track.nodeVessel.slice(4).some((n) => n !== 1)
          )
            throw Error("Vessel identity changed");
          if (!touchdown && v.contacts === 4) touchdown = i + 1;
          if (touchdown) {
            if (v.contacts !== 4 || v.losses)
              throw Error("Contact loss on step " + i);
            for (const p of v.feet)
              clearance = Math.max(clearance, Math.abs(p.y - 255) * scale);
          }
          if (Math.sign(v.centre.z) !== last) {
            crossings++;
            last = Math.sign(v.centre.z);
          }
          peak = Math.max(peak, Math.abs(v.centre.z));
        }
        out.push({
          scale,
          touchdown,
          steps: a.steps,
          crossings,
          peak,
          losses: a.vehicle.losses,
          gap: a.vehicle.maxGap,
          clearance,
          cutFrames,
          hash: a.hash,
        });
      } finally {
        a.dispose();
        b.dispose();
      }
    }
    return out;
  });
  console.log(results);
  assert.ok(
    results.every(
      (r) =>
        r.touchdown > 60 &&
        r.touchdown < 500 &&
        r.crossings === 3 &&
        r.peak < 370 &&
        r.clearance < 1e-5 &&
        r.gap < 1e-5 &&
        !r.losses,
    ),
  );
};
