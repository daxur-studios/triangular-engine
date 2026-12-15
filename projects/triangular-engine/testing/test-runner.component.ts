import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, isDevMode, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import type { TestAblationOutcome, TestBatchTest, TestCaseRecording, TestCaseThumbnails, TestLoad, TestMetric, TestMode, TestProfile, TestProgress, TestRecordingReference, TestRunAdapter, TestRunResult, TestStopReason, TestSuite } from './test-contracts';
import { buildTestBatchLaunchUrl, buildTestLaunchUrl, MAX_TEST_REPETITIONS, parseTestLaunch, TEST_MODES, TEST_PROFILES, testSuiteKey, validateTestHistory } from './test-launch';
import { nearestRankPercentile, TestSession } from './test-session';
import { encodeThumbnailUploads } from './test-thumbnails';
import { encodeTestRecordingUploads } from './test-recordings';
import { videoUrl } from './test-results';

/** Same-origin path the dev-server proxy forwards to the result receiver. */
export const DEFAULT_TEST_SINK_PATH = '/__triangular-test-sink';
/** Per-viewer choice of copying for the agent when a run finishes. */
const COPY_WHEN_DONE_KEY = 'triangular-test-copy-when-done';

/** Storage can be missing or throw (private windows, blocked site data); the runner works without it. */
function readStoredFlag(key: string, fallback: boolean): boolean {
  try { const value = globalThis.localStorage?.getItem(key); return value === null || value === undefined ? fallback : value === '1'; }
  catch { return fallback; }
}

function writeStoredFlag(key: string, value: boolean): void {
  try { globalThis.localStorage?.setItem(key, value ? '1' : '0'); } catch { /* not remembered */ }
}

/** A soak series whose median moved more than this from the first to the last quarter is reported as drift. */
export const SOAK_DRIFT_WARNING = 0.05;

/** Counts and problems of a finished run, for the one-card result and the agent hand-off. */
export interface TestRunDigest {
  readonly valid: number;
  readonly invalid: number;
  readonly failed: number;
  readonly seconds: number;
  /** One line per problem: failed checks, errors and validity issues, then warnings (redone, unsettled, drift). */
  readonly problems: readonly string[];
  readonly warnings: number;
  /** One line per A/B comparison (`TestRunResult.ablations`). */
  readonly ablations: readonly string[];
}

/** `shadows @ orbit-600km, gpuPassTotal: B 0.081 vs A 0.045 ms (+80.0%), slower, noise ±0.001`. */
export function ablationText(outcome: TestAblationOutcome): string {
  const { result } = outcome;
  const head = `${outcome.feature} @ ${outcome.group}, ${outcome.metric} ${result.statistic}`;
  const invalid = outcome.invalidRounds ? ` · ${outcome.invalidRounds} invalid rounds` : '';
  if (result.verdict === 'invalid' || result.verdict === 'rejected') return `${head}: ${result.verdict} (${result.reasons.join('; ')})${invalid}`;
  const pct = Number.isFinite(result.relative) ? ` (${result.relative > 0 ? '+' : ''}${(result.relative * 100).toFixed(1)}%)` : '';
  return `${head}: B ${result.b.value.toFixed(3)} vs A ${result.a.value.toFixed(3)}${pct}, ${result.verdict}, noise ±${result.noiseBand.toFixed(3)}${invalid}`;
}

