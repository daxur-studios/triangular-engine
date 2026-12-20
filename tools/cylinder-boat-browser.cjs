const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async (page, dir, info) => {
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  await click('Boat');
  await page.waitForFunction(() => lab.actorView.actor.step > 120);
  await page.screenshot({ path: dir + '/lake.jpg' });
  const draft = await page.evaluate(() => lab.actorView.actor.immersion);
  assert.ok(Math.abs(draft - 0.22) < 0.01);
  await click('River');
  await page.waitForFunction(() => lab.actorView.actor.current > 1);
  await click('Cut flow');
  const speed = await page.evaluate(() => lab.actorView.actor.current);
  await page.waitForFunction(
    (v) => lab.actorView.actor.current < v * 0.7,
    speed,
  );
  await click('Start flow');
  await page.getByLabel('Habitat size').selectOption('0.25');
  await click('Mouth');
  await page.waitForFunction(
    () =>
      lab.actorView.actor.scale === 0.25 &&
      lab.actorView.actor.waterway === 'Mouth',
  );
  await page.evaluate(() =>
    window.addEventListener(
      'keydown',
      () => {
        window.driveTick = lab.actorView.actor.step;
      },
      { once: true },
    ),
  );
  await page.keyboard.down('w');
  await page.waitForFunction(() => lab.actorView.actor.speed > 2);
  await page.screenshot({ path: dir + '/mouth.jpg' });
  const result = await page.evaluate(async () => {
    const c = window.lab,
      a = c.actorView.actor;
    const reference = new a.constructor(a.world.core, a.scale, 'Mouth');
    // Clone the state at the first measured frame, including the exact
    // neutral ticks before the keyboard press, via a launch-time input log.
    const times = [];
    let last = performance.now(),
      splits = 0,
      maxError = 0,
      frame = 0,
      roll = 0;
    try {
      for (let i = 0; i < a.step; i++) {
        reference.throttle = +(i >= window.driveTick);
        reference.advance(c.flight.omega);
      }
      while (a.axial < 7960) {
        await new Promise(requestAnimationFrame);
        if (
          c.error() ||
          a !== c.actorView.actor ||
          !c.air() ||
          !c.water() ||
          !c.clouds() ||
          !c.models()
        )
          throw Error(c.error() || 'Boat or environment lost');
        const now = performance.now();
        times.push(now - last);
        last = now;
        while (reference.step < a.step) reference.advance(c.flight.omega);
        if (a.world.stateHash !== reference.world.stateHash)
          throw Error('Diverged on tick ' + a.step);
        maxError = Math.max(maxError, Math.abs(a.immersion - 0.22));
        // A level image has the screen right vector tangent to the wall.
        const m = c.engine.camera.matrixWorld.elements;
        const phase = (a.station - c.shift) / 3200;
        const angle =
          (1 - c.flat()) * Math.atan2(Math.sin(phase), Math.cos(phase));
        roll = Math.max(
          roll,
          Math.abs(m[1] * Math.cos(angle) - m[2] * Math.sin(angle)),
        );
        if (m[5] * Math.cos(angle) - m[6] * Math.sin(angle) <= 0)
          throw Error('Inverted horizon');
        if (c.actorView.meshes[1].visible) splits++;
        const t = (frame++ % 240) / 240;
        c.scrub((1 - Math.cos(t * 2 * Math.PI)) / 2);
        if (frame % 120 === 0) c.placeCut(false);
        else c.seam.set(t * 360);
        if (a.step > 2000 || frame > 10000) throw Error('No lake arrival');
      }
      times.sort((a, b) => a - b);
      return {
        frames: frame,
        splits,
        maxError,
        roll,
        ms50: times[Math.floor(frame * 0.5)],
        ms95: times[Math.floor(frame * 0.95)],
        ticks: a.step,
        hash: a.world.stateHash.toString(16),
        distance: a.distance,
        speed: a.speed,
        flow: a.current,
      };
    } finally {
      reference.dispose();
    }
  });
  await page.keyboard.up('w');
  console.log(result);
  fs.writeFileSync(
    dir + '/boat.json',
    JSON.stringify({ info, result }, null, 2),
  );
  assert.ok(
    result.frames > 240 &&
      result.splits > 0 &&
      result.maxError < 0.015 &&
      result.distance >= 135 &&
      result.flow === 0 &&
      result.roll < 0.001,
  );
  await click('Flat map');
  await click('Center here');
  await page.waitForFunction(() => lab.flat() === 1);
  await page.screenshot({ path: dir + '/flat.jpg' });
  await click('Cylinder');
  await click('Mouth');
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  await page.waitForFunction(() => lab.actorView.actor.heading > 2.16);
  await page.keyboard.up('a');
  await page.waitForFunction(
    () =>
      lab.actorView.actor.clearance < 0.04 && lab.actorView.actor.speed < 0.1,
  );
  await page.screenshot({ path: dir + '/bank.jpg' });
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await page.waitForFunction(
    () => lab.actorView.actor.clearance > 1 && lab.actorView.actor.speed > 3,
  );
  await page.keyboard.up('s');
};
