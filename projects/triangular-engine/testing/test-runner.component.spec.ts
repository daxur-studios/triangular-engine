import type { MockInstance } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { digestTestRun, findTestScenarios, TestRunnerComponent, testRunAgentText } from './test-runner.component';
import type { TestRunAdapter, TestRunResult, TestSuite } from './test-contracts';

interface Settings { value: number }
const history: readonly TestSuite<Settings>[] = [1, 2].map((version) => ({
  id: 'ui-test', version, title: `Version ${version}`, purpose: 'functional', requiresVisualReview: true,
  scenarios: [{ id: 'check', label: 'Applied value', settings: { value: version }, durationMs: 1 }],
}));

describe('TestRunnerComponent', () => {
  it('keeps all A/B rounds together when Run all is clicked and clears an older batch result', async () => {
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    const suite: TestSuite<Settings> = {
      id: 'paired', version: 1, title: 'Paired comparison', purpose: 'performance', requiresVisualReview: false,
      ablation: { feature: 'extra work', metrics: ['cost'] },
      scenarios: ['A', 'B', 'A', 'B'].map((arm, index) => ({
        id: `round-${index}`, label: `Round ${index}`, durationMs: 1, warmupMs: 0,
        settings: { value: arm === 'A' ? 1 : 2 }, ablation: { group: 'workload', arm: arm as 'A' | 'B' },
      })),
    };
    let applied = 0;
    const measured: string[] = [];
    const adapter: TestRunAdapter<Settings, number> = {
      capture: () => applied, apply: (scenario) => { applied = scenario.settings.value; }, ready: async () => {},
      measure: async (scenario) => {
        measured.push(scenario.id);
        return { metrics: [{ name: 'cost', unit: 'ms', source: 'deterministic test input', samples: [applied, applied] }] };
      },
      restore: (snapshot) => { applied = snapshot; },
    };
    fixture.componentRef.setInput('suites', [suite]);
    fixture.componentRef.setInput('adapter', adapter);
    fixture.componentRef.setInput('resultSink', false);
    fixture.componentRef.setInput('copyOnFinish', false);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.controls.profile.setValue('headless-hardware');
    const completed: TestRunResult<Settings>[] = [];
    component.completed.subscribe((run) => completed.push(run));
    // An earlier independent batch should disappear when the whole suite starts.
    await component.runBatch([{ suiteId: suite.id, suiteVersion: 1, scenarioId: suite.scenarios[0].id }]);
    expect(component.batchEntries().length).toBe(1);
    completed.length = 0;
    measured.length = 0;
    const finished = new Promise<void>((resolve) => {
      component.completed.subscribe(() => resolve());
    });
    fixture.detectChanges();
    const menu = fixture.nativeElement.querySelector('.run-menu') as HTMLDetailsElement;
    menu.open = true;
    (menu.querySelector('button') as HTMLButtonElement).click();
    await finished;
    fixture.detectChanges();
    expect(menu.open).toBe(false);
    expect(completed.length).toBe(1);
    expect(component.result()?.cases.length).toBe(4);
    expect(measured).toEqual(suite.scenarios.map((scenario) => scenario.id));
    expect(component.result()?.ablations?.[0].result.a.rounds.length).toBe(2);
    expect(component.result()?.ablations?.[0].result.b.rounds.length).toBe(2);
    expect(component.result()?.ablations?.[0].result.verdict).toBe('slower');
    expect(component.batchEntries()).toEqual([]);
    expect(applied).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Run suite');
    fixture.destroy();
  });

  it('uses reactive form selection, runs latest, restores and requires explicit visual review', async () => {
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    let applied = 0;
    const adapter: TestRunAdapter<Settings, number> = {
      capture: () => applied, apply: (scenario) => { applied = scenario.settings.value; }, ready: async () => {},
      measure: async () => ({ metrics: [], checks: [{ name: 'latest applied', passed: applied === 2 }] }),
      restore: (snapshot) => { applied = snapshot; },
    };
    fixture.componentRef.setInput('suites', history);
    fixture.componentRef.setInput('adapter', adapter);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.controls.profile.setValue('headless-hardware');
    component.form.controls.suite.setValue('ui-test@1');
    await component.runLatest();
    fixture.detectChanges();
    expect(component.result()?.suite.version).toBe(2);
    expect(component.result()?.visualReview).toBe('pending');
    expect(applied).toBe(0);
    expect(component.form.enabled).toBe(true);
    expect((fixture.nativeElement.querySelector('.result-json') as HTMLTextAreaElement).value).toContain('"schemaVersion": 1');
    component.reviewNotes.setValue('Observed both checkpoints');
    component.review('accepted');
    expect(component.result()?.visualReview).toBe('accepted');
    expect(component.result()?.reviewNotes).toContain('Observed');
    fixture.destroy();
  });

  it('shows failed checks with their detail, the case error and run-level errors', async () => {
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    const adapter: TestRunAdapter<Settings, number> = {
      capture: () => 0, apply: () => {}, ready: async () => {},
      measure: async () => ({ metrics: [], checks: [
        { name: 'Pose reached', passed: true },
        { name: 'Terrain resident', passed: false, detail: 'minimum resident patches 0' },
      ] }),
      restore: () => { throw new Error('restore broke'); },
    };
    fixture.componentRef.setInput('suites', history);
    fixture.componentRef.setInput('adapter', adapter);
    fixture.detectChanges();
    fixture.componentInstance.form.controls.profile.setValue('headless-hardware');
    await fixture.componentInstance.runLatest();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('✓ Pose reached');
    expect(text).toContain('✗ Terrain resident — minimum resident patches 0');
    expect(text).toContain('Restoration failed: restore broke');
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.check.failed').length).toBe(1);
    fixture.destroy();
  });
  it('offers quick and soak only to an adapter that times its windows, and defaults to quick there', async () => {
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const base: TestRunAdapter<Settings, number> = {
      capture: () => 0, apply: () => {}, ready: async () => {}, measure: async () => ({ metrics: [] }), restore: () => {},
    };
    const fixed = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    fixed.componentRef.setInput('suites', history);
    fixed.componentRef.setInput('adapter', base);
    fixed.detectChanges();
    expect(fixed.componentInstance.modes()).toEqual(['standard']);
    expect(fixed.componentInstance.form.controls.mode.value).toBe('standard');
    const windowed = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    windowed.componentRef.setInput('suites', history);
    windowed.componentRef.setInput('adapter', { ...base, windowModes: true });
    windowed.detectChanges();
    expect(windowed.componentInstance.modes()).toEqual(['quick', 'standard', 'soak']);
    expect(windowed.componentInstance.form.controls.mode.value).toBe('quick');
    fixed.destroy();
    windowed.destroy();
  });

  it('digests a run into counts, problems and a short agent hand-off', () => {
    const scenario = history[1].scenarios[0];
    const run: TestRunResult<Settings> = {
      schemaVersion: 1, runId: 'r', suite: history[1], profile: 'visible-browser', mode: 'quick', repetitions: 1,
      startedAt: '2026-10-20T10:00:00.000Z', finishedAt: '2026-10-20T10:00:16.000Z', status: 'failed',
      automatedVerdict: 'fail', performanceVerdict: 'inconclusive', visualReview: 'not-required', environment: {}, errors: ['Checks failed: broken'],
      cases: [
        { scenario, repetition: 1, status: 'completed', metrics: [], checks: [], validityIssues: [], limitations: [],
          window: { mode: 'quick', elapsedMs: 1200, stoppedBy: 'settled' } },
        { scenario: { ...scenario, id: 'slow' }, repetition: 1, status: 'completed', metrics: [], checks: [], validityIssues: ['Page lost focus'],
          limitations: [], retries: 2, window: { mode: 'quick', elapsedMs: 5000, stoppedBy: 'max' } },
        { scenario: { ...scenario, id: 'broken' }, repetition: 1, status: 'failed', metrics: [], validityIssues: [], limitations: [],
          checks: [{ name: 'Planet drawn', passed: false, detail: '0 draw calls' }] },
      ],
    };
    const digest = digestTestRun(run);
    expect([digest.valid, digest.invalid, digest.failed, digest.seconds, digest.warnings]).toEqual([1, 1, 1, 16, 2]);
    expect(digest.problems).toEqual([
      'slow: invalid, Page lost focus', 'slow: redone 2x after the page lost focus', 'slow: did not settle within its window',
      'broken: failed Planet drawn (0 draw calls)',
    ]);
    const text = testRunAgentText(run, 'ui-test@v2/a.json');
    expect(text).toContain('Test run finished: ui-test@2 (quick mode, visible-browser, 1 repetition)');
    expect(text).toContain('Result file: ui-test@v2/a.json');
    expect(text).toContain("npm run test:summary '--' --suite ui-test --last 1");
    expect(text.split('\n').length).toBe(9);
  });

  describe('resultSink', () => {
    const adapter: TestRunAdapter<Settings, number> = {
      capture: () => 0, apply: () => {}, ready: async () => {}, measure: async () => ({ metrics: [] }), restore: () => {},
    };
    async function runWith(sink: boolean | string) {
      await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
      const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
      fixture.componentRef.setInput('suites', history);
      fixture.componentRef.setInput('adapter', adapter);
      fixture.componentRef.setInput('resultSink', sink);
      fixture.detectChanges();
      fixture.componentInstance.form.controls.profile.setValue('headless-hardware');
      await fixture.componentInstance.runLatest();
      for (let i = 0; i < 50 && !fixture.componentInstance.saveStatus() && sink; i++) await new Promise((r) => setTimeout(r, 5));
      fixture.detectChanges();
      return fixture;
    }

    it('posts the finished run to the default same-origin path and shows the stored file', async () => {
      const spy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, file: 'ui-test@v2/a.json' })));
      const fixture = await runWith(true);
      expect(spy.mock.lastCall![0]).toBe('/__triangular-test-sink');
      expect(JSON.parse(spy.mock.lastCall![1]?.body as string).suite.id).toBe('ui-test');
      expect(fixture.componentInstance.saveStatus()).toBe('Result saved: ui-test@v2/a.json');
      fixture.destroy();
    });

    it('says the result was not saved when the receiver is unreachable', async () => {
      vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      const fixture = await runWith(true);
      expect(fixture.componentInstance.saveStatus()).toContain('Result not saved');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('use Download JSON');
      fixture.destroy();
    });

    it('does not count a dev server answering with its app HTML as a save', async () => {
      vi.spyOn(window, 'fetch').mockResolvedValue(new Response('<!DOCTYPE html><title>Demo App</title>', { headers: { 'content-type': 'text/html' } }));
      const fixture = await runWith(true);
      expect(fixture.componentInstance.saveStatus()).toContain('Result not saved: /__triangular-test-sink is not the test receiver');
      expect(fixture.componentInstance.savedFile()).toBeUndefined();
      fixture.destroy();
    });

    it('does nothing when opted out', async () => {
      const spy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response());
      const fixture = await runWith(false);
      expect(spy).not.toHaveBeenCalled();
      expect(fixture.componentInstance.saveStatus()).toBe('');
      fixture.destroy();
    });

    describe('thumbnails', () => {
      const thumbnail = vi.fn().mockImplementation(async () => [new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })]);
      const withPicture: TestRunAdapter<Settings, number> = { ...adapter, thumbnail };
      beforeEach(() => thumbnail.mockClear());
      async function runPictures(thumbnails: boolean) {
        await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
        const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
        fixture.componentRef.setInput('suites', history);
        fixture.componentRef.setInput('adapter', withPicture);
        fixture.detectChanges();
        fixture.componentInstance.form.controls.profile.setValue('headless-hardware');
        fixture.componentInstance.form.controls.thumbnails.setValue(thumbnails);
        await fixture.componentInstance.runLatest();
        for (let i = 0; i < 50 && !fixture.componentInstance.saveStatus(); i++) await new Promise((r) => setTimeout(r, 5));
        return fixture;
      }

      it('posts the pictures with the result, and keeps them out of the copied JSON', async () => {
        const spy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, file: 'ui-test@v2/a.json', thumbnails: ['ui-test@v2/a/x-r1-0.webp'], dropped: [] })));
        const fixture = await runPictures(true);
        const body = JSON.parse(spy.mock.lastCall![1]?.body as string);
        expect(body.thumbnailUploads).toEqual([{ case: 'check', repetition: 1, index: 0, type: 'image/webp', data: 'AQID' }]);
        expect(fixture.componentInstance.saveStatus()).toBe('Result saved: ui-test@v2/a.json with 1 thumbnail');
        expect(fixture.componentInstance.resultText()).not.toContain('thumbnailUploads');
        expect(fixture.componentInstance.resultText()).not.toContain('AQID');
        fixture.destroy();
      });

      it('says which pictures the receiver dropped', async () => {
        vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, file: 'f.json', thumbnails: [], dropped: ['check: thumbnail dropped, over 64 KB'] })));
        const fixture = await runPictures(true);
        expect(fixture.componentInstance.saveStatus()).toContain('1 artifact dropped (check: thumbnail dropped, over 64 KB)');
        fixture.destroy();
      });

      it('takes none when switched off, and the launch link remembers it', async () => {
        const spy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
        const fixture = await runPictures(false);
        expect(thumbnail).not.toHaveBeenCalled();
        expect(JSON.parse(spy.mock.lastCall![1]?.body as string).thumbnailUploads).toBeUndefined();
        expect(new URL(fixture.componentInstance.result()?.rerunUrl ?? '').searchParams.get('testThumbnails')).toBe('0');
        fixture.destroy();
      });
    });

    it('saves by default in a dev build', async () => {
      const spy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
      const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
      fixture.componentRef.setInput('suites', history);
      fixture.componentRef.setInput('adapter', adapter);
      fixture.detectChanges();
      fixture.componentInstance.form.controls.profile.setValue('headless-hardware');
      await fixture.componentInstance.runLatest();
      for (let i = 0; i < 50 && !fixture.componentInstance.saveStatus(); i++) await new Promise((r) => setTimeout(r, 5));
      expect(spy.mock.lastCall![0]).toBe('/__triangular-test-sink');
      fixture.destroy();
    });
  });
});

