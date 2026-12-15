const assert = require("node:assert/strict");

// Same browser and live scene as the coast checks. Exercise actual canvas events.
module.exports = async function checkDock(page, frame) {
  const press = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const scrub = async (value) => {
    await page.getByRole("slider", { name: "Unfold" }).fill(String(value));
    await page.waitForFunction((f) => lab.dockView.flat === f, value / 1000);
  };
  await page.evaluate(() => {
    window.originalFlight = lab.flight;
    window.originalWorld = lab.flight.world;
  });
  const state = () =>
    page.evaluate(() => {
      const f = lab.flight,
        v = f.world.vessels();
      return {
        site: f.dock,
        spin: f.spin,
        selected: lab.selected(),
        ids: [...v.nodeVessel],
        same: f === originalFlight && f.world === originalWorld,
      };
    });
  const before = await state();
  const drag = async (side, dx, dy) => {
    const start = await state();
    const { x, y } = await page.evaluate((side) => {
      const f = lab.flat(),
        k = 1 - f,
        p = lab.flight.dock;
      const a = side * (Math.PI - 0.071),
        s = 3200 * a,
        h = p.h + 228;
      const v = lab.coast.pin.position
        .clone()
        .set(
          p.x,
          k ? 3200 / k - (3200 / k - h) * Math.cos(k * a) : h,
          k ? (3200 / k - h) * Math.sin(k * a) : s,
        )
        .project(lab.engine.camera);
      return { x: 960 * (1 + v.x), y: 540 * (1 - v.y) };
    }, side);
    console.log("Grab", { x, y, side }, start);
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.equal(await page.evaluate(() => !!lab.grab), true, "Dock missed");
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    await page.mouse.up();
    const end = await state();
    console.log("Release", end);
    assert.ok(end.selected && end.same);
    assert.deepEqual(end.ids, before.ids);
    assert.ok(Math.abs(end.site.x - start.site.x) > 30);
    assert.ok(end.spin > start.spin);
  };
  await press("Dock");
  await frame("dock-closed");
  await drag(-1, 94, 28);
  await frame("dock-selected");
  await press("Overview");
  // Inspect the actual live world throughout an animated unfold, before
  // comparing two deterministic fixed-step replays below.
  await press("Flat map");
  const frames = await page.evaluate(async () => {
    const site = lab.flight.dock;
    let frames = 0;
    while (lab.flat() !== 1) {
      const f = lab.flight,
        ids = f.world.vessels().nodeVessel;
      if (
        f.world !== originalWorld ||
        f.dock !== site ||
        !lab.selected() ||
        ids.length !== 17 ||
        ids[0] === ids[1] ||
        ids.slice(1,13).some((id) => id !== 1) ||
        ids.slice(13).some((id)=>id!==2)
      )
        throw Error("Animated unfold changed dock identity");
      await new Promise(requestAnimationFrame);
      frames++;
      if (frames > 2500) throw Error("Unfold timed out");
    }
    return frames;
  });
  assert.ok(frames > 5);
  console.log("Live unfold frames", frames);
  await frame("dock-flat");
  for (const side of [-1, 1]) {
    await page.mouse.click(300, 455);
    assert.equal((await state()).selected, false);
    await drag(side, side * 28, 0);
  }
  await press("Dock");
  await scrub(500);
  await frame("dock-half");
  await drag(Math.sign((await state()).site.s), -64, -5);
  await scrub(0);
  await frame("dock-return");
  const after = await state();
  assert.ok(after.same && after.selected);
  const results = await page.evaluate(async () => {
    const core = await lab.core,
      Flight = lab.flight.constructor,
      results = [];
    for (const scale of [1, 10]) {
      const a = new Flight(core, scale),
        b = new Flight(core, scale);
      const ids = a.world.vessels();
      let worst = 0,
        relaunches = 0;
      if (
        ids.ids !== 3 ||
        ids.nodeVessel.length !== 17 ||
        ids.nodeVessel[0] === ids.nodeVessel[1]
      )
        throw Error("Bad initial vessels");
      try {
        for (let i = 0; i < 2600; i++) {
          if (i === 100 || i === 650 || i === 1050 || i === 1500) {
            const p = {
              x: i - 700,
              s: (i < 1050 ? 1 : -1) * (Math.PI * 3200 - i / 2),
              h: 85 + i / 6,
            };
            a.moveDock(p);
            b.moveDock(p);
          }
          a.advance(1 / 60);
          b.advance(1 / 60);
          if (a.launched === a.steps) relaunches++;
          const f = 1 - Math.abs(1 - (i % 200) / 100);
          lab.dockView.update(a.dock, f, true);
          if (a.hash !== b.hash) throw Error("Projection changed physics");
          const pos = a.world.positions(),
            v = a.world.vessels();
          if (
            v.ids !== 3 ||
            v.nodeVessel.length !== 17 ||
            a.world.beamCount !== 30 ||
            a.world.snapshot().beams.flags.some((flag) => (flag & 3) !== 1)
          )
            throw Error("Topology changed");
          const t = a.spin + a.dock.s / 3200;
          for (let n = 0; n < 8; n++) {
            if (v.nodeVessel[n + 1] !== ids.nodeVessel[1])
              throw Error("Vessel changed");
            const j = 3 * (n + 1),
              x = a.dock.x + (n & 1 ? 660 : -660),
              z = n & 2 ? 480 : -480;
            const r = 3200 - a.dock.h - (n & 4 ? 220 : 0);
            worst = Math.max(
              worst,
              Math.hypot(
                pos[j] - scale * x,
                pos[j + 1] - scale * (-r * Math.cos(t) + z * Math.sin(t)),
                pos[j + 2] - scale * (r * Math.sin(t) + z * Math.cos(t)),
              ),
            );
          }
        }
        results.push({
          scale,
          worst,
          relaunches,
          steps: a.steps,
          id: ids.nodeVessel[1],
          hash: a.hash,
        });
      } finally {
        a.dispose();
        b.dispose();
      }
    }
    return results;
  });
  console.log(results);
  assert.ok(results.every((r) => r.worst < 1e-5 && r.relaunches > 0));
};
