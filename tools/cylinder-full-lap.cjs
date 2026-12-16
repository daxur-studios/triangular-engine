const assert = require("node:assert/strict");
const fs = require("node:fs");

module.exports = async function fullLap(page, dir, info) {
  const scale = process.argv.includes("--large") ? 10 : 1;
  page.on("console", (m) => {
    if (m.text().startsWith('{"type":"progress"')) console.log(m.text());
  });
  const result = await page.evaluate(async (scale) => {
    const c = window.lab;
    c.scale.set(scale);
    await c.resetFlight();
    const f = c.flight,
      v = f.vehicle,
      deck = f.deck;
    const sampler = c.engine.fpsController.frameSampler;
    const coast = c.coast;
    const ring = 6400 * Math.PI;
    // Warm both sides of the cut and the vehicle camera before dropping.
    c.view("Ride");
    c.seam.set(175);
    c.scrub(0.5);
    await new Promise((resolve) => {
      let n = 0;
      const sub = c.engine.renderComplete$.subscribe(() => {
        if (++n === 60) {
          sub.unsubscribe();
          resolve();
        }
      });
    });
    const data = [];
    let previous = 0,
      changes = 0,
      lastStation = 0,
      split = 0,
      cuts = 0,
      rounds = 0,
      off = false;
    let startSteps = f.steps,
      milestone = 0;
    const normalStarts = [15, 120, 245];
    let normalFrames = 0;
    const layersOn = () =>
      c.details() &&
      c.clouds() &&
      c.air() &&
      c.water() &&
      c.models() &&
      !c.reference() &&
      !coast.weather.reference;
    if (!layersOn() || sampler.isActive) throw Error("Incorrect initial state");
    c.lap();
    c.fast.set(true);
    c.scrub(0);
    c.seam.set(0);
    const start = performance.now();
    sampler.start();
    let metrics;
    try {
      await new Promise((resolve, reject) => {
        const sub = c.engine.renderComplete$.subscribe(({ renderedAt }) => {
          try {
            if (
              c.error() ||
              !layersOn() ||
              f !== c.flight ||
              f.vehicle !== v ||
              f.deck !== deck ||
              !coast.visible
            )
              throw Error(c.error() || "Lost layers, terrain or live rover");
            const angle = (v.distance * 360) / ring;
            if (v.ground.station !== lastStation) {
              changes++;
              lastStation = v.ground.station;
            }
            if (v.offDeck) off = true;
            if (c.roverView.meshes[1].visible) split++;
            const rate = c.fast() && v.assist ? 20 : 1;
            const ms = renderedAt - (previous || start);
            previous = renderedAt;
            data.push([
              ms,
              c.cpu,
              f.steps - startSteps,
              angle,
              c.flat(),
              c.seam(),
              rate,
              v.contacts,
              v.losses,
              v.maxGap,
              coast.visible,
              coast.woods.submitted,
              c.engine.renderer.info.render.drawCalls,
              Number(v.offDeck),
              Number(c.roverView.meshes[1].visible),
            ]);
            if (!v.assist && angle >= 360 && Math.abs(v.speed) < 0.1) {
              sub.unsubscribe();
              resolve();
              return;
            }
            if (
              v.losses ||
              renderedAt - start > 420000 ||
              (!v.assist && angle < 360)
            )
              throw Error(
                "Lap interrupted at " + angle + " degrees, losses " + v.losses,
              );
            if (angle >= milestone + 30) {
              milestone += 30;
              console.log(
                JSON.stringify({
                  type: "progress",
                  done: milestone,
                  total: 360,
                  unit: "degrees",
                  message: "Rover " + scale + "x",
                }),
              );
            }
            // Three complete sweeps at normal speed on widely separated parts
            // of the road. Elsewhere accelerate only the fixed-step simulation.
            if (normalStarts.length && angle >= normalStarts[0]) {
              normalFrames = 300;
              normalStarts.shift();
            }
            c.fast.set(normalFrames === 0);
            if (normalFrames) normalFrames--;
            const n = data.length;
            const next = (1 - Math.cos((n * 2 * Math.PI) / 300)) / 2;
            c.scrub(next);
            if (n % 300 === 0) rounds++;
            // Oppose travel, initially through the dock, to force repeated
            // rover crossings at different stages of the projection.
            c.seam.set((360 - (((n * 360) / 247) % 360)) % 360);
            if (n % 247 === 0) cuts++;
          } catch (e) {
            sub.unsubscribe();
            reject(e);
          }
        });
      });
    } finally {
      metrics = sampler.stop();
    }
    return {
      scale,
      startSteps,
      steps: f.steps - startSteps,
      elapsed: (performance.now() - start) / 1000,
      changes,
      split,
      cuts,
      rounds,
      off,
      angle: (v.distance * 360) / ring,
      docked: !v.offDeck,
      contacts: v.contacts,
      losses: v.losses,
      maxGap: v.maxGap,
      speed: v.speed,
      live: deck.vessels().ids === 1,
      bakes: coast.weather.volumes.map((b) => [b.densityBakes, b.lightBakes]),
      frames: data.length,
      verdict: metrics.verdict,
      issues: metrics.invalidReasons,
      timer: metrics.gpuPasses?.selfTest,
      gpu: metrics.gpuPasses?.total,
      engineCpu95: metrics.cpuP95Ms,
      columns: [
        "intervalMs",
        "updateMs",
        "steps",
        "degrees",
        "flat",
        "seam",
        "rate",
        "contacts",
        "losses",
        "maxGapM",
        "patches",
        "treeCandidates",
        "draws",
        "offDeck",
        "split",
      ],
      data,
    };
  }, scale);
  const { data, ...summary } = result;
  function describe(rows) {
    const intervals = rows.map((r) => r[0]).sort((a, b) => a - b);
    const q = (p) => intervals[Math.ceil(p * rows.length) - 1];
    return {
      frames: rows.length,
      median: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      worst: q(1),
      overBudget: intervals.filter((t) => t > 1000 / 60).length,
      split: rows.filter((r) => r[14]).length,
    };
  }
  summary.times = {
    all: describe(data),
    normalCoast: describe(data.filter((r) => r[6] === 1 && r[13])),
    accelerated: describe(data.filter((r) => r[6] === 20)),
    split: describe(data.filter((r) => r[14])),
  };
  fs.writeFileSync(
    dir + "/lap.json",
    JSON.stringify({ info, ...summary, data }),
  );
  console.log(JSON.stringify({ ...summary, gpu: summary.gpu?.p95Ms }));
  assert.ok(
    summary.live &&
      summary.off &&
      summary.docked &&
      summary.angle >= 360 &&
      summary.angle < 362,
  );
  assert.ok(
    summary.contacts === 4 && !summary.losses && summary.maxGap < 0.015 * scale,
  );
  assert.ok(
    summary.changes === 46 &&
      summary.cuts > 5 &&
      summary.rounds > 5 &&
      summary.split > 0,
  );
  assert.equal(summary.times.normalCoast.frames, 900);
  assert.deepEqual(
    summary.bakes,
    Array.from({ length: 4 }, () => [1, 1]),
  );
};
