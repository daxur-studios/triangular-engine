const assert = require("node:assert/strict");

// Take over at 13 seconds with takeoff power still selected. Hold D for
// three seconds, release for six, then reverse and pitch up. Measure the
// live airframe every step, including motion the chase camera may hide.
exports.checkHandling = function ({ core, Airplane, radius }, scale) {
  const a = new Airplane(core, scale);
  const omega = Math.sqrt(9.81 / (radius * scale));
  const peaks = { speed: 0, right: 0, left: 0, reversal: 0, bank: 0, yaw: 0, climb: 0 };
  try {
    for (let i = 0; i < 2460; i++) {
      if (i === 780) {
        a.auto = false;
        a.heading = a.yaw;
        a.throttle = 1;
      }
      a.roll = i >= 1020 && i < 1200 ? -1 : i >= 1560 && i < 1680 ? 1 : 0;
      a.pitchInput = i >= 1820 && i < 1920 ? 1 : 0;
      a.advance(omega);
      assert.ok(!a.paused && !a.impact && !a.touchdown, "lost flight at " + i);
      peaks.speed = Math.max(peaks.speed, a.horizontal);
      if (a.roll < 0) peaks.right = Math.max(peaks.right, -a.bank);
      if (a.roll > 0) peaks.left = Math.max(peaks.left, a.bank);
      if (i >= 1200 && i < 1560)
        peaks.reversal = Math.max(peaks.reversal, a.bank);
      if ((i >= 1440 && i < 1560) || i >= 2220) {
        peaks.bank = Math.max(peaks.bank, Math.abs(a.bank));
        peaks.yaw = Math.max(peaks.yaw, Math.abs(a.yaw - a.heading));
      }
      if (i >= 1820) peaks.climb = Math.max(peaks.climb, a.vertical);
      if (i % 600 === 0) console.log(scale, i, "steps");
    }
    console.log({ scale, ...peaks });
    assert.ok(a.takeoff && peaks.speed < 42 && peaks.climb > 2);
    assert.ok(peaks.right > 9 && peaks.left > 9 && a.yaw < -2);
    assert.ok(peaks.reversal < 3 && peaks.bank < 3 && peaks.yaw < 0.5);
  } finally {
    a.dispose();
  }
};

exports.exerciseFlight = function (
  { core, Airplane, Route, berth, BEAM_BROKEN, radius },
  scale,
) {
  const omega = Math.sqrt(9.81 / (radius * scale));
  const route = new Route(berth());
  const hashes = {};
  for (const exercise of ["Drop", "Coast"]) {
    const a = new Airplane(core, scale, route, exercise);
    const drop = exercise === "Drop";
    const rows = (hashes[exercise] = []);
    const steps = drop ? 340 : scale === 1 ? 7600 : 2700;
    let turns = 0,
      maxStep = 0;
    try {
      for (let i = 1; i <= steps; i++) {
        const prev = a.ground.angle;
        const before = a.altitude;
        a.advance(omega);
        assert.ok(
          !a.outside && Number.isFinite(a.clearance),
          "left habitat at " + i,
        );
        if (a.ground.angle !== prev) {
          turns++;
          maxStep = Math.max(maxStep, Math.abs(a.altitude - before));
        }
        if (i % 60 === 0 || (drop && i === 340))
          rows.push(a.world.stateHash.toString(16));
        if (i % 900 === 0)
          console.log(
            scale,
            i,
            Math.round(a.z),
            "m",
            a.ground.angle.toFixed(2),
            "rad",
            Math.round(a.clearance),
            "m clear",
          );
        if (!drop) assert.ok(!a.broken && !a.touchdown, "impact at " + i);
      }
      const broken = a.world
        .snapshot()
        .beams.flags.filter((f) => f & BEAM_BROKEN).length;
      console.log({
        scale,
        exercise,
        turns,
        maxStep,
        broken,
        sink: a.sink,
        step: a.step,
        yaw: a.yaw,
        clearance: a.clearance,
        z: a.z,
      });
      assert.equal(broken, a.broken);
      if (drop)
        assert.ok(
          a.impact && a.step - a.impact === 150 && broken > 0 && a.sink < -10,
        );
      else {
        assert.ok(
          a.takeoff &&
            a.clearance > 30 &&
            Math.abs(a.yaw - 42) < 5 &&
            maxStep < 0.25,
        );
        if (scale === 1) assert.ok(a.z > 3200 && turns > 0);
        // Change heading with the same controls as taking over from the cockpit.
        a.auto = false;
        a.heading = a.yaw;
        a.throttle = 0.15;
        a.roll = -1;
        for (let i = 0; i < 300; i++) a.advance(omega);
        assert.ok(
          a.yaw < 35 && a.clearance > 10 && !a.impact && !a.outside,
          "manual turn " + a.yaw,
        );
      }
    } finally {
      a.dispose();
    }
  }
  return hashes;
};

