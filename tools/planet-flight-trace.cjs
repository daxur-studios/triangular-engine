// Diagnostic only. Correlate long render intervals with Chrome tasks and GC.
const fs = require('node:fs');
module.exports = async function flight(page, cdp, path, clipmap) {
  const data = await trace(cdp, () => measureFlight(page, clipmap), process.argv.includes('--gpu-trace'));
  const slow = data.frames.filter((f) => f.wall > 16.67);
  fs.writeFileSync(path + '-flight.json', JSON.stringify(data));
  console.log(
    'slow',
    slow.length,
    slow
      .sort((a, b) => b.wall - a.wall)
      .slice(0, 3)
      .map((f) => [f.wall, f.cpu, f.land, JSON.stringify(f.events?.slice(0, 6))]),
  );
};

function measureFlight(page, clipmap) {
  return page.evaluate(async (clipmap) => {
    const c = ng.getComponent(document.querySelector('app-planet-showcase'));
    c.rings.set(clipmap);
    const frames = [],
      sampler = c.engine.fpsController.frameSampler;
    let before = 0,
      last = 0,
      tick = 0,
      raf = 0;
    const callbacks = [];
    function record() {
      callbacks.push(performance.now());
      raf = requestAnimationFrame(record);
    }
    record();
    const ticks = c.engine.tick$.subscribe(() => (tick = performance.now()));
    const start = c.engine.beforeRender$.subscribe(() => (before = performance.now()));
    const queue = c.engine.renderer.backend.device.queue;
    const next = () =>
      new Promise((resolve) => {
        const sub = c.engine.renderComplete$.subscribe(() => {
          sub.unsubscribe();
          resolve(performance.now());
        });
      });
    try {
      for (let i = 0; i < 120; i++) {
        c.seek(0.5 + 0.5 * Math.cos((2 * Math.PI * i) / 120));
        await next();
      }
      performance.clearMarks('flight-anchor');
      performance.mark('flight-anchor');
      last = performance.now();
      sampler.start();
      for (let i = 1; i <= 1440; i++) {
        c.seek(0.5 + 0.5 * Math.cos((2 * Math.PI * i) / 360));
        const end = await next(),
          land = c.land().terrain();
        if (c.activeRings() !== clipmap || !land.object.visible || !c.sea().terrain().object.visible)
          throw Error('Flight selector or visibility changed');
        const frame = {
          last,
          tick,
          before,
          end,
          wall: end - last,
          cpu: end - tick,
          land: land.selectionMs,
          leaves: land.stats.drawn,
          gpuCount: sampler.gpuSamples.length,
        };
        frames.push(frame);
        // An observation of queue completion in JS is an upper bound, not GPU time.
        queue.onSubmittedWorkDone().then(() => (frame.done = performance.now()));
        last = end;
      }
    } finally {
      start.unsubscribe();
      ticks.unsubscribe();
      cancelAnimationFrame(raf);
    }
    const { gpuPasses, ...summary } = sampler.stop();
    await queue.onSubmittedWorkDone();
    for (let i = 1; i < frames.length; i++) {
      const f = frames[i];
      f.previousDone = frames[i - 1].done - f.last;
      f.rafGap = callbacks.reduce(
        (max, t, j) =>
          j && t >= f.last && callbacks[j - 1] < f.end ? Math.max(max, t - callbacks[j - 1]) : max,
        0,
      );
    }
    return {
      clipmap,
      callbacks,
      gpu: sampler.gpuSamples,
      gpuTotal: gpuPasses?.total,
      gpuCheck: gpuPasses?.selfTest,
      anchor: performance.getEntriesByName('flight-anchor')[0].startTime,
      frames,
      summary,
      tasks,
    };
  }, clipmap);
}

