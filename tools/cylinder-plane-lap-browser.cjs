const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function planeLap(page, dir, info) {
  const result = await page.evaluate(async () => {
    const c = window.lab;
    await c.resetFlight();
    c.sortie('Lap');
    const a = c.actorView.actor, ring = a.ground.circumference;
    const rows = [], windows = [60, 180, 300];
    let normal = 0, index = 0, frame = 0, previous = performance.now();
    const start = previous;
    c.scrub(0);
    c.seam.set(0);
    const sampler = c.engine.fpsController.frameSampler;
    sampler.start();
    let metrics;
    try {
      await new Promise((resolve, reject) => {
        const sub = c.engine.renderComplete$.subscribe(({ renderedAt }) => {
          try {
            if (c.error() || c.actorView.actor !== a || !c.clouds() || !c.air() || !c.water() || !c.models())
              throw Error(c.error() || 'Lost live aircraft or environment');
            const angle = a.lapDistance / ring * 360;
            if (index < windows.length && angle >= windows[index]) {
              normal = 120;
              index++;
            }
            const accelerated = normal === 0;
            rows.push([renderedAt - previous, c.cpu, angle, c.flat(), c.seam(), accelerated, a.clearance, a.broken]);
            previous = renderedAt;
            if (a.stopped || a.paused || a.broken || renderedAt - start > 420000) {
              sub.unsubscribe();
              if (!a.stopped || a.broken || angle < 360) throw Error('Flight failed at ' + angle + '°');
              resolve();
              return;
            }
            if (normal) normal--;
            else for (let i = 0; i < 15 && !a.stopped && !a.paused; i++) a.advance(c.flight.omega);
            frame++;
            c.scrub((1 - Math.cos(frame * 2 * Math.PI / 240)) / 2);
            c.seam.set((frame * 360 / 197) % 360);
          } catch (e) { sub.unsubscribe(); reject(e); }
        });
      });
    } finally { metrics = sampler.stop(); }
    return {
      angle: a.lapDistance / ring * 360, stopped: a.stopped, broken: a.broken,
      touchdown: a.touchdown, sink: a.sink, rebound: a.rebound,
      elapsed: (performance.now() - start) / 1000, rows,
      gpu: metrics.gpuPasses?.total && { count: metrics.gpuPasses.total.count, medianMs: metrics.gpuPasses.total.medianMs, p95Ms: metrics.gpuPasses.total.p95Ms },
      verdict: metrics.verdict, issues: metrics.invalidReasons,
    };
  });
  const { rows, ...summary } = result;
  function describe(samples) {
    const times = samples.map(r => r[0]).sort((a,b) => a-b);
    const q = p => times[Math.ceil(p * times.length) - 1];
    return { frames: times.length, medianMs: q(.5), p95Ms: q(.95), worstMs: q(1),
      over16ms: times.filter(t => t > 1000/60).length };
  }
  summary.normal = describe(rows.filter(r => !r[5]));
  summary.accelerated = describe(rows.filter(r => r[5]));
  fs.writeFileSync(dir + '/plane-lap.json', JSON.stringify({ info, ...summary,
    columns: ['intervalMs','cpuMs','degrees','flat','seam','accelerated','clearance','broken'], rows }));
  console.log(JSON.stringify(summary));
  assert.equal(summary.normal.frames, 360);
  assert.ok(summary.stopped && !summary.broken && summary.angle >= 360);
};
