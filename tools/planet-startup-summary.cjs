// Compact the paired navigation results without combining instrumented flights with startup.
const fs = require('node:fs');
const dir = 'artifacts/094/startup/' + (process.argv[2] || 'paired');
const rows = [],
  flights = [];
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const report = JSON.parse(fs.readFileSync(dir + '/' + file, 'utf8'));
  const [seed, mode, load] = file.slice(0, -5).split('-');
  if (report.frames) {
    const slow = report.frames.filter((f) => f.wall > 1000 / 60);
    const worst = report.frames.reduce((a, b) => (b.wall > a.wall ? b : a));
    flights.push({
      seed,
      selector: report.clipmap ? 'clipmap' : 'quadtree',
      frames: report.frames.length,
      slow: slow.length,
      rafLate: slow.filter((f) => f.rafGap > 1000 / 60).length,
      delayedQueue: slow.filter((f) => f.previousDone > 1000 / 60).length,
      cpuLate: slow.filter((f) => f.cpu > 1000 / 60).length,
      gpuLate: report.gpuCheck?.passed ? report.gpuTotal.samples.filter((ms) => ms > 1000 / 60).length : undefined,
      peakGpu: report.gpuCheck?.passed ? Math.max(...report.gpuTotal.samples) : undefined,
      p95: report.summary.wallP95Ms,
      verdict: report.summary.verdict,
      worst: worst.wall,
      untilTick: worst.tick - worst.last,
      cpu: worst.cpu,
      land: worst.land,
      previousDone: worst.previousDone,
      rafGap: worst.rafGap,
      longestTask: worst.events?.[0]?.[1],
    });
    continue;
  }
  const { trace: t, costs, tasks, pipelines } = report;
  const asynchronous = pipelines.filter((p) => p.end);
  rows.push({
    seed,
    mode,
    load,
    air: report.airMs,
    cells: t.cellsMs,
    sampling: t.heightsMs,
    shaping: t.shapeMs,
    sites: costs.searchMs,
    work: costs.readyMs,
    terrain: t.rendered,
    combined: t.combined,
    compiles: asynchronous.length,
    overlap: asynchronous.length < 2 ? 0 : Math.max(0, Math.min(asynchronous.at(-2).end, asynchronous.at(-1).end) - asynchronous.at(-1).start),
    longestTask: Math.max(0, ...tasks.map((t) => t[1])),
    hash: report.hash,
  });
}
for (const data of [rows, flights]) {
  if (data.length)
    console.table(
      data.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v]),
        ),
      ),
    );
}
