const { chromium } = require("playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const dockCost = process.argv.includes("--dock-cost");
const railCost = process.argv.includes("--rail-cost");
const lapCost = process.argv.includes("--lap-cost");
const skyCost = process.argv.includes("--sky-cost");
const fullLap = process.argv.includes("--full-lap");
const boat = process.argv.includes("--boat");
const planeLap = process.argv.includes("--plane-lap") || process.env.CYLINDER_PLANE_LAP === "1";
const cloudCost = process.argv.includes("--cloud-cost");
const compareLayers = skyCost || process.argv.includes("--compare-layers");
const roverCost = process.argv.includes("--rover-cost") || lapCost;
const timing =
  fullLap ||
  boat ||
  planeLap ||
  cloudCost ||
  process.argv.includes("--timing") ||
  dockCost ||
  railCost ||
  roverCost ||
  compareLayers;
const suite = process.argv.includes("--suite");
const os = require("node:os");
function loadSnapshot() {
  const cpus = os.cpus();
  const total = cpus.reduce(
    (n, c) => n + Object.values(c.times).reduce((a, b) => a + b, 0),
    0,
  );
  const idle = cpus.reduce((n, c) => n + c.times.idle, 0);
  return { total, idle };
}
const dir = "artifacts/cylinder-coast/" + Date.now();
const baseURL = process.env.CYLINDER_URL || "http://triangular-demo.localhost:4200";
fs.mkdirSync(dir, { recursive: true });
console.log(dir);
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CYLINDER_BROWSER_PATH,
    args: [
      "--use-angle=d3d11",
      "--enable-unsafe-webgpu",
      "--enable-webgpu-developer-features",
      "--ignore-gpu-blocklist",
    ],
  });
  try {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    // Hold the loaded demo build for the whole Node/Chrome comparison.
    // A live reload between scales would discard the test's browser worlds.
    if (
      timing ||
      process.argv.includes("--lap") ||
      process.argv.includes("--rover")
    )
      await page.routeWebSocket(/.*/, () => {});
    const errors = [];
    const layers = process.argv.includes("--layers");
    page.on("pageerror", (e) => {
      if (errors.length < 5) console.log(e.message);
      errors.push(e.message);
    });
    page.on("console", (m) => {
      if (
        (layers || cloudCost || fullLap) &&
        m.type() === "warning" &&
        /shader|invalid|WGSL|TSL|error/i.test(m.text()) &&
        errors.length < 6
      ) {
        console.log(m.text().slice(0, 1200));
        errors.push(m.text());
      }
      if (m.type() === "error" && errors.length < 5) {
        console.log(m.text().slice(0, 500));
        errors.push(m.text());
      }
    });
    if (suite) {
      await page.goto(
        "/cylinder-coast?testSuite=cylinder-coast&testVersion=2&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1",
      );
      await page
        .waitForFunction(
          () => {
            const panel = document.querySelector("tri-test-runner");
            return panel && window.ng?.getComponent(panel)?.result();
          },
          undefined,
          { timeout: 65000 },
        )
        .catch(async (e) => {
          console.log((await page.locator("body").innerText()).slice(0, 900));
          throw e;
        });
      await page.waitForFunction(
        () =>
          !window.ng
            .getComponent(document.querySelector("tri-test-runner"))
            .running(),
      );
      console.log(
        (await page.locator("tri-test-runner").innerText()).slice(0, 700),
      );
      assert.equal(errors.length, 0);
      return;
    }
    if (!timing) {
      await page.goto("/");
      await page.locator("#demo-search-input").fill("Cylinder Coast");
      await page
        .locator('a[href="/cylinder-coast"]')
        .first()
        .waitFor({ timeout: 10000 });
    }
    await page.goto(
      layers || compareLayers || fullLap || planeLap || boat || cloudCost
        ? "/cylinder-coast"
        : "/cylinder-coast?bare",
    );
    await page
      .waitForFunction(
        () => {
          const host = document.querySelector("app-cylinder-coast");
          return (
            host && (window.lab = window.ng?.getComponent(host))?.frames > 15
          );
        },
        undefined,
        { timeout: 30000 },
      )
      .catch(async (e) => {
        console.log((await page.locator("body").innerText()).slice(0, 500));
        throw e;
      });
    const info = await page.evaluate(() => lab.environment());
    console.log(info);
    const frame = async (name) => {
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            let n = 0;
            const sub = lab.engine.renderComplete$.subscribe(() => {
              if (++n >= 4) {
                sub.unsubscribe();
                resolve();
              }
            });
          }),
      );
      console.log(
        name,
        await page.evaluate(() => [
          lab.flat(),
          lab.coast.visible,
          lab.coast.fine,
          lab.flight.steps,
          lab.flight.address(),
        ]),
      );
      await page.screenshot({ path: dir + "/" + name + ".jpg", quality: 88 });
    };
    if (railCost || process.argv.includes("--rail")) {
      await page.getByRole("button", { name: "Use rails" }).click();
      await page.waitForFunction(() => lab.rails() && lab.flight.vehicle.feet);
    }
    if (layers) {
      await require("./cylinder-layers-check.cjs")(page, frame, dir);
      assert.equal(errors.length, 0);
      return;
    }
    if (process.argv.includes("--lap") || process.argv.includes("--lap-live")) {
      await require("./cylinder-lap-check.cjs")(page, frame);
      assert.equal(errors.length, 0);
      return;
    }
    if (process.argv.includes("--rover")) {
      await require("./cylinder-rover-check.cjs")(page, frame);
      assert.equal(errors.length, 0);
      return;
    }
    if (process.argv.includes("--rail")) {
      await require("./cylinder-rail-check.cjs")(page, frame);
      assert.equal(errors.length, 0);
      return;
    }
    if (process.argv.includes("--dock")) {
      await require("./cylinder-dock-check.cjs")(page, frame);
      assert.equal(errors.length, 0);
      return;
    }
    if (!timing) {
      await frame("end");
      const scrub = (v) =>
        page.getByRole("slider", { name: "Unfold" }).fill(String(v));
      await scrub(500);
      await frame("half");
      await scrub(1000);
      await frame("flat");
      const pin = () => page.evaluate(() => lab.pin());
      const start = await pin();
      await page.mouse.click(1150, 460);
      const moved = await pin();
      await scrub(0);
      await page.getByRole("button", { name: "Bay", exact: true }).click();
      await frame("bay");
      await page
        .getByRole("button", { name: "Fly across", exact: true })
        .click();
      await page.evaluate(() => {
        lab.tourStart = performance.now() - 3900;
      });
      await frame("axis");
      console.log({ start, moved });
      assert.notEqual(start, moved);
      assert.equal(await pin(), moved);
      const probes = await page.evaluate(() => {
        const c = lab.coast,
          camera = lab.engine.camera;
        c.cpuInstances = true;
        const point = c.pin.position.clone(),
          expected = point.clone();
        let drift = 0,
          missing = 0,
          checked = 0;
        // Independent circular-arc reference using the rigid instance transforms.
        for (const mode of ["End", "Bay"])
          for (const f of [0, 0.02, 0.25, 0.5, 0.75, 0.999, 1]) {
            lab.view(mode);
            lab.scrub(f);
            lab.pose(camera, f, performance.now());
            c.update(camera, 1080, f, lab.flight.address(), false);
            const map = ({ x, s, h }) => {
              if (f === 1) return expected.set(x, h, s);
              const r = 3200 / (1 - f),
                a = s / r;
              return expected.set(
                x,
                r - (r - h) * Math.cos(a),
                (r - h) * Math.sin(a),
              );
            };
            for (let i = 0; i < c.lots.length; i++) {
              const { base } = c.lots[i];
              map(base).project(camera);
              if (
                Math.abs(expected.x) > 1 ||
                Math.abs(expected.y) > 1 ||
                expected.z < 0 ||
                expected.z > 1
              )
                continue;
              c.town.getMatrixAt(i, c.helper.matrix);
              point
                .set(0, -0.5, 0)
                .applyMatrix4(c.helper.matrix)
                .project(camera);
              drift = Math.max(
                drift,
                Math.hypot(
                  960 * (point.x - expected.x),
                  540 * (point.y - expected.y),
                ),
              );
              checked++;
            }
            for (const { mesh } of c.patches)
              if (!mesh.visible) {
                const attr = mesh.geometry.getAttribute("position");
                for (let i = 0; i < attr.count; i++) {
                  map({
                    x: attr.getX(i),
                    s: attr.getZ(i),
                    h: attr.getY(i),
                  }).project(camera);
                  if (
                    Math.abs(expected.x) < 1 &&
                    Math.abs(expected.y) < 1 &&
                    expected.z >= 0 &&
                    expected.z <= 1
                  )
                    missing++;
                }
              }
          }
        return { drift, missing, checked };
      });
      console.log(probes);
      assert.ok(
        probes.checked > 1000 && probes.drift < 0.01 && probes.missing === 0,
      );
      // Compare actual rasterized pixels against the CPU matrix path. Omit
      // animated HUD pixels, and hide the freely moving node for both draws.
      const sharp = require("sharp");
      await page.evaluate(() => {
        lab.coast.probe.visible = false;
      });
      let worstDelta = 0;
      for (const mode of ["End", "Bay"])
        for (const f of [0, 0.35, 0.75, 1]) {
          const capture = async (cpu) => {
            await page.evaluate(
              async ({ mode, f, cpu }) => {
                lab.view(mode);
                lab.scrub(f);
                lab.coast.cpuInstances = cpu;
                await new Promise((resolve) => {
                  let n = 0;
                  const sub = lab.engine.renderComplete$.subscribe(() => {
                    if (++n === 4) {
                      sub.unsubscribe();
                      resolve();
                    }
                  });
                });
              },
              { mode, f, cpu },
            );
            const png = await page.screenshot({
              clip: { x: 340, y: 90, width: 1240, height: 780 },
            });
            fs.writeFileSync(
              dir + "/" + mode + "-" + f + "-" + (cpu ? "cpu" : "gpu") + ".png",
              png,
            );
            return sharp(png).removeAlpha().raw().toBuffer();
          };
          const reference = await capture(true),
            gpu = await capture(false);
          let changed = 0;
          for (let i = 0; i < gpu.length; i += 3) {
            if (
              Math.max(
                ...[0, 1, 2].map((k) =>
                  Math.abs(reference[i + k] - gpu[i + k]),
                ),
              ) > 10
            )
              changed++;
          }
          console.log("Raster delta", mode, f, changed);
          worstDelta = Math.max(worstDelta, changed);
        }
      const tests = await page.evaluate(async () => {
        const core = await lab.core;
        const Flight = lab.flight.constructor;
        const results = [];
        for (const scale of [1, 10]) {
          const a = new Flight(core, scale),
            b = new Flight(core, scale);
          let highest = 0;
          for (let n = 0; n < 900; n++) {
            const p = a.advance(1 / 60);
            b.advance(1 / 60);
            highest = Math.max(highest, p.h);
            if (n % 10 === 0) {
              lab.coast.update(
                lab.engine.camera,
                1080,
                (n % 200) / 200,
                p,
                false,
              );
              if (a.hash !== b.hash)
                throw Error("Physics changed with projection");
            }
          }
          results.push({ scale, highest, steps: a.steps, hash: a.hash });
          a.dispose();
          b.dispose();
        }
        return results;
      });
      console.log(tests);
      assert.ok(tests.every((r) => r.highest > 160 && r.highest < 250));
      assert.ok(worstDelta < 250, "Instance raster mismatch");
      assert.equal(errors.length, 0);
      return;
    }
    assert.equal(info["gpu.backend"], "webgpu");
    assert.ok(
      info["gpu.description"] &&
        !/swiftshader|software/i.test(info["gpu.description"]),
    );
    assert.deepEqual([info.width, info.height, info.dpr], [1920, 1080, 1]);
    if (boat) {
      await require("./cylinder-boat-browser.cjs")(page, dir, info);
      assert.equal(errors.length, 0);
      return;
    }
    if (planeLap) {
      await require("./cylinder-plane-lap-browser.cjs")(page, dir, info);
      assert.equal(errors.length, 0);
      return;
    }
    if (fullLap) {
      await require("./cylinder-full-lap.cjs")(page, dir, info);
      assert.equal(errors.length, 0);
      return;
    }
    const runs = [];
    await page.evaluate((enabled) => (lab.lapCost = enabled), lapCost);
    for (const scale of skyCost || cloudCost ? [1] : [1, 10]) {
      await page.evaluate(async (scale) => {
        lab.scale.set(scale);
        await lab.resetFlight();
        lab.view("End");
        if (lab.lapCost) {
          lab.lap();
          while (lab.flight.vehicle.distance < 1150) lab.flight.advance(1 / 60);
        }
      }, scale);
      for (let repeat = 0; repeat < 3; repeat++)
        for (const variant of cloudCost
          ? repeat === 1
            ? ["Sky", "SkyBox", "SkyClear"]
            : ["SkyBox", "Sky", "SkyClear"]
          : skyCost
            ? ["Grove", "Sky", "SkyClear"]
            : compareLayers
              ? repeat === 1
                ? ["ride", "bare-ride", "cut", "bare-cut"]
                : ["bare-ride", "ride", "bare-cut", "cut"]
              : railCost || roverCost
                ? ["ride", "cut"]
                : dockCost
                  ? ["sweep", "edit"]
                  : ["closed", "half", "flat", "control", "sweep", "flight"]) {
          const mode = variant.replace("bare-", "");
          if (compareLayers)
            await page.evaluate(
              (detail) => lab.details.set(detail),
              variant === mode,
            );
          const before = loadSnapshot();
          const run = await page.evaluate(async (mode) => {
            const c = lab,
              sampler = c.engine.fpsController.frameSampler;
            const rows = [];
            const editing = mode === "edit";
            const inspecting = ["Grove", "Sky", "SkyClear", "SkyBox"].includes(
              mode,
            );
            c.coast.weather.reference = mode === "SkyBox";
            if (inspecting) c.clouds.set(mode !== "SkyClear");
            const riding = mode === "ride" || mode === "cut";
            c.seam.set(0);
            if (riding) {
              while (!c.flight.vehicle.landed)
                await new Promise(requestAnimationFrame);
              if (c.lapCost) {
                if (!c.flight.vehicle.offDeck || !c.flight.vehicle.assist)
                  throw Error("Not driving on the grade");
              } else if (c.rails())
                c.drive(c.flight.vehicle.centre.z < 0 ? 1 : -1);
              else {
                c.drive(1);
                c.steer(mode === "ride" ? 0.65 : -0.65);
              }
            }
            if (editing) c.resetDock();
            c.coast.cpuInstances = mode === "control";
            c.view(
              inspecting
                ? mode === "Grove"
                  ? "Grove"
                  : "Sky"
                : mode === "ride"
                  ? "Ride"
                  : editing
                    ? "Dock"
                    : mode === "flight"
                      ? "Bay"
                      : "End",
            );
            c.scrub({ closed: 0, half: 0.5, flat: 1 }[mode] ?? 0);
            let i = -45,
              editMs = 0,
              last;
            await new Promise((resolve, reject) => {
              const sub = c.engine.renderComplete$.subscribe(
                ({ renderedAt }) => {
                  if (i === 0) sampler.start();
                  if (i > 0)
                    rows.push([
                      renderedAt - last,
                      c.cpu,
                      c.coast.visible,
                      c.coast.fine,
                      c.coast.triangles,
                      c.engine.renderer.info.render.drawCalls,
                      editMs,
                    ]);
                  last = renderedAt;
                  if (i === 180) {
                    sub.unsubscribe();
                    c.cancel();
                    resolve();
                    return;
                  }
                  if (editing && i >= -30) {
                    const t = (2 * Math.PI * (i + 1)) / 180;
                    const pointer = {
                      isPrimary: true,
                      pointerId: 1,
                      clientX: 960 + 160 * Math.sin(t),
                      clientY: 465 + 55 * Math.sin(2 * t),
                    };
                    if (i === -30) {
                      const hit = c.dockView.pick(
                        c.aim({ clientX: 960, clientY: 465 }),
                      );
                      if (!hit) {
                        sub.unsubscribe();
                        reject(Error("Missed dock"));
                        return;
                      }
                      c.grab = {
                        pointer: 1,
                        h: hit.h,
                        distance: hit.distance,
                        dx: c.flight.dock.x - hit.x,
                        ds: c.flight.dock.s - hit.s,
                      };
                    }
                    const start = performance.now();
                    c.move(pointer);
                    editMs = performance.now() - start;
                  }
                  if (mode === "cut") c.seam.set(((i + 181) % 180) * 2);
                  if (
                    i >= 0 &&
                    (mode === "sweep" ||
                      mode === "control" ||
                      riding ||
                      inspecting)
                  )
                    c.scrub((1 - Math.cos((2 * Math.PI * (i + 1)) / 180)) / 2);
                  if (i >= 0 && mode === "flight") {
                    c.mode.set("Crossing");
                    c.tourStart = performance.now() - (16000 * (i + 1)) / 181;
                  }
                  i++;
                },
              );
            });
            const s = sampler.stop();
            if (
              riding &&
              (c.flight.vehicle.losses || c.flight.vehicle.contacts !== 4)
            )
              throw Error("Contact lost");
            const q = (col, f) =>
              rows.map((r) => r[col]).sort((a, b) => a - b)[
                Math.ceil(rows.length * f) - 1
              ];
            return {
              median: q(0, 0.5),
              p95: q(0, 0.95),
              worst: q(0, 1),
              cpu95: q(1, 0.95),
              edit95: q(6, 0.95),
              engineCpu95: s.cpuP95Ms,
              gpu95: s.gpuPasses?.total?.p95Ms,
              verdict: s.verdict,
              issues: s.invalidReasons,
              timer: s.gpuPasses?.selfTest,
              visibleMin: q(2, 0.01),
              fineMax: q(3, 1),
              tris: q(4, 1),
              draws: q(5, 1),
              rows,
            };
          }, mode);
          const after = loadSnapshot();
          run.systemCpuPct = Math.round(
            100 *
              (1 - (after.idle - before.idle) / (after.total - before.total)),
          );
          const { rows, ...summary } = run;
          console.log(scale, repeat, variant, JSON.stringify(summary));
          runs.push({ scale, repeat, mode: variant, ...run });
          fs.writeFileSync(
            dir + "/runs.json",
            JSON.stringify({ info, runs, errors }),
          );
          assert.ok(rows.every((r) => r[2] > 0));
        }
    }
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
