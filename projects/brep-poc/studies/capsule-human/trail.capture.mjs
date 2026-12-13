import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11"],
  headless: true,
});
const out = resolve("artifacts/capsule-human");
try {
  const page = await browser.newPage({
    viewport: { width: 1080, height: 680 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  const shot = async (name, t) => {
    if (t != null)
      await page.locator("input").evaluate((slider, t) => {
        slider.value = t;
        slider.dispatchEvent(new Event("input"));
      }, t);
    await page.screenshot({ path: resolve(out, "trail-" + name + ".png") });
    assert.deepEqual(errors, []);
  };
  const url = pathToFileURL(resolve(out, "companions.html")).href;
  await page.goto(url + "?still");
  await shot("walk", 2);
  await shot("wave", 13.04);
  await shot("jump", 15.14);
  await shot("heart", 17.3);
  await page.evaluate(() => document.querySelector("#cast").click());
  await shot("race", 8.4);
  await shot("race-end", 11.92);
  await shot("hello", 13.84);
  await shot("hop", 15.02);
  await shot("hug", 17.14);
  await page.goto(url);
  assert.equal(await page.textContent("#play"), "Play");
  await page.click("#sound");
  assert.equal(await page.getAttribute("#sound", "aria-pressed"), "true");
  await page.click("#sound");
  await page.getByText("Zoomies").click();
  assert.equal(await page.inputValue("input"), "6");
  await page.click("#cast");
  await shot("desktop", 7.15);
  await page.setViewportSize({ width: 390, height: 800 });
  await shot("phone", 0.25);
  await page.getByText("Hello!").click();
  await page.click("#play");
  await page.waitForFunction(
    () => document.querySelector("input").valueAsNumber > 12.55,
  );
  await page.click("#play");
  await shot("phone-wave");
  await shot("end", 17.92);
  await page.click("#play");
  await page.waitForFunction(
    () => document.querySelector("input").valueAsNumber < 3,
  );
  await page.click("#play");
  assert.deepEqual(errors, []);
  console.log("Both pairs, controls, loop, reduced motion and mobile passed.");
} finally {
  await browser.close();
}