exports.inspect = async function (page, click, snap, reference) {
  const hashes = JSON.parse(require("node:fs").readFileSync(reference, "utf8"));
  console.log(await page.evaluate(() => lab.environment()));
  await click("Fly plane");
  // Fixed-view control, without the seam, chase camera or UI driving the steps.
  const control = await page.evaluate(() => {
    const { constructor: Plane, world, scale, ground } = lab.actorView.actor;
    const runs = { Coast: [], Drop: [] };
    for (const name of Object.keys(runs)) {
      const aircraft = new Plane(world.core, scale, ground.route, name);
      const steps = name === "Coast" ? 2220 : 340;
      try {
        for (let i = 1; i <= steps; i++) {
          aircraft.advance(lab.flight.omega);
          if (i % 60 === 0 || i === steps)
            runs[name].push(aircraft.world.stateHash.toString(16));
        }
      } finally {
        aircraft.dispose();
      }
    }
    return runs;
  });
  await page.evaluate(() => {
    const prototype = lab.actorView.actor.constructor.prototype;
    const advance = prototype.advance;
    window.samples = { Coast: [], Drop: [] };
    prototype.advance = function (omega) {
      const before = this.step;
      advance.call(this, omega);
      if (
        before !== this.step &&
        this.step % 60 === 0 &&
        samples[this.exercise]
      )
        samples[this.exercise].push(this.world.stateHash.toString(16));
    };
  });
  await click("Coast flight");
  const wait = (fn) => page.waitForFunction(fn, undefined, { timeout: 85000 });
  await wait(() => lab.actorView.actor.z > 430);
  await snap("bank");
  await click("Flat map");
  await wait(() => lab.flat() === 1);
  await click("Cut here");
  await snap("seam");
  await click("Center here");
  await click("Cylinder");
  await wait(
    () => lab.actorView.actor.step >= 2220 || lab.actorView.actor.impact,
  );
  await snap("off-strip");
  const check = async (exercise, count) => {
    const data = await page.evaluate((name) => {
      const a = lab.actorView.actor;
      return {
        hashes: samples[name],
        broken: a.broken,
        z: a.z,
        turn: a.ground.angle,
        clearance: a.clearance,
        paused: a.outside,
      };
    }, exercise);
    const { hashes: actual, ...report } = data;
    console.log(exercise, report, "samples", actual.length);
    assert.ok(!data.paused && actual.length >= count);
    assert.deepEqual(actual.slice(0, count), control[exercise].slice(0, count));
    for (let i = 0; i < count; i++)
      assert.equal(
        actual[i],
        hashes[exercise][i],
        exercise + " step " + (i + 1) * 60,
      );
    return report;
  };
  const coast = await check("Coast", 37);
  assert.ok(coast.turn > 0 && !coast.broken && coast.clearance > 80);
  await click("Take control");
  await page.getByLabel("Throttle").fill("15");
  await page.keyboard.down("d");
  await wait(() => lab.actorView.actor.yaw < 34);
  await page.keyboard.up("d");
  await snap("turn");
  await click("Gear drop");
  await wait(() => lab.actorView.actor.step > 30);
  await click("Flat map");
  await wait(() => lab.actorView.actor.impact > 0);
  await wait(
    () => lab.actorView.actor.step - lab.actorView.actor.impact >= 150,
  );
  await snap("drop-map");
  const drop = await check("Drop", 4);
  assert.ok(drop.broken > 0);
  assert.equal(
    await page.evaluate(() => lab.actorView.actor.world.stateHash.toString(16)),
    hashes.Drop.at(-1),
  );
  assert.equal(control.Drop.at(-1), hashes.Drop.at(-1));
  await click("Cylinder");
  await wait(() => lab.flat() === 0);
  await snap("damage");
};
