import type { MockInstance } from 'vitest';
import { MAX_FOCUS_RETRIES, nearestRankPercentile, summarizeTestSamples, TestSession, waitForTest } from './test-session';
import type { TestCaseRecording, TestCaseThumbnails, TestObservation, TestRunAdapter, TestRunOptions, TestSuite } from './test-contracts';
import { MAX_CASE_THUMBNAILS, MAX_RUN_THUMBNAIL_BYTES, MAX_THUMBNAIL_BYTES } from './test-thumbnails';
import { MACHINE_PREPARE_TIMEOUT_MS } from './test-machine';

interface Settings { value: number }
const suite: TestSuite<Settings> = {
  id: 'reference', version: 1, title: 'Reference', purpose: 'functional',
  scenarios: [{ id: 'first', label: 'First', durationMs: 1, settings: { value: 7 } }],
};

describe('TestSession', () => {
  let state: number;
  let adapter: TestRunAdapter<Settings, number>;
  beforeEach(() => {
    state = 3;
    adapter = {
      capture: () => state,
      apply: (scenario) => { state = scenario.settings.value; },
      ready: async () => {},
      measure: async () => ({ metrics: [], checks: [{ name: 'Applied state', passed: state === 7 }] }),
      restore: (snapshot, context) => { expect(context.signal.aborted).toBe(false); state = snapshot; },
    };
  });

  it('repeats resolved inputs and restores the initial state without accepting visual evidence', async () => {
    const result = await new TestSession<Settings, number>().run({ ...suite, requiresVisualReview: true }, adapter,
      { repetitions: 2, profile: 'headless-hardware' });
    expect(result.status).toBe('completed');
    expect(result.cases.length).toBe(2);
    expect(result.automatedVerdict).toBe('pass');
    expect(result.performanceVerdict).toBe('not-run');
    expect(result.visualReview).toBe('pending');
    expect(state).toBe(3);
  });

  it('keeps a partial failure and restores after an action throws', async () => {
    adapter.apply = () => { state = 99; throw new Error('action failure'); };
    const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(result.status).toBe('failed');
    expect(result.cases[0].error).toContain('action failure');
    expect(state).toBe(3);
  });

  it('cancels an in-flight measurement and restores with a fresh signal', async () => {
    const cancel = new AbortController();
    adapter.measure = async (_, context) => { cancel.abort(); await context.wait(1000); return { metrics: [] }; };
    const result = await new TestSession<Settings, number>().run(suite, adapter,
      { repetitions: 1, profile: 'headless-hardware' }, undefined, cancel.signal);
    expect(result.status).toBe('cancelled');
    expect(result.cases[0].status).toBe('cancelled');
    expect(state).toBe(3);
  });

  it('bounds a hung readiness check, restores, and allows a later run', async () => {
    const session = new TestSession<Settings, number>();
    adapter.ready = () => new Promise<void>(() => {});
    const result = await session.run(suite, adapter, { repetitions: 1, profile: 'headless-hardware', timeoutMs: 10 });
    expect(result.status).toBe('failed');
    expect(result.errors.join()).toContain('timed out');
    expect(state).toBe(3);
    adapter.ready = async () => {};
    expect((await session.run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' })).status).toBe('completed');
  });

  it('reports restoration failure even when checks passed', async () => {
    adapter.restore = () => { throw new Error('restore failure'); };
    const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(result.status).toBe('failed');
    expect(result.errors.join()).toContain('Restoration failed');
  });

  it('never treats missing metrics or an unverified headless environment as a performance pass', async () => {
    const result = await new TestSession<Settings, number>().run({ ...suite, purpose: 'performance' }, adapter,
      { repetitions: 1, profile: 'headless-hardware' });
    expect(result.status).toBe('inconclusive');
    expect(result.performanceVerdict).toBe('inconclusive');
    expect(result.cases[0].validityIssues.length).toBe(2);
  });

  it('passes the applied scenario to ready so adapters need not remember it', async () => {
    const seen: string[] = [];
    adapter.ready = async (context, scenario) => { seen.push(`${context.repetition}:${scenario.id}:${scenario.settings.value}`); };
    const multi = { ...suite, scenarios: [...suite.scenarios, { ...suite.scenarios[0], id: 'second', settings: { value: 8 } }] };
    adapter.measure = async () => ({ metrics: [] });
    await new TestSession<Settings, number>().run(multi, adapter, { repetitions: 2, profile: 'headless-hardware' });
    expect(seen).toEqual(['1:first:7', '1:second:8', '2:first:7', '2:second:8']);
  });

  it('requests visual review from the explicit flag or observer profile, independently of suite purpose', async () => {
    for (const purpose of ['functional', 'performance'] as const) {
      const normal = await new TestSession<Settings, number>().run({ ...suite, purpose }, adapter,
        { repetitions: 1, profile: 'headless-hardware' });
      expect(normal.visualReview).toBe('not-required');
      const explicit = await new TestSession<Settings, number>().run({ ...suite, purpose, requiresVisualReview: true }, adapter,
        { repetitions: 1, profile: 'headless-hardware' });
      expect(explicit.visualReview).toBe('pending');
      const observed = await new TestSession<Settings, number>().run({ ...suite, purpose, requiresVisualReview: false }, adapter,
        { repetitions: 1, profile: 'human-observed' });
      expect(observed.visualReview).toBe('pending');
    }
  });

  it('records the machine condition in the result only when one was given', async () => {
    const noisy = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser', load: 'noisy' });
    expect(noisy.load).toBe('noisy');
    const plain = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect('load' in plain).toBe(false);
    await expect(new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser', load: 'loud' as never })).rejects.toBeDefined();
  });

  it('lists an unavailable optional metric without making the performance case inconclusive', async () => {
    const perf: TestSuite<Settings> = { ...suite, purpose: 'performance' };
    const withMetrics = (metrics: TestObservation['metrics']) => {
      adapter.measure = async () => ({ metrics, checks: [{ name: 'Applied state', passed: true }] });
    };
    withMetrics([{ name: 'interval', unit: 'ms', source: 's', samples: [16, 17] },
      { name: 'gpu', unit: 'ms', source: 'none', samples: [], unavailableReason: 'no timestamp query', optional: true }]);
    const ok = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(ok.cases[0].validityIssues).not.toContain('Required metric samples unavailable or invalid');
    expect(ok.cases[0].metrics.map((metric) => metric.name)).toEqual(['interval', 'gpu']);

    withMetrics([{ name: 'gpu', unit: 'ms', source: 'none', samples: [], optional: true }]);
    const onlyOptional = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(onlyOptional.cases[0].validityIssues).toContain('Required metric samples unavailable or invalid');

    withMetrics([{ name: 'interval', unit: 'ms', source: 's', samples: [] }]);
    const missing = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(missing.cases[0].validityIssues).toContain('Required metric samples unavailable or invalid');

    withMetrics([{ name: 'interval', unit: 'ms', source: 's', samples: [16], }, { name: 'gpu', unit: 'ms', source: 'x', samples: [NaN], optional: true }]);
    const invalid = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(invalid.cases[0].validityIssues).toContain('Required metric samples unavailable or invalid');
  });

  it('summarizes each metric with nearest-rank statistics over its finite samples', async () => {
    adapter.measure = async () => ({ metrics: [
      { name: 'interval', unit: 'ms', source: 's', samples: [5, 1, 4, 2, 3, NaN, 10, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] },
      { name: 'gpu', unit: 'ms', source: 'none', samples: [], optional: true },
    ] });
    const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(result.cases[0].metrics[0].summary).toEqual({ count: 20, min: 1, median: 10, p95: 19, max: 20 });
    expect(result.cases[0].metrics[1].summary).toBeUndefined();
  });

  it('uses the nearest rank at the percentile boundaries', () => {
    expect(nearestRankPercentile([1, 2, 3, 4, 10], 0.95)).toBe(10);
    expect(nearestRankPercentile([1, 2, 3, 4, 10], 0.5)).toBe(3);
    expect(nearestRankPercentile([4], 0)).toBe(4);
    expect(nearestRankPercentile([], 0.5)).toBeNaN();
    expect(summarizeTestSamples([NaN, Infinity])).toBeUndefined();
  });

  it('records a visible-profile blur as invalid evidence', async () => {
    adapter.measure = async () => { window.dispatchEvent(new Event('blur')); return { metrics: [] }; };
    const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' });
    expect(result.cases[0].validityIssues).toContain('Page lost focus');
    expect(result.status).toBe('inconclusive');
  });

  it('refuses quick and soak modes for an adapter with fixed-length windows', async () => {
    await expect(new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'headless-hardware', mode: 'quick' }))
      .rejects.toThrow(/use standard mode/);
  });

  it('ends a quick window once its series settle, cuts the warmup and records the window on the case', async () => {
    // A live series: it grows on every read, as frames do, so the second confirming look has new samples to see.
    const samples: number[] = Array(100).fill(1);
    const live = () => { samples.push(...Array(20).fill(1)); return samples; };
    const long = { ...suite, scenarios: [{ ...suite.scenarios[0], durationMs: 10_000, warmupMs: 10_000 }] };
    const quick: TestRunAdapter<Settings, number> = {
      ...adapter, windowModes: true,
      measure: async (scenario, context) => {
        expect(context.mode).toBe('quick');
        await context.measureWindow(scenario, [{ name: 'flat', samples: live }]);
        return { metrics: [] };
      },
    };
    const began = performance.now();
    const result = await new TestSession<Settings, number>().run(long, quick, { repetitions: 1, profile: 'headless-hardware', mode: 'quick' });
    expect(performance.now() - began).toBeLessThan(3000);
    expect(result.mode).toBe('quick');
    expect(result.cases[0].window?.stoppedBy).toBe('settled');
    expect(result.cases[0].window?.samples?.['flat']).toBeGreaterThanOrEqual(100);
  }, 10_000);

  describe('page focus', () => {
    let focused: boolean;
    beforeEach(() => {
      focused = true;
      vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    });

    it('stops a case that loses focus, pauses until the page is back, and redoes it', async () => {
      let attempts = 0;
      const phases: string[] = [];
      adapter.measure = async (_, context) => {
        attempts++;
        if (attempts === 1) {
          focused = false;
          window.dispatchEvent(new Event('blur'));
          setTimeout(() => { focused = true; }, 300);
          await context.wait(5_000);
        }
        return { metrics: [], checks: [{ name: 'Applied state', passed: state === 7 }] };
      };
      const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' },
        (progress) => { if (progress) phases.push(progress.phase); });
      expect(attempts).toBe(2);
      expect(phases).toContain('paused');
      expect(result.cases.length).toBe(1);
      expect(result.cases[0].retries).toBe(1);
      expect(result.cases[0].validityIssues).toEqual([]);
      expect(result.status).toBe('completed');
    }, 10_000);

    it('records the loss once the retries are spent', async () => {
      let attempts = 0;
      adapter.measure = async () => { attempts++; window.dispatchEvent(new Event('blur')); return { metrics: [] }; };
      const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' });
      expect(attempts).toBe(MAX_FOCUS_RETRIES + 1);
      expect(result.cases[0].retries).toBe(MAX_FOCUS_RETRIES);
      expect(result.cases[0].validityIssues).toContain('Page lost focus');
    });

    it('does not wait for a page that was never focused in this run', async () => {
      focused = false;
      const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser' });
      expect(result.cases[0].validityIssues).toContain('Page was not focused');
      expect(result.cases[0].retries).toBeUndefined();
    });
  });

  it('compares the A/B rounds of each group per metric', async () => {
    const ab: TestSuite<Settings> = {
      id: 'ab', version: 1, title: 'A/B', purpose: 'functional', ablation: { feature: 'more', metrics: ['ms'] },
      scenarios: [1, 2, 3, 4].map((round) => ({
        id: `r${round}`, label: `Round ${round}`, durationMs: 1, settings: { value: round % 2 ? 1 : 2 },
        ablation: { group: 'g', arm: round % 2 ? 'A' as const : 'B' as const },
      })),
    };
    adapter.measure = async () => ({ metrics: [{ name: 'ms', unit: 'ms', source: 'test', samples: [state, state, state] }] });
    const result = await new TestSession<Settings, number>().run(ab, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(result.ablations?.length).toBe(1);
    const [outcome] = result.ablations!;
    expect(outcome.group).toBe('g');
    expect(outcome.feature).toBe('more');
    expect(outcome.result.verdict).toBe('slower');
    expect(outcome.result.difference).toBe(1);
    expect(outcome.invalidRounds).toBe(0);
    adapter.measure = async () => ({ metrics: [], checks: [{ name: 'broken', passed: false }] });
    const stopped = await new TestSession<Settings, number>().run(ab, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(stopped.status).toBe('failed');
    expect(stopped.ablations).toBeUndefined();
  });

  it('retains a snapshot of inputs when the caller edits its original suite', async () => {
    const mutable = structuredClone(suite);
    adapter.measure = async () => { (mutable.scenarios[0].settings as Settings).value = 99; return { metrics: [] }; };
    const result = await new TestSession<Settings, number>().run(mutable, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(result.suite.scenarios[0].settings.value).toBe(7);
    expect(result.cases[0].scenario.settings.value).toBe(7);
  });

  it('keeps every failed test and goes on with the next one', async () => {
    adapter.measure = async () => ({ metrics: [], checks: [{ name: 'Expected failure', passed: false }] });
    const result = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 3, profile: 'headless-hardware' });
    expect(result.status).toBe('failed');
    expect(result.automatedVerdict).toBe('fail');
    expect(result.cases.length).toBe(3);
    expect(result.cases.every((item) => !item.checks[0].passed && item.stopReason === 'failed')).toBe(true);
  });

  it('continues after a failed middle test, restoring after each of the three', async () => {
    const three: TestSuite<Settings> = { ...suite, scenarios: ['a', 'b', 'c'].map((id) => ({ id, label: id, durationMs: 1, settings: { value: 7 } })) };
    let restores = 0;
    const restore = adapter.restore;
    adapter.restore = (snapshot, context) => { restores++; return restore(snapshot, context); };
    adapter.measure = async (scenario) => ({ metrics: [], checks: [{ name: 'ok', passed: scenario.id !== 'b' }] });
    const result = await new TestSession<Settings, number>().run(three, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(result.cases.map((item) => [item.scenario.id, item.status])).toEqual([['a', 'completed'], ['b', 'failed'], ['c', 'completed']]);
    expect(restores).toBe(3);
    expect(state).toBe(3);
  });

  it('times out one hung test and runs the rest', async () => {
    const two: TestSuite<Settings> = { ...suite, scenarios: ['a', 'b'].map((id) => ({ id, label: id, durationMs: 1, settings: { value: 7 } })) };
    adapter.ready = (_, scenario) => scenario.id === 'a' ? new Promise<void>(() => {}) : Promise.resolve();
    const result = await new TestSession<Settings, number>().run(two, adapter, { repetitions: 1, profile: 'headless-hardware', timeoutMs: 50 });
    expect(result.cases.map((item) => item.status)).toEqual(['failed', 'completed']);
    expect(result.cases[0].error).toContain('timed out');
    expect(state).toBe(3);
  });

  it('makes a capped window inconclusive, never a pass', async () => {
    const ramp = Array.from({ length: 200 }, (_, i) => i + 1);
    const capped = { ...suite, scenarios: [{ ...suite.scenarios[0], durationMs: 1500, phases: { window: { kind: 'steady' as const, capMs: 1200 } } }] };
    const quick: TestRunAdapter<Settings, number> = {
      ...adapter, windowModes: true,
      measure: async (scenario, context) => { await context.measureWindow(scenario, [{ name: 'ramp', samples: () => ramp }]); return { metrics: [] }; },
    };
    const result = await new TestSession<Settings, number>().run(capped, quick, { repetitions: 1, profile: 'headless-hardware', mode: 'quick' });
    expect(result.cases[0].stopReason).toBe('capped');
    expect(result.cases[0].validityIssues).toContain('Window hit its cap without settling');
    expect(result.status).toBe('inconclusive');
  }, 10_000);

  it('polls a declared prelude settle condition before the window', async () => {
    const declared = { ...suite, scenarios: [{ ...suite.scenarios[0], phases: { prelude: { settle: true, maxMs: 2000 } } }] };
    let polls = 0;
    adapter.settled = () => ++polls >= 3;
    const result = await new TestSession<Settings, number>().run(declared, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(polls).toBe(4);
    expect(result.cases[0].validityIssues).toEqual([]);
    adapter.settled = () => false;
    const stuck = { ...suite, scenarios: [{ ...suite.scenarios[0], phases: { prelude: { settle: true, maxMs: 150 } } }] };
    const late = await new TestSession<Settings, number>().run(stuck, adapter, { repetitions: 1, profile: 'headless-hardware' });
    expect(late.cases[0].validityIssues).toContain('Prelude did not settle within its limit');
  }, 10_000);

  it('rejects simultaneous runs before they can capture or restore each other', async () => {
    const session = new TestSession<Settings, number>();
    let release!: () => void;
    adapter.ready = () => new Promise<void>((resolve) => { release = resolve; });
    const first = session.run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' });
    await expect(session.run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' })).rejects.toThrow('A test is already running');
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await first;
  });

  it('rejects an already aborted wait immediately', async () => {
    const controller = new AbortController();
    controller.abort(new Error('stopped'));
    await expect(waitForTest(1000, controller.signal)).rejects.toThrow('stopped');
  });

  describe('thumbnails', () => {
    const image = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: 'image/webp' });
    let order: string[];
    let received: TestCaseThumbnails[];
    beforeEach(() => {
      order = [];
      received = [];
      const measure = adapter.measure;
      adapter.measure = async (scenario, context) => { order.push('measure'); return measure(scenario, context); };
      adapter.thumbnail = async () => { order.push('thumbnail'); return [image(100)]; };
    });
    const run = (options: Partial<TestRunOptions> = {}, input = suite) => new TestSession<Settings, number>().run(input, adapter,
      { repetitions: 1, profile: 'headless-hardware', onThumbnails: (entry) => { received.push(entry); }, ...options });

    it('asks for a thumbnail once per kept case, after its measurement, and keeps the pixels out of the result', async () => {
      const result = await run({ repetitions: 2 });
      expect(order).toEqual(['measure', 'thumbnail', 'measure', 'thumbnail']);
      expect(received.map((entry) => [entry.scenarioId, entry.repetition, entry.images.length])).toEqual([['first', 1, 1], ['first', 2, 1]]);
      expect(JSON.stringify(result)).not.toContain('"images"');
      expect(result.cases[0].limitations).toEqual([]);
    });

    it('can be turned off, and is skipped without a place to put the pictures', async () => {
      await run({ thumbnails: false });
      await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' });
      expect(order).toEqual(['measure', 'measure']);
      expect(received).toEqual([]);
    });

    it('turns a failing or empty hook into a limitation without failing the case', async () => {
      adapter.thumbnail = async () => { throw new Error('canvas lost'); };
      const failed = await run();
      expect(failed.status).toBe('completed');
      expect(failed.cases[0].limitations).toEqual(['Thumbnail not taken: canvas lost']);
      adapter.thumbnail = async () => undefined;
      expect((await run()).cases[0].limitations).toEqual([]);
      adapter.thumbnail = async () => [];
      expect((await run()).cases[0].limitations).toEqual([]);
      expect(received).toEqual([]);
    });

    it('gives the hook the run\'s abort signal', async () => {
      const cancel = new AbortController();
      let seen: AbortSignal | undefined;
      adapter.thumbnail = async (_, context) => { seen = context.signal; cancel.abort(); await context.wait(1000); return [image(10)]; };
      const result = await new TestSession<Settings, number>().run(suite, adapter,
        { repetitions: 1, profile: 'headless-hardware', onThumbnails: (entry) => { received.push(entry); } }, undefined, cancel.signal);
      expect(seen).toBeDefined();
      expect(result.cases[0].status).toBe('completed');
      expect(result.cases[0].limitations[0]).toContain('Thumbnail not taken');
      expect(result.status).toBe('cancelled');
      expect(received).toEqual([]);
    });

    it('drops pictures over the per-image, per-case and per-run limits and says why', async () => {
      adapter.thumbnail = async () => [image(MAX_THUMBNAIL_BYTES + 1), image(MAX_THUMBNAIL_BYTES), image(0)];
      const result = await run();
      expect(received[0].images.map((blob) => blob.size)).toEqual([MAX_THUMBNAIL_BYTES]);
      expect(result.cases[0].limitations.length).toBe(2);
      expect(result.cases[0].limitations[0]).toContain('over 64 KB');
      // 2 MB / 64 KB = 32 full-size pictures; the 33rd finds the budget used up.
      received = [];
      const many: TestSuite<Settings> = { ...suite, scenarios: Array.from({ length: 33 }, (_, i) => ({ id: `case-${i}`, label: `Case ${i}`, durationMs: 1, settings: { value: 7 } })) };
      adapter.thumbnail = async () => [image(MAX_THUMBNAIL_BYTES)];
      const big = await run({}, many);
      expect(received.length).toBe(MAX_RUN_THUMBNAIL_BYTES / MAX_THUMBNAIL_BYTES);
      expect(big.cases.at(-1)?.limitations[0]).toContain('used up');
      adapter.thumbnail = async () => Array.from({ length: MAX_CASE_THUMBNAILS + 2 }, () => image(10));
      received = [];
      expect((await run()).cases[0].limitations.length).toBe(2);
      expect(received[0].images.length).toBe(MAX_CASE_THUMBNAILS);
    });

    it('keeps the picture off the page-focus watch: a blur while it is taken is neither a redo nor a validity issue', async () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      adapter.thumbnail = async () => { order.push('thumbnail'); window.dispatchEvent(new Event('blur')); return [image(10)]; };
      const result = await run({ profile: 'visible-browser' });
      expect(order).toEqual(['measure', 'thumbnail']);
      expect(result.cases[0].retries).toBeUndefined();
      expect(result.cases[0].validityIssues).toEqual([]);
      expect(received.length).toBe(1);
    });

    it('takes no picture of an attempt that is redone after focus loss', async () => {
      let focused = true;
      vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      let attempts = 0;
      adapter.measure = async (_, context) => {
        order.push('measure');
        if (++attempts === 1) {
          focused = false;
          window.dispatchEvent(new Event('blur'));
          setTimeout(() => { focused = true; }, 300);
          await context.wait(5_000);
        }
        return { metrics: [], checks: [{ name: 'Applied state', passed: state === 7 }] };
      };
      const result = await run({ profile: 'visible-browser' });
      expect(order).toEqual(['measure', 'measure', 'thumbnail']);
      expect(result.cases[0].retries).toBe(1);
      expect(received.length).toBe(1);
    }, 10_000);

    it('closes the machine sampling window before the picture is taken', async () => {
      const urls: string[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: RequestInfo | URL) => { urls.push(String(url)); return new Response('{}'); }) as typeof fetch);
      adapter.measure = async () => ({ metrics: [{ name: 'interval', unit: 'ms', source: 's', samples: [16, 17] }] });
      let atThumbnail: string[] = [];
      adapter.thumbnail = async () => { await new Promise((resolve) => setTimeout(resolve, 20)); atThumbnail = [...urls]; return [image(10)]; };
      await run({ machineSink: '/sink' }, { ...suite, purpose: 'performance' });
      expect(atThumbnail).toEqual(['/sink/machine/prepare', '/sink/machine/start', '/sink/machine/stop']);
    });
  });

  describe('recordings', () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/webm' });
    const artifact = { blob, mimeType: 'video/webm;codecs=vp8,opus', durationMs: 1000, width: 640, height: 360, audio: true };
    let stopped: number;
    let disposed: number;
    let received: TestCaseRecording[];
    beforeEach(() => {
      stopped = 0;
      disposed = 0;
      received = [];
      adapter.recording = () => ({ stop: async () => { stopped++; return artifact; }, dispose: () => { disposed++; } });
    });

    it('is opt-in and keeps media bytes out of the run result', async () => {
      const disabled = await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'headless-hardware' });
      expect(disabled.cases[0].recordings).toBeUndefined();
      expect(stopped).toBe(0);

      const result = await new TestSession<Settings, number>().run(suite, adapter,
        { repetitions: 1, profile: 'headless-hardware', recordings: true, onRecordings: (entry) => received.push(entry) });
      expect(result.status).toBe('completed');
      expect(result.cases[0].recordings).toEqual([{ mimeType: artifact.mimeType, bytes: blob.size, durationMs: 1000, width: 640, height: 360, audio: true }]);
      expect(received).toEqual([{ scenarioId: 'first', repetition: 1, recording: artifact }]);
      expect(JSON.stringify(result)).not.toContain('data');
      expect(stopped).toBe(1);
      expect(disposed).toBe(1);
    });

    it('stops and disposes when measurement fails without turning recording into the failure', async () => {
      adapter.measure = async () => { throw new Error('measurement failed'); };
      const result = await new TestSession<Settings, number>().run(suite, adapter,
        { repetitions: 1, profile: 'headless-hardware', recordings: true, onRecordings: (entry) => received.push(entry) });
      expect(result.status).toBe('failed');
      expect(result.cases[0].error).toContain('measurement failed');
      expect(result.cases[0].recordings?.[0].bytes).toBe(blob.size);
      expect(received.length).toBe(1);
      expect(stopped).toBe(1);
      expect(disposed).toBe(1);
    });

    it('rejects recording performance evidence and runs without a sink callback', async () => {
      await expect(new TestSession<Settings, number>().run({ ...suite, purpose: 'performance' }, adapter,
        { repetitions: 1, profile: 'headless-hardware', recordings: true, onRecordings: () => {} }))
        .rejects.toThrow(/unavailable for performance/);
      await expect(new TestSession<Settings, number>().run(suite, adapter,
        { repetitions: 1, profile: 'headless-hardware', recordings: true })).rejects.toThrow(/result sink is required/);
      expect(stopped).toBe(0);
    });
  });

  describe('machine context', () => {
    const perf: TestSuite<Settings> = { ...suite, purpose: 'performance' };
    const timing = () => ({ metrics: [{ name: 'interval', unit: 'ms', source: 's', samples: [16, 17] }] });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    let sent: { url: string; body: Record<string, unknown> }[];
    let fetchSpy: MockInstance;
    beforeEach(() => {
      sent = [];
      fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return new Response('{}');
      }) as typeof fetch);
      adapter.measure = async () => timing();
    });

    it('tells the receiver when each performance case starts and stops measuring', async () => {
      const result = await new TestSession<Settings, number>().run(perf, adapter,
        { repetitions: 2, profile: 'visible-browser', machineSink: '/sink' });
      await settle();
      expect(sent.map((message) => message.url)).toEqual([
        '/sink/machine/prepare', '/sink/machine/start', '/sink/machine/stop', '/sink/machine/start', '/sink/machine/stop',
      ]);
      expect(sent[1].body).toEqual({ runId: result.runId, suiteId: 'reference', suiteVersion: 1, scenarioId: 'first', repetition: 1 });
      expect(sent[4].body['repetition']).toBe(2);
    });

    it('waits for the receiver to answer prepare before the first case starts', async () => {
      let answerPrepare!: () => void;
      fetchSpy.mockImplementation((async (url: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        if (String(url).endsWith('/prepare')) await new Promise<void>((resolve) => { answerPrepare = resolve; });
        return new Response('{}');
      }) as typeof fetch);
      const applied: string[] = [];
      adapter.apply = () => { applied.push(`applied after ${sent.length} message(s)`); };
      const running = new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser', machineSink: '/sink' });
      await settle();
      expect(sent.map((message) => message.url)).toEqual(['/sink/machine/prepare']);
      expect(applied).toEqual([]);
      answerPrepare();
      const result = await running;
      await settle();
      expect(applied).toEqual(['applied after 1 message(s)']);
      expect(result.cases[0].status).toBe('completed');
      expect(sent.map((message) => message.url)).toEqual(['/sink/machine/prepare', '/sink/machine/start', '/sink/machine/stop']);
    });

    it('does not fail the run when the receiver never answers prepare', async () => {
      vi.useFakeTimers();
      try {
        // Like a real fetch, a hung request rejects once its abort signal fires.
        fetchSpy.mockImplementation(((url: RequestInfo | URL, init?: RequestInit) => {
          sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
          return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
        }) as typeof fetch);
        let done = false;
        const running = new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser', machineSink: '/sink' })
          .finally(() => { done = true; });
        for (let i = 0; i < 20 && !done; i++) {
          await Promise.resolve();
          await Promise.resolve();
          vi.advanceTimersByTime(MACHINE_PREPARE_TIMEOUT_MS);
        }
        const result = await running;
        expect(result.cases[0].status).toBe('completed');
        expect(result.errors).toEqual([]);
        expect(sent[0].url).toBe('/sink/machine/prepare');
      } finally {
        vi.useRealTimers();
      }
    });

    it('sends nothing for correctness suites or without a sink', async () => {
      await new TestSession<Settings, number>().run(suite, adapter, { repetitions: 1, profile: 'visible-browser', machineSink: '/sink' });
      await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser' });
      await settle();
      expect(sent).toEqual([]);
    });

    it('stops sampling when measurement fails, and an unreachable receiver never fails the run', async () => {
      adapter.measure = async () => { throw new Error('measure failure'); };
      const failed = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser', machineSink: '/sink' });
      await settle();
      expect(failed.cases[0].error).toContain('measure failure');
      expect(sent.map((message) => message.url).slice(-2)).toEqual(['/sink/machine/start', '/sink/machine/stop']);

      fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'));
      adapter.measure = async () => timing();
      const ok = await new TestSession<Settings, number>().run(perf, adapter, { repetitions: 1, profile: 'visible-browser', machineSink: '/sink' });
      expect(ok.cases[0].status).toBe('completed');
    });

    it('marks a timing case invalid when the recorded GPU is not the expected one', async () => {
      adapter.environment = () => ({ 'gpu.vendor': 'intel' });
      const run = (expectedGpuVendor?: string) => new TestSession<Settings, number>().run({ ...perf, expectedGpuVendor }, adapter,
        { repetitions: 1, profile: 'visible-browser' });
      expect((await run('nvidia')).cases[0].validityIssues.join()).toContain('differs from expected nvidia');
      expect((await run('intel')).cases[0].validityIssues.join()).not.toContain('GPU');
      expect((await run()).cases[0].validityIssues.join()).not.toContain('GPU');
      adapter.environment = undefined;
      expect((await run('nvidia')).cases[0].validityIssues.join()).toContain('not recorded');
    });
  });
});
