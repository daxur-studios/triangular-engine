#!/usr/bin/env node
// Turns a saved standard result into the committed baseline JSON of a suite (`TestSuite.baseline`).
//   node projects/triangular-engine/bin/triangular-test-baseline.mjs <result.json> [--metrics a,b] > baseline.json
// --tolerance name=rel[,abs] (repeatable) writes TestBaseline.tolerances, e.g. --tolerance timeUs=0.15,2
// Mirrors `baselineFromRun` of `triangular-engine/testing`; keep the two in step.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const round = (n) => Math.round(n * 10_000) / 10_000;
const middle = (values) => { const x = [...values].sort((a, b) => a - b); return round(x[Math.min(x.length - 1, Math.max(0, Math.ceil(x.length * 0.5) - 1))]); };

/** Completed cases without a validity issue only; repetitions of a scenario are combined by their median. */
export function baselineFromRun(run, { metrics, tolerances } = {}) {
  if (run.load === 'noisy' || (run.profile && run.load !== 'clean') || (run.status && run.status !== 'completed') ||
      run.automatedVerdict === 'fail' || ['fail', 'inconclusive'].includes(run.performanceVerdict) || run.machine?.warnings?.length) {
    throw new Error('A baseline needs a clean, completed result without failed checks or machine warnings');
  }
  const found = {};
  for (const c of run.cases ?? []) {
    if (c.status !== 'completed' || c.validityIssues?.length) continue;
    for (const m of c.metrics ?? []) {
      if (!m.summary || (metrics && !metrics.includes(m.name))) continue;
      const entry = ((found[c.scenario.id] ??= {})[m.name] ??= { median: [], p95: [], unit: m.unit, source: m.source });
      if (entry.unit !== m.unit || entry.source !== m.source) throw new Error('Mixed metric units or sources');
      entry.median.push(m.summary.median);
      entry.p95.push(m.summary.p95);
    }
  }
  const cases = {};
  for (const [id, byMetric] of Object.entries(found)) {
    cases[id] = Object.fromEntries(Object.entries(byMetric).map(([name, s]) => [name, { median: middle(s.median), p95: middle(s.p95), unit: s.unit, source: s.source }]));
  }
  const gpu = run.environment?.['gpu.description'];
  const engine = run.environment?.jsEngine;
  return {
    runId: run.runId, recordedAt: run.startedAt, mode: run.mode ?? 'standard', ...(typeof gpu === 'string' && gpu ? { gpu } : {}),
    ...(run.profile ? { profile: run.profile } : {}), ...(run.load ? { load: run.load } : {}),
    gpuBackend: run.environment?.['gpu.backend'], viewport: run.environment?.viewport, devicePixelRatio: run.environment?.devicePixelRatio,
    ...(typeof engine === 'string' && engine ? { jsEngine: engine } : {}), ...(tolerances ? { tolerances } : {}), cases,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--metrics');
  const metrics = at >= 0 ? args[at + 1]?.split(',').filter(Boolean) : undefined;
  const tolerances = {};
  args.forEach((arg, i) => {
    if (arg !== '--tolerance') return;
    const [name, values = ''] = (args[i + 1] ?? '').split('=');
    const [rel, abs] = values.split(',').map((v) => (v === '' ? undefined : Number(v)));
    if (name) tolerances[name] = { ...(rel !== undefined ? { rel } : {}), ...(abs !== undefined ? { abs } : {}) };
  });
  const file = args.find((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--metrics' && args[i - 1] !== '--tolerance');
  if (!file) { console.error('usage: triangular-test-baseline <result.json> [--metrics a,b]'); process.exit(2); }
  let baseline;
  try { baseline = baselineFromRun(JSON.parse(readFileSync(file, 'utf8')), { metrics, tolerances: Object.keys(tolerances).length ? tolerances : undefined }); }
  catch (error) { console.error(error.message); process.exit(1); }
  if (!Object.keys(baseline.cases).length) { console.error('No valid completed case with metric summaries in that result.'); process.exit(1); }
  console.log(JSON.stringify(baseline, null, 2));
}