module.exports.trace = trace;
async function trace(cdp, run, detailed) {
  const events = [];
  const collect = ({ value }) => events.push(...value);
  await cdp.send('Tracing.start', {
    categories:
      'devtools.timeline,blink.user_timing,v8,disabled-by-default-v8.gc,toplevel' +
      (detailed ? ',gpu,viz,benchmark' : ''),
  });
  cdp.on('Tracing.dataCollected', collect);
  let data, status;
  try {
    try {
      data = await run();
    } finally {
      const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end');
      status = await done;
    }
  } finally {
    cdp.off('Tracing.dataCollected', collect);
  }
  if (status?.dataLossOccurred) throw Error('Incomplete Chrome trace');
  const a = events.find((e) => e.name === 'flight-anchor');
  const slow = data.frames.filter((f) => f.wall > 1000 / 60);
  if (!a) throw Error('Missing flight anchor');
  for (const f of slow) {
    f.events = events
      .filter(
        (e) =>
          e.pid === a.pid &&
          e.tid === a.tid &&
          e.dur >= 500 &&
          e.ts + e.dur >= a.ts + (f.last - data.anchor) * 1000 &&
          e.ts < a.ts + (f.end - data.anchor) * 1000,
      )
      .sort((x, y) => y.dur - x.dur)
      .slice(0, 15)
      .map((e) => [
        e.name,
        e.dur / 1000,
        (e.ts - a.ts) / 1000 + data.anchor - f.last,
        e.args?.data?.functionName,
      ]);
  }
  data.timeline = {};
  const first = a.ts + (data.frames[0].last - data.anchor) * 1000;
  const last = a.ts + (data.frames.at(-1).end - data.anchor) * 1000;
  for (const e of events) {
    if (e.ts < first || e.ts >= last || !e.dur) continue;
    if (
      e.pid === a.pid &&
      e.tid === a.tid &&
      ['Paint', 'UpdateLayoutTree', 'Layout', 'PrePaint', 'MajorGC', 'MinorGC'].includes(e.name)
    ) {
      const bucket = (data.timeline[e.name] ??= { count: 0, total: 0, max: 0 });
      bucket.count++;
      bucket.total += e.dur / 1000;
      bucket.max = Math.max(bucket.max, e.dur / 1000);
    }
  }
  if (detailed) {
    const names = new Map(events.filter((e) => e.name === 'thread_name').map((e) => [e.tid, e.args.name]));
    const device = events.filter((e) => /GPU|Gpu|Viz|Compositor/.test(names.get(e.tid)) && e.ts);
    // Keep only the longest overlapping tasks and gaps in browser activity.
    // Timestamps are relative to the preceding submitted frame, in ms.
    const lanes = new Map();
    for (const event of device) {
      const id = event.tid;
      if (!lanes.has(id)) lanes.set(id, []);
      lanes.get(id).push(event);
    }
    data.lanes = Array.from(lanes, ([id, list]) => {
      list.sort((x, y) => x.ts - y.ts);
      const counts = new Map();
      for (const e of list) counts.set(e.name, 1 + (counts.get(e.name) || 0));
      return [id, names.get(id), list.length, [...counts].sort((x, y) => y[1] - x[1]).slice(0, 15)];
    });
    for (const f of slow) {
      f.lanes = [];
      const from = a.ts + (f.last - data.anchor) * 1000;
      const to = from + f.wall * 1000;
      for (const [id, list] of lanes) {
        const slice = list.filter((e) => e.ts + (e.dur || 0) >= from && e.ts < to);
        if (!slice.length && (list[0].ts > from || list.at(-1).ts < to)) continue;
        let idle = 0,
          cursor = from;
        for (const e of slice) {
          idle = Math.max(idle, e.ts - cursor);
          cursor = Math.max(cursor, e.ts + (e.dur || 0));
        }
        f.lanes.push({
          id,
          name: names.get(id),
          count: slice.length,
          maxGap: Math.max(idle, to - cursor) / 1000,
          longest: slice
            .filter((e) => e.dur > 500)
            .sort((x, y) => y.dur - x.dur)
            .slice(0, 6)
            .map((e) => [e.name, e.dur / 1000, (e.ts - from) / 1000]),
        });
      }
    }
  }
  return data;
}
