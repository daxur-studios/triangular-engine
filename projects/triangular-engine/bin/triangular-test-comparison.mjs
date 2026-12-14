import { createHash } from 'node:crypto';

const known = value => typeof value === 'string' && value.trim() && !/^(unknown|unavailable)$/i.test(value);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);

/** Capture compatibility at save time. Never infer missing conditions from legacy index lines. */
export function indexEvidence(run) {
  const env = run.environment ?? {};
  const cpuOnly = env.evidence === 'cpu-only';
  const gpuDescription = env['gpu.description'];
  const browser = env.jsEngine;
  const complete = !!run.suite?.scenarios?.length && Number.isInteger(run.repetitions) && run.repetitions > 0 &&
    run.cases?.length === run.suite.scenarios.length * run.repetitions &&
    run.suite.scenarios.every(({ id }) => {
      const repetitions = new Set(run.cases.filter(c => c.scenario.id === id && c.status === 'completed' &&
        Number.isInteger(c.repetition) && c.repetition >= 1 && c.repetition <= run.repetitions).map(c => c.repetition));
      return repetitions.size === run.repetitions;
    });
  const result = { complete, gpuDescription, browser, cpuOnly };
  if (!complete || !known(browser) || (!cpuOnly && (![gpuDescription, env['gpu.vendor'], env['gpu.backend'], env.viewport].every(known) ||
      !(env.devicePixelRatio > 0) || /swiftshader|llvmpipe|software/i.test(gpuDescription)))) return result;
  const context = hash([browser, cpuOnly, cpuOnly ? null : [gpuDescription, env['gpu.vendor'], env['gpu.backend'],
    env['gpu.device'], env['gpu.architecture'], env.viewport, env.devicePixelRatio, env.quality]]);
  const scenarios = Object.fromEntries(run.suite.scenarios.map(s => [s.id, hash([s.settings, s.durationMs, s.warmupMs, s.quickMs, s.window, s.prelude])]));
  const sources = new Map();
  for (const c of run.cases) {
    for (const m of c.metrics ?? []) {
      const key = JSON.stringify([c.scenario.id, m.name + ' (' + m.unit + ')']);
      const previous = sources.get(key);
      sources.set(key, known(m.source) && known(m.unit) && (!sources.has(key) || m.source === previous) ? m.source : null);
    }
  }
  return { ...result, evidence: { context, scenarios, sources: Object.fromEntries(sources) } };
}

function exclusion(row) {
  if (!['clean', 'noisy'].includes(row.load)) return 'Load unknown.';
  if (!row.complete || !row.evidence) return 'Missing case or environment evidence.';
  if (row.status !== 'completed' || row.automatedVerdict === 'fail' || row.errors?.length ||
      row.performanceVerdict === 'inconclusive' || row.visualReview === 'rejected') return 'Incomplete or invalid run.';
  return undefined;
}

function timingExclusion(row, load) {
  if (row.load === 'noisy') return 'Noisy run. Repeat clean for timing.';
  if (!row.cpuOnly && (row.profile === 'headless-hardware' || row.machine?.gpuSampling !== 'ok')) return 'Hardware timing unverified.';
  if (row.machine?.warnings?.length) return 'Machine warnings: ' + row.machine.warnings.join(', ');
  if (load?.condition !== 'clean' || !load.cpuSamples || (!row.cpuOnly && !load.gpuSamples) ||
      load.categories?.includes('game')) return 'Clean measurement unverified.';
  return undefined;
}

const validMetric = m => m?.n > 0 && Number.isFinite(m.med) && Number.isFinite(m.p95);

/** One earlier measurement per scenario and metric. Advisory history never updates approved references. */
export function comparisonFor(row, history, readLoad, filter = '') {
  const reason = exclusion(row);
  if (reason) return { reason, metrics: [] };
  const timingReason = timingExclusion(row, readLoad(row.file));
  const earlier = history.filter(r => r.file !== row.file && r.runId !== row.runId && r.suite === row.suite &&
    r.version === row.version && r.profile === row.profile && r.mode === row.mode && r.repetitions === row.repetitions &&
    r.evidence?.context === row.evidence.context && Date.parse(r.startedAt) < Date.parse(row.startedAt) &&
    r.load === row.load && r.performanceVerdict !== 'fail' && !exclusion(r))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const timed = timingReason ? [] : earlier.filter(r => !timingExclusion(r, readLoad(r.file)));
  const metrics = [];
  for (const [id, item] of Object.entries(row.cases ?? {})) {
    if (item.invalid?.length || item.failed?.some(f => !f.startsWith('PERF '))) continue;
    for (const [key, current] of Object.entries(item.metrics ?? {})) {
      const sourceKey = JSON.stringify([id, key]);
      const source = row.evidence.sources[sourceKey];
      if (!key.includes(filter) || !validMetric(current) || !source) continue;
      // Only non-timing observations are useful under variable background load.
      const diagnostic = /\((count|px|luma|luma\/255|checks|triangles|calls|calls\/frame|triangles\/frame)\)$/.test(key);
      const base = (diagnostic ? earlier : timed).find(r => {
        const past = r.cases?.[id];
        return past && !past.failed?.length && !past.invalid?.length && validMetric(past.metrics?.[key]) &&
          r.evidence.scenarios[id] === row.evidence.scenarios[id] && r.evidence.sources[sourceKey] === source;
      });
      if (!base) continue;
      const before = base.cases[id].metrics[key];
      metrics.push({ id, key, file: base.file, runId: base.runId, baseMedian: before.med, baseP95: before.p95,
        median: current.med, p95: current.p95, ...(before.med ? { change: (current.med - before.med) / before.med } : {}) });
    }
  }
  if (timingReason) return { metrics, reason: timingReason };
  return metrics.length ? { metrics } : { metrics, reason: 'No earlier compatible scenario and metric.' };
}
