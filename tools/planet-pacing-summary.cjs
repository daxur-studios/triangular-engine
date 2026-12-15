// Read one complete experiment. Never pool traced and untraced results.
const fs = require('node:fs');
const budget = 1000 / 60;
const percentile = (values, p) => [...values].sort((x, y) => x - y)[Math.ceil(values.length * p) - 1];
const ms = (value) => (value == null ? undefined : +value.toFixed(2));

function stalls(row) {
  const { frames, callbacks, stamps } = row;
  const result = [];
  for (const [i, f] of frames.entries()) {
    if (f.wall <= budget) continue;
    // A callback recorded later in the same animation frame can straddle a
    // render boundary. Require a majority of its gap inside the slow interval.
    let gap = 0,
      stampGap = 0;
    for (let j = 1; j < callbacks.length; j++) {
      const delta = callbacks[j] - callbacks[j - 1];
      const overlap = Math.min(f.end, callbacks[j]) - Math.max(f.last, callbacks[j - 1]);
      if (delta > gap && overlap > delta / 2) {
        gap = delta;
        stampGap = stamps[j] - stamps[j - 1];
      }
    }
    const lane = (name) => f.lanes?.find((l) => l.name === name);
    result.push({
      round: row.round,
      frame: i + 1,
      wall: ms(f.wall),
      wait: ms(f.tick - f.last),
      cpu: ms(f.cpu),
      raf: ms(gap),
      stamp: ms(stampGap),
      done: i && frames[i - 1].done != null ? ms(frames[i - 1].done - f.last) : undefined,
      hud: row.changes?.some((t) => t >= f.last && t < f.end),
      main: ms(f.events?.[0]?.[1]),
      gpuGap: ms(lane('CrGpuMain')?.maxGap),
      vizGap: ms(lane('VizCompositorThread')?.maxGap),
      vsync: lane('GpuVSyncThread')?.count,
      raster: lane('CrGpuMain')?.longest.find(([name]) => name === 'RendererRasterWorker')?.[1],
    });
  }
  return result;
}

function summarize(rows) {
  const frames = rows.flatMap((r) => r.frames);
  const delays = rows.map(stalls);
  const slow = delays.flat();
  const wall = frames.map((f) => f.wall);
  const gpu = rows.flatMap((r) => (r.gpuCheck?.passed ? r.gpuTotal.samples : []));
  return {
    ...(rows[0].timeline
      ? {
          bothGaps: slow.filter((f) => f.gpuGap > budget && f.vizGap > budget && f.vsync > 1).length,
          rasterOver: slow.filter((f) => f.raster > budget).length,
        }
      : {}),
    n: frames.length,
    over: slow.length,
    beforeTickPct: slow.length
      ? ms((100 * slow.reduce((s, f) => s + f.wait, 0)) / slow.reduce((s, f) => s + f.wall, 0))
      : undefined,
    rounds: delays.map((s) => s.length).join('/'),
    p95: ms(percentile(wall, 0.95)),
    p99: ms(percentile(wall, 0.99)),
    max: ms(Math.max(...wall)),
    excess: ms(wall.reduce((sum, t) => sum + Math.max(0, t - budget), 0)),
    cpu95: ms(
      percentile(
        frames.map((f) => f.cpu),
        0.95,
      ),
    ),
    gpu95: ms(percentile(gpu, 0.95)),
    gpuMax: gpu.length ? ms(Math.max(...gpu)) : undefined,
    waitOver: slow.filter((f) => f.wait > budget).length,
    cpuOver: slow.filter((f) => f.cpu > budget).length,
    rafOver: slow.filter((f) => f.raf > budget).length,
    doneOver: slow.filter((f) => f.done > budget).length,
  };
}

function report(dir) {
  const read = (file) => JSON.parse(fs.readFileSync(dir + '/' + file + '.json', 'utf8'));
  const meta = read('meta');
  if (!meta.complete) throw Error('Incomplete experiment');
  console.log(meta);
  const cases = {},
    details = [],
    windows = [];
  for (const motion of ['blank', 'clear', 'still', 'zoom']) {
    const variants = ['blank', 'clear'].includes(motion) ? ['none'] : ['live', 'frozen', 'hidden'];
    if (meta.traced && motion === 'zoom') variants.push('limited');
    for (const hud of variants) {
      const key = motion + '-' + hud;
      const rows = Array.from({ length: meta.rounds }, (_, i) => read(i + 1 + '-' + key));
      for (const r of rows) {
        if (
          r.frames.length !== meta.count ||
          Boolean(r.timeline) !== meta.traced ||
          (r.adapterInfo && r.adapterInfo[0] !== meta.env['gpu.vendor'])
        )
          throw Error('Mismatched window ' + key);
        windows.push({
          key,
          round: r.round,
          cpu: ms(r.cpuLoad),
          gpu: r.gpuCheck?.passed,
          verdict: r.summary?.verdict,
          invalid: r.summary?.invalidReasons.join(','),
          fpsChanges: r.changes?.length,
          slider: r.sliderChanges,
          paint: r.timeline?.Paint?.count,
          paintMs: ms(r.timeline?.Paint?.total),
          layoutMs: ms(r.timeline?.Layout?.total),
        });
        details.push(...stalls(r).map((f) => ({ key, ...f })));
      }
      cases[key] = summarize(rows);
    }
  }
  const planet = details.filter((r) => /^(still|zoom)-/.test(r.key));
  const total = {
    slow: planet.length,
    beforeTickPct: planet.length
      ? ms((100 * planet.reduce((s, f) => s + f.wait, 0)) / planet.reduce((s, f) => s + f.wall, 0))
      : undefined,
    bothGaps: meta.traced
      ? planet.filter((f) => f.gpuGap > budget && f.vizGap > budget && f.vsync > 1).length
      : undefined,
    rasterOver: meta.traced ? planet.filter((f) => f.raster > budget).length : undefined,
  };
  console.log('Planet slow intervals', total);
  console.table(cases);
  console.table(windows);
  console.table(details.sort((a, b) => b.wall - a.wall).slice(0, 15));
  fs.writeFileSync(dir + '/summary.json', JSON.stringify({ meta, total, cases, windows, details }, null, 2));
}
if (require.main === module) report('artifacts/094/pacing/' + process.argv[2]);
module.exports = { summarize, stalls };
