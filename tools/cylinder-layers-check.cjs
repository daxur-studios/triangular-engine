const assert = require("node:assert/strict");
module.exports = async function checkLayers(page, frame, dir) {
  const sharp = require("sharp");
  const changed = async (first, second) => {
    const pixels = (name) =>
      sharp(dir + "/" + name + ".jpg")
        .extract({ left: 370, top: 85, width: 1140, height: 615 })
        .removeAlpha()
        .raw()
        .toBuffer();
    const [a, b] = await Promise.all([pixels(first), pixels(second)]);
    let count = 0;
    for (let i = 0; i < a.length; i += 3)
      if (
        Math.abs(a[i] - b[i]) +
          Math.abs(a[i + 1] - b[i + 1]) +
          Math.abs(a[i + 2] - b[i + 2]) >
        95
      )
        count++;
    console.log(first, second, "changed pixels", count);
    assert.ok(count > 1500);
  };
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const set = (name, v) =>
    page.getByRole("slider", { name, exact: true }).fill(String(v));
  const counts = () =>
    page.evaluate(() => ({
      trees: lab.coast.woods.count,
      submitted: lab.coast.woods.submitted,
      bakes: lab.coast.weather.volumes.map((v) => [
        v.densityBakes,
        v.lightBakes,
      ]),
      error: lab.error(),
    }));
  await frame("end");
  console.log(await counts());
  await click("Bay");
  await frame("bay");
  await click("Look up");
  await frame("sky");
  if (process.argv.includes("--clouds")) {
    for (const bend of [0, 0.5, 1]) {
      await set("Unfold", bend * 1000);
      await page.evaluate(() => {
        lab.coast.probe.visible = false;
        lab.water.set(false);
      });
      const capture = async (reference) => {
        await page.evaluate(
          (ref) => (lab.coast.weather.reference = ref),
          reference,
        );
        await frame("cloud-" + bend + "-" + (reference ? "control" : "fast"));
        return sharp(
          await page.screenshot({
            clip: { x: 370, y: 85, width: 1140, height: 615 },
          }),
        )
          .removeAlpha()
          .raw()
          .toBuffer();
      };
      const a = await capture(true),
        b = await capture(false);
      let total = 0,
        large = 0;
      for (let i = 0; i < a.length; i++) {
        const diff = Math.abs(a[i] - b[i]);
        total += diff;
        if (diff > 20) large++;
      }
      console.log("Cloud error", bend, total / a.length, large / a.length);
      assert.ok(total / a.length < 3 && large / a.length < 0.025);
    }
    await page.evaluate(() => {
      lab.coast.probe.visible = true;
      lab.water.set(true);
    });
  }
  await set("Unfold", 500);
  await frame("skyhalf");
  await set("Unfold", 1000);
  await frame("skyflat");
  await set("Unfold", 0);
  await click("Grove");
  await frame("grove");
  const start = await counts();
  console.log(start);
  await click("Trees · Auto LOD");
  await frame("paint");
  await changed("grove", "paint");
  assert.equal((await counts()).submitted, 0);
  await click("Trees · Paint only");
  await set("Seam", 169.3);
  await set("Unfold", 615);
  await frame("grove-seam");
  await set("Seam", 0);
  await set("Unfold", 0);
  await click("Clouds");
  await click("Air");
  await click("Water");
  await frame("dry");
  await click("Clouds");
  await click("Air");
  await click("Water");
  await set("Unfold", 500);
  await frame("opening");
  await set("Unfold", 1000);
  await frame("plan");
  await click("Overview");
  await set("Seam", 130);
  await frame("flat");
  const end = await counts();
  console.log(end);
  assert.equal(end.error, "");
  assert.equal(end.submitted, 0);
  assert.ok(start.trees > start.submitted && start.submitted > 0);
  assert.deepEqual(
    end.bakes,
    Array.from({ length: 4 }, () => [1, 1]),
  );
  await click("Clouds");
  await frame("clear");
  await changed("flat", "clear");
  await click("Planet layers");
  await frame("bare");
  await click("Bare coast");
  await click("Clouds");
  await set("Unfold", 0);
  await set("Seam", 0);
  if (!process.argv.includes("--quick"))
    await require("./cylinder-lap-check.cjs")(page, frame);
  if (process.argv.includes("--showcase")) {
    await page.goto("/planet-showcase?seed=17&detail=world");
    await page.locator("app-planet-showcase").waitFor({ state: "attached" });
    await page.waitForFunction(
      () =>
        window.ng?.getComponent(document.querySelector("app-planet-showcase"))
          ?.startup.combined > 0,
      undefined,
      { timeout: 60000 },
    );
    await page.screenshot({ path: dir + "/planet.jpg", quality: 88 });
  }
};