describe('TestRunnerComponent copy for agent when done', () => {
  const KEY = 'triangular-test-copy-when-done';
  const adapter: TestRunAdapter<Settings, number> = {
    capture: () => 0, apply: () => {}, ready: async () => {}, measure: async () => ({ metrics: [] }), restore: () => {},
  };
  let write: MockInstance;
  let focused: boolean;
  const clearStored = () => { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
  beforeEach(() => {
    clearStored();
    focused = true;
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
    write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, file: 'ui-test@v2/a.json' })));
  });
  afterEach(clearStored);

  async function create(copyOnFinish?: boolean) {
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    fixture.componentRef.setInput('suites', history);
    fixture.componentRef.setInput('adapter', adapter);
    if (copyOnFinish !== undefined) fixture.componentRef.setInput('copyOnFinish', copyOnFinish);
    fixture.detectChanges();
    fixture.componentInstance.form.controls.profile.setValue('headless-hardware');
    return fixture;
  }
  const settled = async (fixture: { componentInstance: TestRunnerComponent<Settings, number> }) => {
    for (let i = 0; i < 40 && !fixture.componentInstance.message(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
    await new Promise((resolve) => setTimeout(resolve, 10));
  };

  it('copies the agent text once the save has settled, so it names the saved file', async () => {
    const fixture = await create();
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall![0]).toContain('Result file: ui-test@v2/a.json');
    expect(fixture.componentInstance.message()).toBe('Copied for the agent');
    fixture.destroy();
  });

  it('still copies when the save failed, saying the file was not saved', async () => {
    vi.mocked(window.fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    const fixture = await create();
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall![0]).toContain('Result file: not saved');
    fixture.destroy();
  });

  it('copies nothing when the host turns it off', async () => {
    const fixture = await create(false);
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Copy for agent when done');
    fixture.destroy();
  });

  it('copies nothing when the viewer unticks it, and remembers that', async () => {
    const fixture = await create();
    fixture.componentInstance.copyWhenDone.setValue(false);
    expect(localStorage.getItem(KEY)).toBe('0');
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).not.toHaveBeenCalled();
    fixture.destroy();
    TestBed.resetTestingModule();
    const next = await create();
    expect(next.componentInstance.copyWhenDone.value).toBe(false);
    next.destroy();
  });

  it('copies nothing after a cancelled run', async () => {
    adapter.measure = async (_, context) => { await context.wait(5_000); return { metrics: [] }; };
    try {
      const fixture = await create();
      const running = fixture.componentInstance.runLatest();
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.componentInstance.cancel();
      await running;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(fixture.componentInstance.result()?.status).toBe('cancelled');
      expect(write).not.toHaveBeenCalled();
      fixture.destroy();
    } finally { adapter.measure = async () => ({ metrics: [] }); }
  });

  it('copies nothing in a tab without focus, and says so', async () => {
    focused = false;
    const fixture = await create();
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message()).toBe('Not copied (tab not focused); press Copy for agent');
    fixture.destroy();
  });

  it('reports a refused clipboard write instead of throwing', async () => {
    write.mockRejectedValue(new DOMException('Document is not focused', 'NotAllowedError'));
    const fixture = await create();
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(fixture.componentInstance.message()).toBe('Not copied (tab not focused); press Copy for agent');
    fixture.destroy();
  });

  it('does not copy again when the visual review is saved', async () => {
    const fixture = await create();
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    fixture.componentInstance.review('accepted');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(write).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('works when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const fixture = await create();
    expect(fixture.componentInstance.copyWhenDone.value).toBe(true);
    fixture.componentInstance.copyWhenDone.setValue(false);
    await fixture.componentInstance.runLatest();
    await settled(fixture);
    expect(write).not.toHaveBeenCalled();
    fixture.destroy();
  });
});