export function digestTestRun(run: TestRunResult<object>): TestRunDigest {
  const problems: string[] = [];
  let warnings = 0;
  let valid = 0, invalid = 0, failed = 0;
  for (const item of run.cases) {
    const id = run.repetitions > 1 ? `${item.scenario.id} #${item.repetition}` : item.scenario.id;
    if (item.status !== 'completed') failed++;
    else if (item.validityIssues.length) invalid++;
    else valid++;
    for (const check of item.checks) if (!check.passed) problems.push(`${id}: failed ${check.name}${check.detail ? ` (${check.detail})` : ''}`);
    if (item.error) problems.push(`${id}: ${item.error}`);
    for (const issue of item.validityIssues) problems.push(`${id}: invalid, ${issue}`);
    const notes: string[] = [];
    if (item.retries) notes.push(`redone ${item.retries}x after the page lost focus`);
    // `max` is the legacy name of `capped`; only a quick window treated it as unsettled. A cap hit is never a pass.
    if (item.window?.stoppedBy === 'capped' || (item.window?.mode === 'quick' && item.window.stoppedBy === 'max')) notes.push('did not settle within its window');
    for (const [name, drift] of Object.entries(item.window?.drift ?? {})) {
      if (Math.abs(drift) > SOAK_DRIFT_WARNING) notes.push(`${name} drifted ${drift > 0 ? '+' : ''}${(drift * 100).toFixed(1)}%`);
    }
    warnings += notes.length;
    for (const note of notes) problems.push(`${id}: ${note}`);
  }
  // `Checks failed: <id>` only repeats the failed check lines above.
  const failedIds = new Set(run.cases.filter((item) => item.checks.some((check) => !check.passed)).map((item) => item.scenario.id));
  for (const error of run.errors) {
    if (failedIds.has(error.replace(/^Checks failed: /, '')) || problems.some((line) => line.endsWith(error))) continue;
    problems.push(error);
  }
  const seconds = Math.max(0, (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000);
  return { valid, invalid, failed, seconds, problems, warnings, ablations: (run.ablations ?? []).map(ablationText) };
}

/** The few lines an agent needs to find and read a run; the full result stays in the saved file. */
export function testRunAgentText(run: TestRunResult<object>, savedFile?: string): string {
  const digest = digestTestRun(run);
  const reps = `${run.repetitions} repetition${run.repetitions > 1 ? 's' : ''}`;
  return [
    `Test run finished: ${testSuiteKey(run.suite)} (${run.mode ?? 'standard'} mode, ${run.profile}, ${reps})`,
    `Status: ${run.status} · automation ${run.automatedVerdict} · performance ${run.performanceVerdict} · visual review ${run.visualReview}`,
    `Cases: ${digest.valid} valid, ${digest.invalid} invalid, ${digest.failed} failed · ${digest.seconds.toFixed(0)} s`,
    savedFile ? `Result file: ${savedFile}` : 'Result file: not saved (download the JSON from the runner)',
    `Read: npm run test:summary '--' --suite ${run.suite.id} --last 1`,
    ...digest.ablations.map((line) => `A/B ${line}`),
    ...digest.problems.map((line) => `- ${line}`),
  ].join('\n');
}

/** Why a whole test ended, from its cases: any failure, else any cap hit, else settled if a window settled, else fixed. */
export function testRunStopReason(run: TestRunResult<object>): Exclude<TestStopReason, 'max'> {
  const reasons = run.cases.map((item) => item.stopReason ?? item.window?.stoppedBy ?? 'fixed');
  if (run.status === 'failed' || run.status === 'cancelled' || !run.cases.length || reasons.includes('failed')) return 'failed';
  if (reasons.includes('capped') || reasons.includes('max')) return 'capped';
  return reasons.includes('settled') ? 'settled' : 'fixed';
}

/** One finished test of a batch, with the file the sink stored it in (when it did). */
export interface TestBatchEntry {
  readonly run: TestRunResult<object>;
  readonly savedFile?: string;
  readonly recordings?: readonly SavedTestRecording[];
}

export interface SavedTestRecording extends TestRecordingReference {
  readonly file: string;
  readonly case: string;
  readonly repetition: number;
}

/** Every test's hand-off text, blank-line separated, each block starting with its stop reason. */
export function testBatchAgentText(entries: readonly TestBatchEntry[]): string {
  return entries.map(({ run, savedFile }) => `${testRunStopReason(run)}\n${testRunAgentText(run, savedFile)}`).join('\n\n');
}

/** One scenario found by the runner's search: where it lives and the text it matched on. */
export interface FoundTestScenario {
  readonly test: TestBatchTest;
  readonly suiteTitle: string;
  readonly label: string;
  readonly purpose: 'functional' | 'performance';
}

/**
 * Finds scenarios across every suite the page supplies, so a test can be reached by name without knowing which suite
 * holds it. Every whitespace-separated word must appear (case-insensitive) in the scenario label or id, or in the suite
 * title or id. An empty query returns every scenario. Where a suite id has several versions only the newest is searched,
 * because older versions are kept for history, not for picking.
 */
export function findTestScenarios(suites: readonly TestSuite<object>[], query: string): readonly FoundTestScenario[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const newest = new Map<string, number>();
  for (const suite of suites) newest.set(suite.id, Math.max(newest.get(suite.id) ?? 0, suite.version));
  const found: FoundTestScenario[] = [];
  for (const suite of suites) {
    if (newest.get(suite.id) !== suite.version) continue;
    for (const scenario of suite.scenarios) {
      const text = `${scenario.label} ${scenario.id} ${suite.title} ${suite.id}`.toLowerCase();
      if (words.every((word) => text.includes(word))) {
        found.push({ test: { suiteId: suite.id, suiteVersion: suite.version, scenarioId: scenario.id }, suiteTitle: suite.title, label: scenario.label, purpose: suite.purpose });
      }
    }
  }
  return found;
}

/** Most search results drawn at once; the rest are reached by typing more. */
const MAX_FOUND_TESTS = 40;

/** Portable test UI: the host supplies data and actions; this entry imports no renderer or automation client. */
@Component({
  selector: 'tri-test-runner',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './test-runner.component.html',
  styleUrl: './test-runner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestRunnerComponent<TSettings extends object = Record<string, unknown>, TSnapshot = unknown> implements OnInit {
  readonly suites = input.required<readonly TestSuite<TSettings>[]>();
  readonly adapter = input.required<TestRunAdapter<TSettings, TSnapshot>>();
  /** Show the watchable selection first. Full controls remain available under Settings. */
  readonly compact = input(false);
  /** Initial compact selection when no test link is present. Pin the suite version and scenario. */
  readonly defaultTest = input<TestBatchTest>();
  /** Readiness must be supplied by the page, not inferred from network-idle. */
  readonly available = input(true);
  readonly externalBusy = input(false);
  /** Query selection is safe data; autostart still requires explicit application opt-in. */
  readonly allowAutoStart = input(false);
  /**
   * Durable save, on by default in dev builds (production never posts). `true` posts to the same-origin
   * `DEFAULT_TEST_SINK_PATH`; a string is a custom URL; `false` opts out. Each finished run, and each visual review of
   * it, is POSTed as JSON; failure is shown, never silent.
   */
  readonly resultSink = input<boolean | string>(true);
  /**
   * Copy the agent hand-off text (`testRunAgentText`) to the clipboard when a run finishes, once its save has settled so
   * the text names the saved file. The viewer can switch it off with the "Copy for agent when done" checkbox (remembered
   * in `localStorage`). Expanded layout only, in a focused tab, except after cancellation or visual review.
   */
  readonly copyOnFinish = input(true);
  readonly progressChange = output<TestProgress | null>();
  readonly completed = output<TestRunResult<TSettings>>();

  readonly profiles = TEST_PROFILES;
  /** Quick and soak need an adapter that times its windows with `measureWindow`. */
  readonly modes = computed<readonly TestMode[]>(() => this.adapter().windowModes ? TEST_MODES : ['standard']);
  readonly maxRepetitions = MAX_TEST_REPETITIONS;
  readonly form = new FormGroup({
    suite: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    repetitions: new FormControl(1, { nonNullable: true, validators: [Validators.required, Validators.min(1), Validators.max(MAX_TEST_REPETITIONS), Validators.pattern(/^\d+$/)] }),
    profile: new FormControl<TestProfile>('visible-browser', { nonNullable: true }),
    mode: new FormControl<TestMode>('standard', { nonNullable: true }),
    /** Small pictures of what each case looks at, saved with the result (needs the result sink). */
    thumbnails: new FormControl(true, { nonNullable: true }),
    /** Short case clips can alter rendering cost; available only to visual/functional diagnostics. */
    recordings: new FormControl(false, { nonNullable: true }),
  });
  readonly reviewNotes = new FormControl('', { nonNullable: true });
  /** The viewer's choice to copy for the agent when a run finishes; the `copyOnFinish` input is the host's switch. */
  readonly copyWhenDone = new FormControl(readStoredFlag(COPY_WHEN_DONE_KEY, true), { nonNullable: true });
  readonly progress = signal<TestProgress | null>(null);
  readonly running = signal(false);
  readonly result = signal<TestRunResult<TSettings> | null>(null);
  readonly message = signal('');
  /** Outcome of the last sink save: empty when the sink is off. */
  readonly saveStatus = signal('');
  /** Stored file name the receiver returned for the last save. */
  readonly savedFile = signal<string | undefined>(undefined);
  readonly savedRecordings = signal<readonly SavedTestRecording[]>([]);
  readonly digest = computed(() => { const run = this.result(); return run ? digestTestRun(run) : null; });
  readonly agentText = computed(() => { const run = this.result(); return run ? testRunAgentText(run, this.savedFile()) : ''; });
  /** Fraction of cases done, for the progress bar. */
  readonly progressFraction = computed(() => { const state = this.progress(); return state && state.total ? state.completed / state.total : 0; });
  readonly batchSize = signal(0);
  /** The batch being built: tests run in this order, one at a time. */
  readonly batchTests = signal<readonly TestBatchTest[]>([]);
  /** Scenario picked for "Add to batch" (from the selected suite). */
  readonly batchScenario = new FormControl('', { nonNullable: true });
  /** Text typed in "Find a test". */
  readonly testQuery = signal('');
  /** Scenarios in any suite matching `testQuery`. */
  readonly foundTests = computed(() => findTestScenarios(this.suites(), this.testQuery()));
  readonly shownFoundTests = computed(() => this.foundTests().slice(0, MAX_FOUND_TESTS));
  /** How many scenarios the page offers in total, shown beside the search box. */
  readonly totalTests = computed(() => findTestScenarios(this.suites(), '').length);
  /** Tests finished so far in the current or last batch. */
  readonly batchEntries = signal<readonly TestBatchEntry[]>([]);
  private readonly droppedEvidence = signal(false);
  readonly missingSave = computed(() => isDevMode() && !!this.resultSink() &&
    (this.droppedEvidence() || (this.result() ? !this.savedFile() : this.batchEntries().some(entry => !entry.savedFile))));
  readonly batchText = computed(() => testBatchAgentText(this.batchEntries()));
  readonly latest = computed(() => this.suites().at(-1));
  readonly activeSuite = signal<TestSuite<TSettings> | null>(null);
  readonly settingsOpen = signal(false);
  readonly detailsOpen = signal(false);
  readonly lastSelection = signal('');
  /** Only opted-in development pages publish a machine-readable index. Never include settings or snapshots. */
  readonly catalog = computed(() => this.compact() && isDevMode() && this.allowAutoStart() ? JSON.stringify({
    modes: this.modes(), profiles: this.profiles, recording: this.recordingAvailable(),
    suites: this.suites().map(({ id, version, title, purpose, requiresVisualReview, ablation, scenarios }) => ({
      id, version, title, purpose, requiresVisualReview: !!requiresVisualReview, paired: !!ablation,
      scenarios: scenarios.map(({ id, label, durationMs }) => ({ id, label, durationMs })),
    })),
  }) : null);
  readonly resultText = computed(() => JSON.stringify(this.result(), null, 2));
  readonly activeSettings = computed(() => {
    const id = this.progress()?.scenarioId;
    return JSON.stringify(this.activeSuite()?.scenarios.find((scenario) => scenario.id === id)?.settings ?? {}, null, 2);
  });
  readonly suiteKey = testSuiteKey;
  private readonly doc = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = new TestSession<TSettings, TSnapshot>();
  private readonly initialized = signal(false);
  protected pendingAutoStart = false;
  private pendingJob?: string;
  /** The `testLoad` of the launch link, passed on to every run this page starts. */
  private launchLoad: TestLoad | undefined;
  private destroyed = false;
  private abort?: AbortController;
  private lastRunThumbnails: TestCaseThumbnails[] = [];
  private lastRunRecordings: TestCaseRecording[] = [];

  constructor() {
    effect(() => {
      if (this.initialized() && this.available() && !this.externalBusy() && this.pendingAutoStart && !this.running()) {
        this.pendingAutoStart = false;
        const jobId = this.pendingJob;
        this.pendingJob = undefined;
        void this.runSelection(jobId);
      }
    });
    this.copyWhenDone.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => writeStoredFlag(COPY_WHEN_DONE_KEY, value));
    this.form.controls.suite.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.batchScenario.reset();
      this.syncRecordingAvailability();
    });
    this.destroyRef.onDestroy(() => { this.destroyed = true; this.abort?.abort(); });
  }

  ngOnInit(): void {
    try {
      validateTestHistory(this.suites());
      const latest = this.latest();
      if (latest) this.form.controls.suite.setValue(testSuiteKey(latest));
      // Quick by default where the page supports it: the runner is mostly for checking work as you go.
      if (this.adapter().windowModes) this.form.controls.mode.setValue('quick');
      const initial = this.compact() && this.defaultTest();
      const launch = parseTestLaunch(new URL(this.doc.location.href), this.suites());
      if (launch) {
        this.launchLoad = launch.load;
        this.pendingJob = launch.jobId;
        if (!this.modes().includes(launch.mode)) throw new Error(`This page runs standard mode only, not ${launch.mode}`);
        this.form.setValue({ suite: launch.key, repetitions: launch.repetitions, profile: launch.profile, mode: launch.mode, thumbnails: launch.thumbnails, recordings: launch.recordings });
        if (launch.autoStart && !this.allowAutoStart()) this.message.set('Autostart is disabled by this application.');
        this.pendingAutoStart = launch.autoStart && this.allowAutoStart();
        if (launch.cases) this.batchTests.set(launch.cases);
      } else if (initial) {
        const suite = this.owner(initial);
        if (!suite?.scenarios.some(item => item.id === initial.scenarioId)) throw new Error('Unknown default test');
        this.form.patchValue({ suite: testSuiteKey(suite), repetitions: initial.repetitions ?? 1 });
        this.batchTests.set([{ suiteId: suite.id, suiteVersion: suite.version, scenarioId: initial.scenarioId }]);
      }
    } catch (error) {
      if (this.compact()) this.form.controls.suite.reset();
      this.message.set(error instanceof Error ? error.message : String(error));
    }
    this.initialized.set(true);
    this.syncRecordingAvailability();
  }

  private owner(test: TestBatchTest): TestSuite<TSettings> | undefined {
    return this.suites().find(suite => suite.id === test.suiteId && suite.version === test.suiteVersion);
  }

  /** The compact action and URL autostart share the same ordered, versioned selection. */
  runSelection(jobId?: string): Promise<void> {
    const tests = this.batchTests();
    return tests.length ? this.runBatch(tests, undefined, jobId) : this.runSelected(undefined, jobId);
  }

  selectionKey(tests: readonly TestBatchTest[] = this.batchTests()): string {
    return JSON.stringify([this.form.getRawValue(), tests]);
  }

  selectedSuite(): TestSuite<TSettings> | undefined {
    const [first] = this.batchTests();
    return first ? this.owner(first) : this.suites().find(item => testSuiteKey(item) === this.form.controls.suite.value);
  }

  selectionTitle(): string {
    const tests = this.batchTests();
    const suite = this.selectedSuite();
    if (!suite) return 'Choose a test';
    if (!tests.length) return suite.title;
    if (tests.length > 1) return `${tests.length} tests in order`;
    return suite.scenarios.find(item => item.id === tests[0].scenarioId)?.label ?? tests[0].scenarioId;
  }

  pickTest(event: Event): void {
    const [suiteIndex, caseIndex] = (event.target as HTMLSelectElement).value.split('/').map(Number);
    const suite = this.suites()[suiteIndex];
    if (!suite) return;
    const scenario = suite.scenarios[caseIndex];
    this.form.controls.suite.setValue(testSuiteKey(suite));
    this.batchTests.set(scenario ? [{ suiteId: suite.id, suiteVersion: suite.version, scenarioId: scenario.id }] : []);
    this.message.set('');
  }

  private beginSelection(tests: readonly TestBatchTest[], mode?: TestMode): void {
    if (this.compact() && mode) this.form.controls.mode.setValue(mode);
    this.lastSelection.set(this.selectionKey(tests));
    this.batchSize.set(tests.length);
    this.droppedEvidence.set(false);
    this.settingsOpen.set(false);
    this.detailsOpen.set(false);
    this.reviewNotes.reset();
  }

  runLatest(): Promise<void> {
    if (this.running()) return Promise.resolve();
    if (this.compact()) this.clearBatch();
    const latest = this.latest();
    if (latest) this.form.controls.suite.setValue(testSuiteKey(latest));
    return this.runSelected();
  }

  async runSelected(mode?: TestMode, jobId?: string): Promise<void> {
    if (this.running() || !this.available() || this.externalBusy() || this.form.invalid) return;
    const options = { ...this.form.getRawValue(), ...(mode ? { mode } : {}) };
    const suite = this.suites().find((item) => testSuiteKey(item) === options.suite);
    if (!suite) { this.message.set('Unknown test selection'); return; }
    if (options.recordings && (!this.recordingAvailable() || suite.purpose === 'performance' || suite.evidence === 'cpu')) {
      this.message.set('Video recording needs a dev result sink and a visual/functional suite with a recording adapter.');
      return;
    }
    this.beginSelection([], mode);
    this.running.set(true);
    this.form.disable({ emitEvent: false });
    this.result.set(null);
    this.batchEntries.set([]);
    this.savedFile.set(undefined);
    this.savedRecordings.set([]);
    this.saveStatus.set('');
    this.message.set('');
    this.activeSuite.set(suite);
    this.abort = new AbortController();
    try {
      const sink = this.resultSink();
      const machineSink = sink && isDevMode() ? (typeof sink === 'string' ? sink : DEFAULT_TEST_SINK_PATH) : undefined;
      // Pictures go only to the receiver, so without one they are not taken.
      const thumbnails: TestCaseThumbnails[] = [];
      const onThumbnails = machineSink && options.thumbnails ? (entry: TestCaseThumbnails) => { thumbnails.push(entry); } : undefined;
      const recordings: TestCaseRecording[] = [];
      const onRecordings = machineSink && options.recordings ? (entry: TestCaseRecording) => { recordings.push(entry); } : undefined;
      const result = await this.session.run(suite, this.adapter(), { ...options, jobId, recordings: !!onRecordings, ...(this.launchLoad ? { load: this.launchLoad } : {}), machineSink, onThumbnails, onRecordings }, (progress) => {
        if (this.destroyed) return;
        this.progress.set(progress);
        this.progressChange.emit(progress);
      }, this.abort.signal);
      if (!this.destroyed) {
        const withLink = { ...result, rerunUrl: buildTestLaunchUrl(this.linkBase(), result.suite, options.profile, options.repetitions, options.mode, options.thumbnails, options) };
        this.lastRunThumbnails = thumbnails;
        this.lastRunRecordings = recordings;
        this.result.set(withLink);
        this.completed.emit(withLink);
        const saved = this.saveResult(withLink, thumbnails, recordings);
        if (jobId || this.compact()) await saved;
        else void saved.then(() => this.copyWhenFinished(withLink));
      }
    } catch (error) {
      if (!this.destroyed) this.message.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.running.set(false);
      this.form.enable({ emitEvent: false });
      this.syncRecordingAvailability();
    }
  }

  /** Scenarios of the suite chosen in the form, for the batch picker. */
  selectedScenarios(): readonly { id: string; label: string }[] {
    const suite = this.suites().find((item) => testSuiteKey(item) === this.form.controls.suite.value);
    return suite?.scenarios ?? [];
  }

  onTestQueryInput(event: Event): void { this.testQuery.set((event.target as HTMLInputElement).value); }

  /** Runs one found scenario with the form's current mode, profile and repetitions. */
  runFound(test: TestBatchTest): Promise<void> {
    if (this.compact() && !this.running()) {
      this.selectFoundSuite(test);
      this.batchTests.set([test]);
    }
    return this.runBatch([test]);
  }

  addFoundToBatch(test: TestBatchTest): void { this.batchTests.update((tests) => [...tests, test]); }

  /** Points the suite picker at a found scenario's suite, so Run suite and the launch link use it. */
  selectFoundSuite(test: TestBatchTest): void {
    const suite = this.suites().find((item) => item.id === test.suiteId && item.version === test.suiteVersion);
    if (suite) this.form.controls.suite.setValue(testSuiteKey(suite));
  }

  addToBatch(): void {
    const suite = this.suites().find((item) => testSuiteKey(item) === this.form.controls.suite.value);
    const scenarioId = this.batchScenario.value || suite?.scenarios[0]?.id;
    if (!suite || !scenarioId) return;
    this.batchTests.update((tests) => [...tests, { suiteId: suite.id, suiteVersion: suite.version, scenarioId }]);
  }

  /** Keeps A/B rounds in one session; independent scenarios retain incremental batch saves. */
  runAll(mode?: TestMode): Promise<void> {
    const suite = this.suites().find((item) => testSuiteKey(item) === this.form.controls.suite.value);
    if (!suite) return Promise.resolve();
    if (suite.ablation) return this.runSelected(mode);
    const tests = suite.scenarios.map((scenario) => ({ suiteId: suite.id, suiteVersion: suite.version, scenarioId: scenario.id }));
    return this.runBatch(tests, mode);
  }

  removeFromBatch(index: number): void { this.batchTests.update((tests) => tests.filter((_, i) => i !== index)); }

  clearBatch(): void { this.batchTests.set([]); }

  batchLabel(test: TestBatchTest): string {
    const suite = this.suites().find((item) => item.id === test.suiteId && item.version === test.suiteVersion);
    return `${suite?.title ?? test.suiteId} · v${test.suiteVersion} · ${suite?.scenarios.find((item) => item.id === test.scenarioId)?.label ?? test.scenarioId}`;
  }

  /**
   * Runs the batch's tests in order, one `TestSession` run each, with that test's own limit. A failed or throwing test is
   * recorded and the batch goes on; each result is saved to the sink as soon as its test ends, so a crash keeps the
   * earlier ones. Cancel stops after the running test. When all are done, every summary is copied (or `Copy all` does it).
   */
  async runBatch(tests: readonly TestBatchTest[] = this.batchTests(), mode?: TestMode, jobId?: string): Promise<void> {
    if (this.running() || !this.available() || this.externalBusy() || this.form.invalid || !tests.length) return;
    const options = { ...this.form.getRawValue(), ...(mode ? { mode } : {}) };
    if (options.recordings && (!this.recordingAvailable() || tests.some(test => {
      const suite = this.owner(test);
      return suite?.purpose === 'performance' || suite?.evidence === 'cpu';
    }))) {
      this.message.set('Video recording needs a dev result sink, a recording adapter and visual or functional tests.');
      return;
    }
    this.beginSelection(tests, mode);
    this.running.set(true);
    this.form.disable({ emitEvent: false });
    this.result.set(null);
    this.savedFile.set(undefined);
    this.savedRecordings.set([]);
    this.saveStatus.set('');
    this.message.set('');
    this.batchEntries.set([]);
    this.abort = new AbortController();
    let cancelled = false;
    try {
      const sink = this.resultSink();
      const machineSink = sink && isDevMode() ? (typeof sink === 'string' ? sink : DEFAULT_TEST_SINK_PATH) : undefined;
      for (const [index, test] of tests.entries()) {
        if (this.abort.signal.aborted || this.destroyed) { cancelled = true; break; }
        const suite = this.suites().find((item) => item.id === test.suiteId && item.version === test.suiteVersion);
        const scenario = suite?.scenarios.find((item) => item.id === test.scenarioId);
        if (!suite || !scenario) { this.message.set(`Unknown test in batch: ${test.suiteId}@${test.suiteVersion} ${test.scenarioId}`); continue; }
        // One scenario per run; a suite-level ablation only makes sense while its rounds are present.
        const single: TestSuite<TSettings> = { ...suite, scenarios: [scenario], ...(scenario.ablation ? {} : { ablation: undefined }) };
        this.activeSuite.set(single);
        const thumbnails: TestCaseThumbnails[] = [];
        const onThumbnails = machineSink && options.thumbnails ? (entry: TestCaseThumbnails) => { thumbnails.push(entry); } : undefined;
        const recordings: TestCaseRecording[] = [];
        const onRecordings = machineSink && options.recordings ? (entry: TestCaseRecording) => { recordings.push(entry); } : undefined;
        const repetitions = test.repetitions ?? options.repetitions;
        try {
          const result = await this.session.run(single, this.adapter(), { ...options, jobId, recordings: !!onRecordings, repetitions, ...(this.launchLoad ? { load: this.launchLoad } : {}), machineSink, onThumbnails, onRecordings }, (progress) => {
            if (this.destroyed) return;
            this.progress.set(progress && !this.compact() ? { ...progress, label: `test ${index + 1} of ${tests.length}${progress.label ? ` · ${progress.label}` : ''}` } : progress);
            this.progressChange.emit(progress);
          }, this.abort.signal);
          if (this.destroyed) break;
          const withLink = { ...result, rerunUrl: test.scenarioId.includes(',') ? undefined : buildTestBatchLaunchUrl(this.linkBase(), [test], options.profile, repetitions, options.mode, options.thumbnails, options) };
          this.completed.emit(withLink);
          // Saved before the next test starts, so a later crash keeps this result.
          const savedFile = await this.saveResult(withLink, thumbnails, recordings);
          this.batchEntries.update((entries) => [...entries, { run: withLink, savedFile, recordings: [...this.savedRecordings()] }]);
          if (this.compact() && tests.length === 1) {
            this.lastRunThumbnails = thumbnails;
            this.lastRunRecordings = recordings;
            this.result.set(withLink);
          }
          if (result.status === 'cancelled') { cancelled = true; break; }
        } catch (error) {
          if (!this.destroyed) this.message.set(error instanceof Error ? error.message : String(error));
        }
      }
    } finally {
      this.running.set(false);
      this.form.enable({ emitEvent: false });
      this.syncRecordingAvailability();
    }
    if (!this.compact() && !jobId && !this.destroyed && !cancelled && this.batchEntries().length) await this.copyBatchWhenFinished();
  }

  /** Copies every test's summary; the button covers a tab that was not focused when the batch ended. */
  async copyAll(): Promise<void> {
    try { await this.doc.defaultView?.navigator.clipboard.writeText(this.batchText()); this.message.set('Copied all summaries'); }
    catch { this.message.set('Clipboard unavailable; select the text under Batch summaries.'); }
  }

  private async copyBatchWhenFinished(): Promise<void> {
    if (!this.copyOnFinish() || !this.copyWhenDone.value) return;
    const notCopied = 'Not copied (tab not focused); press Copy all';
    if (!this.doc.hasFocus()) { this.message.set(notCopied); return; }
    try {
      await this.doc.defaultView?.navigator.clipboard.writeText(this.batchText());
      if (!this.destroyed) this.message.set('Copied all summaries');
    } catch { if (!this.destroyed) this.message.set(notCopied); }
  }

  cancel(): void { this.abort?.abort(); }

  /** Reviewer acceptance is explicit and never inferred from automated completion. */
  review(verdict: 'accepted' | 'rejected'): void {
    const result = this.result();
    if (!result || result.visualReview !== 'pending' || result.status === 'failed' || result.status === 'cancelled') return;
    const reviewed = { ...result, visualReview: verdict, reviewNotes: this.reviewNotes.value };
    this.result.set(reviewed);
    if (this.batchEntries().length === 1) this.batchEntries.update(([entry]) => [{ ...entry, run: reviewed }]);
    this.completed.emit(reviewed);
    void this.saveResult(reviewed, this.lastRunThumbnails, this.lastRunRecordings);
  }

  /** Whether this page can persist host-created recordings through its development receiver. */
  recordingAvailable(): boolean {
    const sink = this.resultSink();
    return isDevMode() && !!sink && !!this.adapter().recording;
  }

  canRecordSelectedSuite(): boolean {
    const suite = this.suites().find((item) => testSuiteKey(item) === this.form.controls.suite.value);
    return this.recordingAvailable() && suite?.purpose !== 'performance' && suite?.evidence !== 'cpu';
  }

  private syncRecordingAvailability(): void {
    if (this.running()) return;
    const control = this.form.controls.recordings;
    if (this.canRecordSelectedSuite()) {
      if (control.disabled) control.enable({ emitEvent: false });
    } else {
      if (control.value) control.setValue(false, { emitEvent: false });
      if (control.enabled) control.disable({ emitEvent: false });
    }
  }

  recordingUrl(file: string): string {
    const sink = this.resultSink();
    return videoUrl(typeof sink === 'string' ? sink : DEFAULT_TEST_SINK_PATH, file);
  }

  /** Image/video data ride in bounded upload fields; the result JSON shown and copied never contains media bytes. */
  private async saveResult(result: TestRunResult<TSettings>, thumbnails: readonly TestCaseThumbnails[], recordings: readonly TestCaseRecording[] = []): Promise<string | undefined> {
    const sink = this.resultSink();
    if (!sink || !isDevMode()) { this.saveStatus.set(''); return undefined; }
    const url = typeof sink === 'string' ? sink : DEFAULT_TEST_SINK_PATH;
    const failed = 'Result not saved (receiver unreachable): use Download JSON.';
    try {
      const thumbnailUploads = thumbnails.length ? await encodeThumbnailUploads(thumbnails) : undefined;
      const recordingUploads = recordings.length ? await encodeTestRecordingUploads(recordings) : undefined;
      const upload = { ...result, ...(thumbnailUploads ? { thumbnailUploads } : {}), ...(recordingUploads ? { recordingUploads } : {}) };
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(upload) });
      const body = response.ok ? await response.json().catch(() => null) as { ok?: boolean; file?: string; thumbnails?: readonly string[]; recordings?: readonly SavedTestRecording[]; dropped?: readonly string[] } | null : null;
      if (this.destroyed) return undefined;
      // A dev server without the sink proxy answers 200 with the app's HTML: that is not a save.
      if (response.ok && body?.ok !== true) { this.saveStatus.set(`Result not saved: ${url} is not the test receiver (is the sink proxy set up?). Use Download JSON.`); return undefined; }
      this.savedFile.set(body?.file);
      this.savedRecordings.set(body?.recordings ?? []);
      const images = body?.thumbnails?.length ? ` with ${body.thumbnails.length} thumbnail${body.thumbnails.length > 1 ? 's' : ''}` : '';
      const videos = body?.recordings?.length ? ` with ${body.recordings.length} video recording${body.recordings.length > 1 ? 's' : ''}` : '';
      const dropped = body?.dropped?.length ? `; ${body.dropped.length} artifact${body.dropped.length > 1 ? 's' : ''} dropped (${body.dropped[0]})` : '';
      if (dropped) this.droppedEvidence.set(true);
      this.saveStatus.set(body ? `Result saved${body.file ? `: ${body.file}` : ''}${images}${videos}${dropped}` : `${failed} (HTTP ${response.status})`);
      return body?.file;
    } catch { if (!this.destroyed) this.saveStatus.set(failed); return undefined; }
  }

  /** Summaries are over provider readings, which may be batched; no GPU-pass attribution is inferred. */
  metricText(metric: TestMetric): string {
    if (!metric.samples.length) return `${metric.name}: unavailable (${metric.unavailableReason ?? 'no readings'})`;
    if (metric.samples.some((sample) => !Number.isFinite(sample))) return `${metric.name}: invalid readings`;
    const mean = metric.samples.reduce((sum, value) => sum + value, 0) / metric.samples.length;
    const p95 = nearestRankPercentile([...metric.samples].sort((a, b) => a - b), 0.95);
    return `${metric.name}: mean ${mean.toFixed(2)}, p95 ${p95.toFixed(2)} ${metric.unit} · ${metric.samples.length} provider readings`;
  }

  /**
   * After a run's save has settled (saved or failed), copies the hand-off text once. Chrome allows `writeText` without a
   * click only in a focused tab; any refusal is reported in the message and never thrown.
   */
  private async copyWhenFinished(run: TestRunResult<TSettings>): Promise<void> {
    if (this.destroyed || !this.copyOnFinish() || !this.copyWhenDone.value || run.status === 'cancelled') return;
    const notCopied = 'Not copied (tab not focused); press Copy for agent';
    if (!this.doc.hasFocus()) { this.message.set(notCopied); return; }
    try {
      await this.doc.defaultView?.navigator.clipboard.writeText(testRunAgentText(run, this.savedFile()));
      if (!this.destroyed) this.message.set('Copied for the agent');
    } catch { if (!this.destroyed) this.message.set(notCopied); }
  }

  /** Copies the short hand-off text: suite, mode, verdicts, the saved file and every problem. */
  async copyForAgent(): Promise<void> {
    try { await this.doc.defaultView?.navigator.clipboard.writeText(this.agentText()); this.message.set('Copied for the agent'); }
    catch { this.message.set('Clipboard unavailable; select the text under Details.'); }
  }

  /** The card shows at most this many problem lines; Details and the agent text have them all. */
  readonly maxProblemLines = 8;
  readonly reviewable = computed(() => {
    const run = this.result();
    return run?.visualReview === 'pending' && run.status !== 'cancelled' && run.status !== 'failed';
  });

  /** Keep diagnostics, budget outcomes and a human decision independent of session completion. */
  readonly outcomes = computed(() => {
    const result = this.result();
    const runs = result ? [result] : this.batchEntries().map(entry => entry.run);
    return runs.map(run => {
      const survey = run.cases.some(item => item.metrics.some(metric =>
        metric.name === 'checksWouldFail' && metric.unit === 'checks' && metric.samples.some(value => value > 0)));
      const failed = run.status === 'failed' || run.performanceVerdict === 'fail' || run.visualReview === 'rejected';
      const checks = survey ? 'Survey found issues' : run.automatedVerdict === 'pass' ? 'Checks passed'
        : run.automatedVerdict === 'fail' ? 'Checks failed' : 'No automated checks';
      const timing = run.performanceVerdict === 'not-run' ? '' : ` · Timing ${run.performanceVerdict}`;
      const visual = run.visualReview === 'not-required' || run.status === 'failed' ? '' : ` · Visual review ${run.visualReview}`;
      const title = run.suite.scenarios.length === 1 ? run.suite.scenarios[0].label : run.suite.title;
      const reason = run.cases.flatMap(item => item.checks).find(check => !check.passed || check.detail?.startsWith('WOULD FAIL'));
      const detail = reason ? [reason.name, reason.detail?.replace(/^WOULD FAIL: /, '')].filter(Boolean).join(' — ')
        : run.errors[0] ?? run.cases.flatMap(item => item.validityIssues)[0] ?? run.performanceNotes?.[0];
      const status = run.status === 'inconclusive' ? 'Inconclusive · ' : '';
      return { title, failed, warning: survey || run.status !== 'completed' || run.performanceVerdict === 'inconclusive',
        text: run.status === 'cancelled' ? 'Cancelled' : status + checks + timing + visual,
        detail: run.status === 'cancelled' ? undefined : detail };
    });
  });

  /** Title of the suite being run, shown alone while a run is active so the viewer still sees what is running. */
  runningTitle(): string {
    const suite = this.activeSuite();
    return suite ? `${suite.title} · v${suite.version}` : 'Running test';
  }

  caseText(state: TestProgress, showLabel = true): string {
    const current = state.phase === 'preparing' || state.phase === 'restoring' ? state.completed : Math.min(state.total, state.completed + 1);
    return `${current} of ${state.total}${showLabel && state.label ? ` · ${state.label}` : ''}`;
  }

  phaseText(state: TestProgress): string {
    if (state.phase === 'paused') return `Paused: ${state.pausedReason || 'page away'}. Come back to this tab to continue.`;
    return `${state.phase}${state.retry ? ` · redo ${state.retry}` : ''}`;
  }

  async copyResult(): Promise<void> {
    try { await this.doc.defaultView?.navigator.clipboard.writeText(this.resultText()); this.message.set('Result copied'); }
    catch { this.message.set('Clipboard unavailable; select the result text or download JSON.'); }
  }

  /** Copies a passive link to the current selection, even when this page was opened by an agent. */
  copySelectionLink(): Promise<void> {
    return this.copyLink(this.batchTests(), false);
  }

  async copyBatchLink(): Promise<void> {
    if (this.batchTests().length) await this.copyLink(this.batchTests(), true);
  }

  copyLaunchLink(): Promise<void> { return this.copyLink([], true); }

  private linkBase(): string {
    const base = new URL(this.doc.location.href);
    base.username = base.password = '';
    // Keep page settings such as backend. Do not forward stale test options or common sign-in parameters.
    new URLSearchParams(base.search).forEach((_, name) => {
      if (name.startsWith('test') || /^(?:access_token|token|auth|code|session|api[_-]?key)$/i.test(name)) base.searchParams.delete(name);
    });
    return base.href;
  }

  private async copyLink(tests: readonly TestBatchTest[], autoStart: boolean): Promise<void> {
    const suite = this.suites().find((item) => testSuiteKey(item) === this.form.controls.suite.value);
    if (!suite || this.form.invalid) return;
    const options = this.form.getRawValue();
    const link = { autoStart, recordings: options.recordings };
    let url: string;
    try {
      const base = this.linkBase();
      url = tests.length
        ? buildTestBatchLaunchUrl(base, tests, options.profile, options.repetitions, options.mode, options.thumbnails, link)
        : buildTestLaunchUrl(base, suite, options.profile, options.repetitions, options.mode, options.thumbnails, link);
      parseTestLaunch(new URL(url), this.suites());
    } catch (error) { this.message.set(error instanceof Error ? error.message : String(error)); return; }
    try {
      const clipboard = this.doc.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error();
      await clipboard.writeText(url);
      this.message.set(!autoStart ? 'Link copied · opens without running' : tests.length ? 'Batch launch link copied' : 'Exact-version launch link copied');
    }
    catch { this.message.set(url); }
  }

  downloadResult(): void {
    const result = this.result();
    if (!result) return;
    const url = URL.createObjectURL(new Blob([this.resultText()], { type: 'application/json' }));
    const link = this.doc.createElement('a');
    link.href = url;
    link.download = `${result.suite.id}-v${result.suite.version}-${result.runId}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
