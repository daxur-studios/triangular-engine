import { surveyWarnings } from './triangular-test-summary.mjs';

/** Exact saves expected from the page. An unfiltered suite is a single session (including A/B rounds). */
export function expectedSaves({ url, suite, version }) {
  const raw = new URL(url).searchParams.get('testCases');
  if (raw === null) return [{ suite, version }];
  const seen = new Set();
  return raw.split(',').map((name) => {
    const qualified = /^([a-z0-9][a-z0-9-]*)@([1-9][0-9]*)\/(.+)$/.exec(name);
    const save = qualified ? { suite: qualified[1], version: Number(qualified[2]), scenario: qualified[3] } : { suite, version, scenario: name };
    const key = JSON.stringify(save);
    if (!name || seen.has(key) || seen.size >= 50) throw new Error('testCases requires 1–50 distinct cases');
    seen.add(key);
    return save;
  });
}

/** Keep partial batches visible. A duplicate, unrelated run or partial index write never fills a missing slot. */
export function collectJob(text, options) {
  const expected = expectedSaves(options);
  const rows = [];
  const missing = [];
  const history = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (row?.file && row.runId) history.push(row);
    } catch { /* index may be mid-append */ }
  }
  const mine = history.filter(r => (r.jobId ?? String(r.runId).split('.')[0]) === options.jobId &&
    r.profile === options.profile && r.mode === options.mode && r.repetitions === options.repetitions &&
    r.load === (options.noisy ? 'noisy' : 'clean'));
  for (const save of expected) {
    const row = mine.find(r => r.suite === save.suite && r.version === save.version &&
      (!save.scenario || (Object.keys(r.cases ?? {}).length === 1 && Object.hasOwn(r.cases, save.scenario))));
    if (row) rows.push(row);
    else missing.push(save);
  }
  return { rows, missing, history };
}

/** Timing failure is never silently green. Functional checks can still succeed alongside inconclusive timing. */
export function jobIssues(row, required, load) {
  const issues = required === 'auto' ? [] : surveyWarnings(row);
  if (row.status !== 'completed' && !(required === 'functional' && row.status === 'inconclusive')) issues.push('status: ' + row.status);
  if (row.automatedVerdict !== 'pass' && !(required === 'performance' && row.automatedVerdict === 'not-run')) issues.push('automation: ' + row.automatedVerdict);
  if (!Object.keys(row.cases ?? {}).length || row.complete === false) issues.push('incomplete case coverage');
  if (row.errors?.length) issues.push(...row.errors);
  if (row.visualReview === 'rejected') issues.push('visual review rejected');
  if (row.performanceVerdict === 'fail' || (required === 'performance' && row.performanceVerdict !== 'pass')) issues.push('performance: ' + row.performanceVerdict);
  if (required === 'performance') {
    if (row.load !== 'clean' || load?.condition !== 'clean' || !load.cpuSamples || (!row.cpuOnly && !load.gpuSamples) || load.categories?.includes('game')) issues.push('clean load unverified');
    if (!row.complete || !row.evidence?.context) issues.push('measurement context unverified');
    if (row.performanceNotes?.length) issues.push(...row.performanceNotes);
    if (row.machine?.warnings?.length) issues.push(...row.machine.warnings);
    if (!row.cpuOnly && (row.profile === 'headless-hardware' || !row.gpuDescription || row.gpuDescription === 'unknown' || row.machine?.gpuSampling !== 'ok')) issues.push('GPU evidence unverified');
  }
  return issues;
}