describe('TestRunnerComponent testCases launch links', () => {
  const suite: TestSuite<Settings> = {
    id: 'batch-suite', version: 1, title: 'Batch suite', purpose: 'functional',
    scenarios: ['a', 'b', 'c'].map((id, index) => ({ id, label: `Case ${id}`, settings: { value: index }, durationMs: 1 })),
  };
  const originalUrl = location.href;
  afterEach(() => window.history.replaceState(null, '', originalUrl));

  async function create(query: string, allowAutoStart: boolean) {
    window.history.replaceState(null, '', `${location.pathname}?${query}`);
    await TestBed.configureTestingModule({ imports: [TestRunnerComponent] }).compileComponents();
    const measured: string[] = [];
    const adapter: TestRunAdapter<Settings, number> = {
      capture: () => 0, apply: () => {}, ready: async () => {}, restore: () => {},
      measure: async (scenario) => { measured.push(scenario.id); return { metrics: [] }; },
    };
    const fixture = TestBed.createComponent<TestRunnerComponent<Settings, number>>(TestRunnerComponent);
    fixture.componentRef.setInput('suites', [suite]);
    fixture.componentRef.setInput('adapter', adapter);
    fixture.componentRef.setInput('resultSink', false);
    fixture.componentRef.setInput('copyOnFinish', false);
    fixture.componentRef.setInput('allowAutoStart', allowAutoStart);
    return { fixture, measured };
  }
  const link = 'testSuite=batch-suite&testVersion=1&testProfile=headless-hardware&testCases=c,a';
  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 200 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  };

  async function compact(query = '', allowAutoStart = false) {
    const { fixture, measured } = await create(query, allowAutoStart);
    fixture.componentRef.setInput('compact', true);
    fixture.componentRef.setInput('copyOnFinish', true);
    fixture.componentRef.setInput('defaultTest', { suiteId: suite.id, suiteVersion: 1, scenarioId: 'b' });
    const root = fixture.nativeElement as HTMLElement;
    const run = () => root.querySelector<HTMLButtonElement>('.controls .primary')!;
    return { fixture, measured, root, run, component: fixture.componentInstance };
  }

  it('runs only the pinned default, then the new pick, keeping manual review and clipboard control', async () => {
    const { fixture, measured, root, run, component } = await compact();
    fixture.componentRef.setInput('suites', [{ ...suite, requiresVisualReview: true }]);
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    fixture.detectChanges();
    expect(root.querySelector('[data-test-catalog]')).toBeNull();
    expect(root.querySelector('form')).toBeNull();
    expect(component.selectionTitle()).toBe('Case b');
    run().click();
    await until(() => !component.running());
    fixture.detectChanges();
    expect(measured).toEqual(['b']);
    expect(run().textContent).toContain('Run again');
    expect(root.querySelector('.outcome')?.textContent).toContain('Visual review pending');
    component.review('accepted');
    expect(component.batchEntries()[0].run.visualReview).toBe('accepted');
    const picker = root.querySelector<HTMLSelectElement>('.picker select')!;
    expect(picker.selectedOptions[0].textContent).toBe('Case b');
    picker.value = '0/0';
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(run().textContent).toContain('Run test');
    run().click();
    await until(() => !component.running());
    expect(measured).toEqual(['b', 'a']);
    expect(write).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('shares and replays the ordered selection even when autostart is blocked', async () => {
    const { fixture, measured, component, run } = await compact(link + '&testAutoStart=1&backend=gpu&token=secret&testJob=' + 'a'.repeat(32));
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    fixture.detectChanges();
    expect(measured).toEqual([]);
    await component.copySelectionLink();
    const url = new URL(write.mock.lastCall![0]);
    expect(url.searchParams.get('testAutoStart')).toBe('0');
    expect(url.searchParams.get('testCases')).toBe('c,a');
    expect(url.searchParams.get('backend')).toBe('gpu');
    expect(url.searchParams.has('testJob')).toBe(false);
    expect(url.searchParams.has('token')).toBe(false);
    for (let i = 0; i < 2; i++) {
      run().click();
      await until(() => !component.running());
      fixture.detectChanges();
    }
    expect(measured).toEqual(['c', 'a', 'c', 'a']);
    expect(write).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('lists safe dev metadata and waits for readiness to launch a whole suite without the default case filter', async () => {
    const { fixture, measured, root, component } = await compact('testSuite=latest&testAutoStart=1&testProfile=headless-hardware', true);
    fixture.componentRef.setInput('available', false);
    fixture.detectChanges();
    const catalog = JSON.parse(root.querySelector('section')!.getAttribute('data-test-catalog')!);
    expect(catalog.suites[0].scenarios[1]).toEqual({ id: 'b', label: 'Case b', durationMs: 1 });
    expect(measured).toEqual([]);
    fixture.componentRef.setInput('available', true);
    fixture.detectChanges();
    await until(() => !!component.result());
    expect(measured).toEqual(['a', 'b', 'c']);
    fixture.destroy();
  });

  it('keeps a stale case link from falling back to a wider run', async () => {
    const { fixture, measured, root, run } = await compact(link + ',missing&testAutoStart=1', true);
    fixture.detectChanges();
    expect(root.textContent).toContain('unknown case');
    expect(run().disabled).toBe(true);
    run().click();
    expect(measured).toEqual([]);
    fixture.destroy();
  });

  it('shows suppressed survey failures and missing saves before opening details', async () => {
    const { fixture, root, run, component } = await compact(link.replace('c,a', 'a'));
    fixture.componentRef.setInput('resultSink', true);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    fixture.componentRef.setInput('adapter', { ...component.adapter(), measure: async () => ({
      metrics: [{ name: 'checksWouldFail', unit: 'checks', source: 'survey', samples: [1] }],
      checks: [{ name: 'landing', passed: true, detail: 'WOULD FAIL: off target' }],
    }) });
    fixture.detectChanges();
    run().click();
    await until(() => !component.running());
    fixture.detectChanges();
    const text = root.querySelector('.outcome')?.textContent;
    expect(text).toContain('Survey found issues');
    expect(text).toContain('off target');
    expect(text).toContain('not saved');
    fixture.destroy();
  });

  it('pre-fills the batch without running when the link does not autostart', async () => {
    const { fixture, measured } = await create(link, true);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(component.batchTests().map((test) => test.scenarioId)).toEqual(['c', 'a']);
    expect(measured).toEqual([]);
    fixture.destroy();
  });

  it('runs the named cases, not the whole suite, when the link autostarts', async () => {
    const { fixture, measured } = await create(`${link}&testAutoStart=1`, true);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await until(() => component.batchEntries().length === 2 && !component.running());
    expect(measured).toEqual(['c', 'a']);
    expect(component.batchEntries().map((entry) => entry.run.cases.map((item) => item.scenario.id))).toEqual([['c'], ['a']]);
    fixture.destroy();
  });

  it('correlates autostart saves, keeps independent reruns exact and drops job identity', async () => {
    const jobId = 'a'.repeat(32);
    const { fixture } = await create(link + '&testAutoStart=1&testLoad=noisy&testJob=' + jobId, true);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await until(() => component.batchEntries().length === 2 && !component.running());
    const runs = component.batchEntries().map(entry => entry.run);
    expect(runs.map(r => r.jobId)).toEqual([jobId, jobId]);
    expect(runs[0].runId).not.toBe(runs[1].runId);
    expect(runs.map(r => new URL(r.rerunUrl!).searchParams.get('testCases'))).toEqual(['c', 'a']);
    expect(runs.every(r => r.load === 'noisy' && !r.rerunUrl!.includes('testLoad') && !r.rerunUrl!.includes('testJob'))).toBe(true);
    fixture.destroy();
  });

  it('does not autostart when the application disallows it', async () => {
    const blocked = await create(`${link}&testAutoStart=1`, false);
    blocked.fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(blocked.measured).toEqual([]);
    expect(blocked.fixture.componentInstance.batchTests().length).toBe(2);
    blocked.fixture.destroy();
  });

  it('fails visibly on an unknown case and starts nothing', async () => {
    const bad = await create(`${link},missing&testAutoStart=1`, true);
    bad.fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(bad.fixture.componentInstance.message()).toContain('unknown case');
    expect(bad.fixture.componentInstance.batchTests()).toEqual([]);
    expect(bad.measured).toEqual([]);
    bad.fixture.destroy();
  });

  it('copies a batch link for the current batch and disables the button when empty', async () => {
    const { fixture } = await create(link, false);
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const button = () => Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find((item) => item.textContent?.includes('Copy batch link'))!;
    expect(button().disabled).toBe(false);
    await component.copyBatchLink();
    const copied = new URL(write.mock.lastCall![0]);
    expect(copied.searchParams.get('testCases')).toBe('c,a');
    expect(copied.searchParams.get('testSuite')).toBe('batch-suite');
    component.clearBatch();
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    fixture.destroy();
  });
});

describe('findTestScenarios', () => {
  const suite = (id: string, version: number, title: string, labels: string[]): TestSuite<Settings> => ({
    id, version, title, purpose: 'functional',
    scenarios: labels.map((label) => ({ id: label.toLowerCase().replace(/\W+/g, '-'), label, settings: { value: 1 }, durationMs: 1 })),
  });
  const suites = [
    suite('landing', 1, 'Landing', ['Old pad']),
    suite('landing', 2, 'Landing', ['Static pad', 'Heaving pad 1 m 8 s']),
    suite('ascent', 1, 'Ascent', ['Pad drift']),
  ];

  it('returns every scenario of the newest versions for an empty query', () => {
    expect(findTestScenarios(suites, '').map((found) => found.label)).toEqual(['Static pad', 'Heaving pad 1 m 8 s', 'Pad drift']);
  });

  it('needs every word to match across scenario and suite text', () => {
    expect(findTestScenarios(suites, 'heav pad').map((found) => found.label)).toEqual(['Heaving pad 1 m 8 s']);
    expect(findTestScenarios(suites, 'ascent pad').map((found) => found.label)).toEqual(['Pad drift']);
    expect(findTestScenarios(suites, 'nothing like this')).toEqual([]);
  });
});
