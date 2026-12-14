import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { awayVerdict, buildRunUrl, QUEUE_DIR, QUEUE_STEP_ASIDE_MS, chromeArgs, classifyPrograms, cpuPercent, createRunQueue, findChrome, validSharedSlot, waitForRunSlot, yieldQueue, getJson, HEADLESS_WINDOW, HEAVY_PROGRAMS, listHeavyPrograms, loadSidecarName, needsAwaySwitch, noResultMessage, parseArgs, parseProcessNames, percentStats, quietVerdict, startLoadSampler, summarizeLoad } from './triangular-test-run.mjs';
import { loadText, summaryJson } from './triangular-test-summary.mjs';
import { collectJob, expectedSaves, jobIssues } from './triangular-test-job.mjs';
import { comparisonFor, indexEvidence } from './triangular-test-comparison.mjs';
import { baselineFromRun } from './triangular-test-baseline.mjs';
import { createReceiver, loadConfig, SINK_PATH } from './triangular-test-receiver.mjs';

test('awayVerdict: requires explicit, expiring permission for unattended display use', () => {
  const now = Date.parse('2026-10-21T15:00:00Z');
  assert.equal(awayVerdict(undefined, now).ok, false);
  assert.equal(awayVerdict(JSON.stringify({ away: true, expiresAt: now + 60_000 }), now).ok, true);
  assert.equal(awayVerdict(JSON.stringify({ away: true }), now).ok, false);
  assert.equal(awayVerdict(JSON.stringify({ away: false, expiresAt: now + 60_000 }), now).ok, false);
  assert.match(awayVerdict(JSON.stringify({ away: true, expiresAt: now - 1 }), now).reason, /expired/);
  assert.equal(awayVerdict('{"away":tr', now).ok, false);
  assert.equal(parseArgs(['--url', 'http://x/', '--suite', 's', '--version', '1', '--away-wait-min', '0']).awayWaitMin, 0);
});

test('parseArgs needs url, suite and version, and checks the rest', () => {
  const ok = parseArgs(['--url', 'http://app.localhost:4200/lab', '--suite', 's', '--version', '2', '--no-thumbnails', '--timeout-min', '5']);
  assert.equal(ok.version, 2);
  assert.equal(ok.thumbnails, false);
  assert.equal(ok.timeoutMin, 5);
  assert.equal(ok.mode, 'standard');
  assert.throws(() => parseArgs(['--url', 'http://x/', '--suite', 's']), /required/);
  assert.throws(() => parseArgs(['--url', 'http://x/', '--suite', 's', '--version', '1', '--mode', 'fast']), /--mode/);
  assert.throws(() => parseArgs(['--url', 'http://x/', '--suite', 's', '--version', '1', '--repetitions', '9']), /1-5/);
  assert.throws(() => parseArgs(['--bogus', '1']), /Unknown/);
});

test('buildRunUrl selects the suite and autostarts, keeping the page\'s own query', () => {
  const url = new URL(buildRunUrl('http://app.localhost:4200/lab?backend=webgpu', { suite: 's', version: 3, profile: 'visible-browser', mode: 'standard', repetitions: 2, thumbnails: false }));
  assert.equal(url.searchParams.get('backend'), 'webgpu');
  assert.equal(url.searchParams.get('testSuite'), 's');
  assert.equal(url.searchParams.get('testVersion'), '3');
  assert.equal(url.searchParams.get('testRepetitions'), '2');
  assert.equal(url.searchParams.get('testThumbnails'), '0');
  assert.equal(url.searchParams.get('testAutoStart'), '1');
});

test('the run queue is first come, first served across launchers, and drops dead tickets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-queue-'));
  const alive = new Set([11, 22]);
  let clock = 1000;
  const make = (pid) => createRunQueue({ dir, pid, now: () => clock++, alive: (p) => alive.has(p) });
  writeFileSync(join(dir, '5-99.json'), '{}');
  const a = make(11);
  const b = make(22);
  a.enter({ suite: 'one', version: 1 });
  b.enter({ suite: 'two', version: 1 });
  assert.deepEqual(a.ahead(), []);
  assert.deepEqual(b.ahead().map((t) => t.suite), ['one']);
  assert.equal(readdirSync(dir).includes('5-99.json'), false, 'dead pid 99 removed');
  a.leave();
  assert.deepEqual(b.ahead(), []);
  b.enter({ suite: 'two', version: 1 });
  alive.delete(22);
  const c = make(33);
  alive.add(33);
  c.enter({ suite: 'three', version: 1 });
  assert.deepEqual(c.ahead(), [], 'a crashed launcher does not block the queue');
});

test('ready jobs can always pass a quiet GPU probe, timing runs still queue in order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-queue-'));
  const alive = new Set([1, 2, 3]);
  let clock = 1000;
  const make = (pid) => createRunQueue({ dir, pid, now: () => clock, alive: (p) => alive.has(p) });
  const quiet = make(1);
  const noisy = make(2);
  quiet.enter({ suite: 'smoke', version: 1, waitsFor: 'owner away, quiet GPU' });
  clock += 1;
  noisy.enter({ suite: 'ribcage B3' });
  assert.deepEqual(noisy.ahead(), [], 'the noisy job runs past');
  assert.equal(noisy.start(), true);
  assert.deepEqual(quiet.ahead().map((t) => t.suite), ['ribcage B3'], 'nobody starts while it runs');
  assert.equal(quiet.start(), false);
  noisy.leave();
  assert.deepEqual(quiet.ahead(), []);
  clock += QUEUE_STEP_ASIDE_MS;
  const late = make(3);
  late.enter({ suite: 'late' });
  assert.deepEqual(late.ahead(), [], 'the old 30 minute limit does not block a ready check');
  late.leave();
  late.enter({ suite: 'other timing', waitsFor: 'quiet GPU' });
  assert.deepEqual(late.ahead().map(t => t.suite), ['smoke']);
});

test('browser checks can pass an old CPU probe until the measurement starts', t => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-queue-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const make = (pid, ms) => createRunQueue({ dir, pid, now: () => ms, alive: () => true });
  const cpu = make(1, 1000);
  cpu.enter({ waitsFor: 'CPU at or under 15%' });
  const browser = make(2, 1000 + 55 * 60_000);
  for (const waitsFor of [undefined, 'quiet GPU']) {
    browser.enter({ waitsFor });
    assert.equal(browser.start(), true);
    assert.equal(cpu.start(), false);
    browser.leave();
  }
  assert.equal(cpu.start(), true);
  browser.enter({});
  assert.equal(browser.start(), false);
});

test('quietVerdict: browsers and the compositor are ignored, a game or a high load is not', () => {
  const browsers = [{ pid: 1, name: 'chrome.exe' }, { pid: 2, name: '[Insufficient Permissions]' }, { pid: 3, name: 'dwm.exe' }];
  assert.equal(quietVerdict([0, 1, 2, 0], browsers, { maxPct: 10 }).quiet, true);
  assert.equal(quietVerdict([40, 45, 50], browsers, { maxPct: 10 }).quiet, false);
  const game = quietVerdict([0, 0], [...browsers, { pid: 4, name: 'League of Legends.exe' }], { maxPct: 10 });
  assert.equal(game.quiet, false);
  assert.match(game.reason, /League of Legends/);
  assert.match(quietVerdict([], [], { maxPct: 10 }).reason, /not checked/);
});

test('a ready check can start mid-probe. A lost claim needs fresh quiet readings even after a long queue delay', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-probe-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = 1000;
  const now = () => clock;
  const make = pid => createRunQueue({ dir, pid, now, alive: () => true });
  const timing = make(1);
  const ready = make(2);
  let probes = 0;
  const options = parseArgs(['--url', request.url, '--suite', 'timing', '--version', '1', '--profile', 'headless-hardware']);
  assert.equal(options.queueWaitMin, 120);
  const result = await waitForRunSlot(timing, options, dir, 1, () => {}, {
    now,
    async readings(seconds, index) {
      assert.equal(index, 1);
      probes++;
      clock += seconds * 1000;
      if (probes === 1) {
        ready.enter({ suite: 'other' });
        assert.equal(ready.start(), true);
      }
      return { utils: [probes === 2 ? 75 : 1], apps: [] };
    },
    async pause(ms) {
      if (probes === 1) {
        assert.equal(ms, 2000);
        assert.equal(ready.ahead().length, 0);
        clock += 150_000;
        ready.leave();
      } else {
        assert.equal(ms, 30_000);
        assert.deepEqual(readdirSync(dir), [], 'the busy retry holds no ticket');
        clock += ms;
      }
    },
  });
  assert.deepEqual(result, { waitMs: { queue: 150_000, gpu: 60_000, away: 0 } });
  assert.equal(probes, 3);
  ready.enter({ suite: 'late check' });
  assert.equal(ready.start(), false, 'the measurement has exclusive access');
  timing.leave();
  assert.equal(ready.start(), true);
});

test('queue and quiet deadlines stop unstarted jobs and leave no ticket', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-limits-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = 1000;
  const now = () => clock;
  const make = pid => createRunQueue({ dir, pid, now, alive: () => true });
  const timing = make(1);
  const ready = make(2);
  const options = parseArgs(['--url', request.url, '--suite', 'timing', '--version', '1',
    '--profile', 'headless-hardware', '--queue-wait-min', '0.05', '--quiet-wait-min', '0.1']);
  let probes = 0;
  const attempt = () => waitForRunSlot(timing, options, dir, 0, () => {}, {
    now, pause: async ms => { clock += ms; },
    readings: async () => { probes++; clock += 1000; return { utils: [80], apps: [] }; },
  });
  ready.enter({ suite: 'earlier' });
  assert.equal(ready.start(), true);
  const blocked = await attempt();
  assert.match(blocked.reason, /queue wait expired/);
  assert.equal(blocked.waitMs.queue, 3000);
  assert.equal(probes, 0);
  ready.leave();
  assert.deepEqual(readdirSync(dir), []);
  const busy = await attempt();
  assert.match(busy.reason, /quiet wait expired/);
  assert.equal(busy.waitMs.gpu, 6000);
  assert.equal(probes, 1);
  options.quietWaitMin = 0;
  assert.match((await attempt()).reason, /GPU not quiet/);
  assert.equal(probes, 2);
  assert.deepEqual(readdirSync(dir), []);
});

test('standalone queue expiry returns exit 3 and a receipt without launching the browser', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-wait-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = { ...loadConfig(root), machineSampling: false };
  const server = createReceiver(root, config);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const dir = join(root, QUEUE_DIR);
  const active = createRunQueue({ dir });
  const name = active.enter({ suite: 'earlier' });
  assert.equal(active.start(), true);
  const args = [join(import.meta.dirname, 'triangular-test-run.mjs'), '--suite', 'timing', '--version', '1',
    '--url', 'http://127.0.0.1:' + server.address().port + '/?testCases=a,b', '--profile', 'headless-hardware',
    '--chrome', join(root, 'unavailable'), '--queue-wait-min', '0.001'];
  await assert.rejects(promisify(execFile)(process.execPath, args, { cwd: root, windowsHide: true, timeout: 15_000,
    env: { ...process.env, TMPDIR: root, TEMP: root, TMP: root } }), error => {
    assert.equal(error.code, 3, error.stderr);
    assert.match(error.stderr, /queue wait expired/);
    assert.doesNotMatch(error.stdout, /opening http/);
    return true;
  });
  assert.deepEqual(readdirSync(dir), [name]);
  const jobs = join(root, config.outputDir, 'jobs');
  const receipts = readdirSync(jobs);
  assert.equal(receipts.length, 1);
  const receipt = JSON.parse(readFileSync(join(jobs, receipts[0]), 'utf8'));
  assert.equal(receipt.exitCode, 3);
  assert.ok(receipt.waitMs.queue >= 60);
  assert.equal(receipt.waitMs.gpu, 0);
  assert.deepEqual(receipt.missing.map(s => s.scenario), ['a', 'b']);
  assert.deepEqual(receipt.runs, []);
});

test('a parked job gives up its place even after the old age limit and rejoins behind ready work', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-park-'));
  let clock = 0;
  const queue = pid => createRunQueue({ dir, pid, now: () => clock, alive: () => true });
  const quiet = queue(1);
  const ready = queue(2);
  const fields = { waitsFor: 'quiet GPU', suite: 'timing' };
  quiet.enter(fields);
  clock += QUEUE_STEP_ASIDE_MS + 1;
  ready.enter({ suite: 'ready' });
  assert.deepEqual(ready.ahead(), []);
  await yieldQueue(quiet, fields, 30_000, async delay => {
    assert.deepEqual(ready.ahead(), []);
    assert.equal(ready.start(), true);
    clock += delay;
  });
  assert.equal(quiet.ahead().length, 1);
  ready.leave();
  assert.equal(quiet.start(), true);
  quiet.leave();
});

test('chromeArgs use a throwaway profile, full screen and the precise GPU timer flag; findChrome checks the usual paths', () => {
  const args = chromeArgs('C:\\tmp\\p', 'http://x/');
  assert.ok(args.includes('--user-data-dir=C:\\tmp\\p'));
  assert.ok(args.includes('--start-fullscreen'));
  assert.ok(args.includes('--enable-webgpu-developer-features'));
  assert.equal(args.at(-1), 'http://x/');
  const path = findChrome('win32', (p) => p.startsWith('C:\\PF'), { PROGRAMFILES: 'C:\\PF' });
  assert.equal(path, join('C:\\PF', 'Google', 'Chrome', 'Application', 'chrome.exe'));
  assert.equal(findChrome('linux', () => false, {}), undefined);
});

test('chromeArgs keep a covered window rendering, with one merged --disable-features', () => {
  const args = chromeArgs('C:\tmp\p', 'http://x/');
  for (const flag of ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling']) {
    assert.ok(args.includes(flag), flag);
  }
  const features = args.filter((arg) => arg.startsWith('--disable-features'));
  assert.equal(features.length, 1, 'a second --disable-features would replace the first');
  assert.ok(features[0].slice('--disable-features='.length).split(',').includes('CalculateNativeWinOcclusion'));
});

test('headless-hardware starts hidden headless Chrome on the real GPU at a fixed window size', () => {
  const args = chromeArgs('C:\\tmp\\p', 'http://x/', { profile: 'headless-hardware' });
  assert.ok(args.includes('--headless=new'));
  assert.ok(!args.includes('--start-fullscreen'));
  for (const flag of ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--enable-webgpu-developer-features',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling']) assert.ok(args.includes(flag), flag);
  assert.ok(!args.includes('--disable-gpu'));
  assert.ok(!args.some((arg) => /swiftshader/i.test(arg)));
  assert.ok(args.includes(`--window-size=${HEADLESS_WINDOW.width},${HEADLESS_WINDOW.height}`));
  assert.ok(args.includes(`--force-device-scale-factor=${HEADLESS_WINDOW.scaleFactor}`));
  assert.equal(args.at(-1), 'http://x/');
  assert.ok(chromeArgs('p', 'http://x/', { profile: 'headless-hardware', windowSize: { width: 1280, height: 720 } }).includes('--window-size=1280,720'));
});

test('visible profiles keep the full-screen args: no headless, window size or GPU overrides', () => {
  for (const profile of ['visible-browser', 'human-observed']) {
    const args = chromeArgs('p', 'http://x/', { profile });
    assert.ok(args.includes('--start-fullscreen'));
    assert.ok(!args.some((arg) => /^--(headless|window-size|force-device-scale-factor|use-angle|enable-gpu|ignore-gpu-blocklist|enable-unsafe-webgpu)/.test(arg)));
  }
  assert.deepEqual(chromeArgs('p', 'http://x/'), chromeArgs('p', 'http://x/', { profile: 'visible-browser' }));
});

test('--window-size is parsed as WxH and checked', () => {
  const base = ['--url', 'http://x/', '--suite', 's', '--version', '1'];
  assert.deepEqual(parseArgs([...base, '--window-size', '1280x720']).windowSize, { width: 1280, height: 720 });
  assert.equal(parseArgs(base).windowSize, undefined);
  assert.throws(() => parseArgs([...base, '--window-size', '1280']), /--window-size/);
  assert.throws(() => parseArgs([...base, '--window-size', 'axb']), /--window-size/);
});

test('only visible profiles wait for the away switch', () => {
  assert.equal(needsAwaySwitch('headless-hardware'), false);
  assert.equal(needsAwaySwitch('visible-browser'), true);
  assert.equal(needsAwaySwitch('human-observed'), true);
});

test('a headless-hardware row is matched by profile; a headed row of the same suite is not', () => {
  const rows = [save('a', { profile: 'visible-browser', file: 'headed' }), save('a', { file: 'headless' })];
  assert.deepEqual(collectJob(rows.map(row => JSON.stringify(row)).join('\n'), request).rows.map(row => row.file), ['headless']);
});

test('noResultMessage reports a timeout as a timeout and a real early close as Chrome closed', () => {
  const timeout = noResultMessage({ chromeClosed: false, timeoutMin: 30 });
  assert.match(timeout, /timed out/);
  assert.match(timeout, /30 min/);
  assert.doesNotMatch(timeout, /Chrome closed/);
  assert.match(noResultMessage({ chromeClosed: true, timeoutMin: 30 }), /^Chrome closed/);
});

test('getJson sends a *.localhost request to 127.0.0.1 with the name in the Host header', async () => {
  const server = createServer((req, res) => { res.end(JSON.stringify({ host: req.headers.host, path: req.url })); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  try {
    assert.deepEqual(await getJson(`http://my-app.localhost:${port}/__triangular-test-sink?x=1`), { host: `my-app.localhost:${port}`, path: '/__triangular-test-sink?x=1' });
  } finally { server.close(); }
});

const base = ['--url', 'http://x/', '--suite', 's', '--version', '1'];

test('--noisy is a flag, off by default, and does not change the away rule', () => {
  assert.equal(parseArgs(base).noisy, false);
  const noisy = parseArgs([...base, '--noisy', '--profile', 'headless-hardware']);
  assert.equal(noisy.noisy, true);
  assert.equal(needsAwaySwitch(noisy.profile), false);
  assert.equal(needsAwaySwitch(parseArgs([...base, '--noisy']).profile), true, 'visible profiles still wait for the away switch');
});

test('buildRunUrl tags the load condition: noisy with --noisy, clean otherwise', () => {
  const opts = { suite: 's', version: 1, profile: 'headless-hardware', mode: 'standard', repetitions: 1, thumbnails: true };
  assert.equal(new URL(buildRunUrl('http://x/lab', opts)).searchParams.get('testLoad'), 'clean');
  assert.equal(new URL(buildRunUrl('http://x/lab', { ...opts, noisy: true })).searchParams.get('testLoad'), 'noisy');
});

test('parseProcessNames reads tasklist CSV and plain name lines', () => {
  const csv = '"System Idle Process","0","Services","0","8 K"\r\n"League of Legends.exe","4242","Console","1","900,000 K"\r\n"Code.exe","10","Console","1","1 K"\r\n';
  assert.deepEqual(parseProcessNames(csv), ['System Idle Process', 'League of Legends.exe', 'Code.exe']);
  assert.deepEqual(parseProcessNames('/usr/bin/claude\nbash\n\n'), ['claude', 'bash']);
  assert.deepEqual(parseProcessNames(undefined), []);
});

test('classifyPrograms groups known heavy programs by category, case-insensitively', () => {
  assert.deepEqual(classifyPrograms(['chrome.exe', 'leagueclientux.exe', 'RiotClientServices.exe', 'CODE.EXE', 'claude.exe']),
    { programs: ['Code.exe', 'LeagueClientUx.exe', 'RiotClientServices.exe', 'claude.exe'], categories: ['game-client', 'ide', 'agent'] });
  assert.deepEqual(classifyPrograms(['League of Legends.exe']), { programs: ['League of Legends.exe'], categories: ['game'] });
  assert.deepEqual(classifyPrograms(['explorer.exe']), { programs: [], categories: [] });
  assert.deepEqual(Object.keys(HEAVY_PROGRAMS), ['game', 'game-client', 'ide', 'agent']);
});

test('listHeavyPrograms makes one call through the injected runner and never throws', async () => {
  const calls = [];
  const run = async (file, args) => { calls.push([file, ...args]); return '"devenv.exe","1","Console","1","1 K"\r\n'; };
  assert.deepEqual(await listHeavyPrograms(run, 'win32'), { programs: ['devenv.exe'], categories: ['ide'] });
  assert.deepEqual(calls, [['tasklist', '/FO', 'CSV', '/NH']]);
  assert.deepEqual(await listHeavyPrograms(async () => 'claude\n', 'linux'), { programs: [], categories: [] });
  assert.deepEqual(await listHeavyPrograms(async () => { throw new Error('no tasklist'); }, 'win32'), { programs: [], categories: [] });
});

test('cpuPercent compares two os.cpus snapshots', () => {
  const snap = (idle, busy) => [{ times: { user: busy, nice: 0, sys: 0, idle, irq: 0 } }];
  assert.equal(cpuPercent(snap(0, 0), snap(75, 25)), 25);
  assert.equal(cpuPercent(snap(10, 10), snap(10, 10)), undefined);
  assert.equal(cpuPercent(snap(0, 0), snap(0, 50)), 100);
});

test('percentStats uses nearest rank and skips non-numbers', () => {
  assert.equal(percentStats([]), undefined);
  assert.equal(percentStats([NaN, undefined]), undefined);
  assert.deepEqual(percentStats([10, 20, 30, 40, 100]), { med: 30, p95: 100, n: 5 });
  assert.deepEqual(percentStats([44.6]), { med: 45, p95: 45, n: 1 });
});

test('summarizeLoad merges both program listings and tags the condition', () => {
  const load = summarizeLoad({ noisy: true, gpu: [40, 50, 60, 70, 80], cpu: [20, 30, 40], start: { programs: ['Code.exe'], categories: ['ide'] },
    end: { programs: ['LeagueClient.exe', 'Code.exe'], categories: ['game-client', 'ide'] } });
  assert.equal(load.condition, 'noisy');
  assert.deepEqual([load.gpuMedPct, load.gpuP95Pct, load.cpuMedPct, load.cpuP95Pct], [60, 80, 30, 40]);
  assert.deepEqual(load.programs, ['Code.exe', 'LeagueClient.exe']);
  assert.deepEqual(load.categories, ['game-client', 'ide']);
  const clean = summarizeLoad({ noisy: false });
  assert.equal(clean.condition, 'clean');
  assert.equal(clean.gpuMedPct, undefined);
  assert.equal(loadSidecarName('suite@v1/run_abc.json'), 'suite@v1/run_abc.load.json');
});

test('startLoadSampler collects injected readings until stopped', async () => {
  let g = 0;
  const stop = startLoadSampler({ intervalMs: 5, gpu: async () => ++g * 10, cpu: async () => 5 });
  await new Promise((done) => setTimeout(done, 40));
  const readings = await stop();
  assert.ok(readings.gpu.length >= 2 && readings.cpu.length === readings.gpu.length);
  assert.equal(readings.gpu[0], 10);
  const missing = await startLoadSampler({ intervalMs: 5, gpu: async () => undefined, cpu: async () => 7 })();
  assert.deepEqual(missing.gpu, []);
});

test('loadText shows condition, gpu and cpu median/p95 and the categories', () => {
  const load = { condition: 'noisy', gpuMedPct: 45, gpuP95Pct: 80, cpuMedPct: 30, cpuP95Pct: 60, categories: ['game-client', 'ide'] };
  assert.equal(loadText({}, load), '  load: noisy gpu 45/80% cpu 30/60% [game-client, ide]');
  assert.equal(loadText({}, { condition: 'clean', cpuMedPct: 5, cpuP95Pct: 9, categories: [] }), '  load: clean gpu n/a cpu 5/9%');
  assert.equal(loadText({ load: 'noisy' }, null), '  load: noisy');
  assert.equal(loadText({}, null), '');
});

const request = { url: 'http://localhost/?testCases=a,b,other@2/c', jobId: 'abc', suite: 's', version: 1,
  profile: 'headless-hardware', mode: 'quick', repetitions: 2, noisy: true };
const save = (id, extra = {}) => ({ suite: 's', version: 1, runId: 'abc.' + id, file: id + '.json', status: 'completed',
  automatedVerdict: 'pass', performanceVerdict: 'not-run', load: 'noisy', profile: 'headless-hardware', mode: 'quick',
  repetitions: 2, cases: { [id]: {} }, ...extra });

test('batch requires exact cases, job, suite and repetition count even across concurrent saves', () => {
  const partial = [save('a'), save('a'), save('b', { runId: 'different.b' }), save('b', { repetitions: 1 }),
    save('c', { suite: 'other', version: 2 })].map(r => JSON.stringify(r)).join('\n');
  assert.deepEqual(collectJob(partial + '\n{', request).missing, [{ suite: 's', version: 1, scenario: 'b' }]);
  const job = collectJob(partial + '\n' + JSON.stringify(save('b')), request);
  assert.deepEqual(job.rows.map(r => r.file), ['a.json', 'b.json', 'c.json']);
  assert.deepEqual(job.missing, []);
  assert.throws(() => expectedSaves({ ...request, url: 'http://localhost/?testCases=a,s@1/a' }), /distinct/);
  assert.equal(new URL(buildRunUrl(request.url, request)).searchParams.get('testJob'), 'abc');
});

test('timing failures cannot pass, noisy functional checks can, strict evidence must be present', () => {
  const survey = save('s', { cases: { s: { metrics: { 'checksWouldFail (checks)': { max: 1 } } } } });
  assert.deepEqual(jobIssues(survey, 'auto', {}), []);
  assert.match(jobIssues(survey, 'functional', {})[0], /would fail/);
  const load = { condition: 'clean', gpuSamples: 2, cpuSamples: 2, categories: [] };
  const row = save('a', { load: 'clean', complete: true, evidence: { context: 'verified' }, performanceVerdict: 'pass', gpuDescription: 'RTX', machine: { gpuSampling: 'ok' }, profile: 'visible-browser' });
  assert.deepEqual(jobIssues(row, 'performance', load), []);
  for (const performanceVerdict of ['fail', 'unassessed', 'inconclusive', 'not-run', undefined]) {
    assert.ok(jobIssues({ ...row, performanceVerdict }, 'performance', load).length);
  }
  assert.ok(jobIssues({ ...row, performanceVerdict: 'fail' }, 'auto', load).length);
  assert.ok(jobIssues({ ...row, evidence: undefined }, 'performance', load).length);
  assert.ok(jobIssues({ ...row, performanceNotes: ['Baseline skipped'] }, 'performance', load).length);
  assert.ok(jobIssues({ ...row, complete: false }, 'functional', load).length);
  assert.ok(jobIssues(row, 'performance', { ...load, categories: ['game'] }).length);
  assert.deepEqual(jobIssues(save('a', { status: 'inconclusive', performanceVerdict: 'inconclusive' }), 'functional', {}), []);
  assert.throws(() => baselineFromRun({ load: 'noisy', cases: [] }), /clean/);
  assert.throws(() => parseArgs(['--url', request.url, '--suite', 's', '--version', '1', '--require', 'performance', '--noisy']), /clean/);
});

test('idle clients follow measured load, a missing reading cannot certify quiet', () => {
  const clients = HEAVY_PROGRAMS['game-client'].map(name => ({ name }));
  assert.equal(quietVerdict([1, 2, 3], clients, { maxPct: 10 }).quiet, true);
  assert.equal(quietVerdict([45, 40], clients, { maxPct: 10 }).quiet, false);
  assert.equal(quietVerdict([], clients, { maxPct: 10 }).quiet, false);
  assert.equal(parseArgs(['--url', request.url, '--suite', 's', '--version', '1']).quietWaitMin, 2);
});

const scenario = id => ({ id, settings: { quality: 1 }, durationMs: 100 });
function sample(id, hour, cases = ['a'], value = 10) {
  return { runId: id, jobId: 'abc', schemaVersion: 1, startedAt: '2026-12-13T0' + hour + ':00:00Z',
    suite: { id: 'demo', version: 1, purpose: 'performance', scenarios: cases.map(scenario) },
    mode: 'standard', repetitions: 1, profile: 'visible-browser', status: 'completed', load: 'clean',
    automatedVerdict: 'pass', performanceVerdict: 'pass', errors: [], visualReview: 'not-required',
    environment: { jsEngine: 'chrome 130', 'gpu.description': 'RTX', 'gpu.vendor': 'nvidia', 'gpu.backend': 'webgpu', viewport: '1920x1080', devicePixelRatio: 1 },
    cases: cases.map(name => ({ scenario: scenario(name), status: 'completed', repetition: 1, metrics: [{ name: 'frame', unit: 'ms', source: 'timer', samples: [value] }] })) };
}

test('real receiver and summary agree across pagination, preserved partial history and incompatible evidence', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-compare-'));
  const config = { ...loadConfig(root), machineSampling: false };
  const server = createReceiver(root, config);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + SINK_PATH;
  const dir = join(root, config.outputDir);
  const load = { condition: 'clean', cpuSamples: 3, gpuSamples: 3, categories: [] };
  for (const item of [sample('old-a', 1), sample('old-b', 2, ['b']), sample('wrong', 3), sample('unrelated', 3, ['c']), sample('now', 4, ['a', 'b'], 15)]) {
    item.environment.evidence = 'cpu-only';
    if (item.runId === 'wrong') item.cases[0].metrics[0].source = 'new clock';
    const response = await fetch(url, { method: 'POST', body: JSON.stringify(item) });
    assert.equal(response.status, 200);
    const { file } = await response.json();
    writeFileSync(join(dir, loadSidecarName(file)), JSON.stringify(load));
  }
  const rows = readFileSync(join(dir, 'index.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(new Set(rows.map(row => row.file)).size, 5);
  const page = await getJson(url + '/runs?limit=1');
  const latest = summaryJson(rows, () => null, null, { last: 1, readLoad: () => load })[0];
  assert.equal(latest.runId, 'now');
  assert.deepEqual(page.runs[0].comparison, latest.comparison);
  assert.deepEqual(latest.comparison.metrics.map(m => [m.id, m.runId, m.change]), [['a', 'old-a', 0.5], ['b', 'old-b', 0.5]]);
  for (const patch of [{ status: 'cancelled' }, { automatedVerdict: 'fail' }, { load: undefined }, { load: 'noisy' },
    { machine: { warnings: ['other-app-measuring'] } }, { complete: false }, { performanceVerdict: 'fail' }]) {
    assert.equal(comparisonFor(rows[4], [{ ...rows[0], ...patch }], () => load).metrics.length, 0);
  }
  const changed = sample('changed', 3);
  changed.environment.evidence = 'cpu-only';
  changed.suite.scenarios[0].settings.quality++;
  assert.equal(comparisonFor(rows[4], [{ ...rows[0], ...indexEvidence(changed) }], () => load).metrics.length, 0);
  const gpu = sample('gpu', 1);
  const old = { ...rows[0], ...indexEvidence(gpu), machine: { gpuSampling: 'ok' } };
  gpu.environment['gpu.description'] = 'AMD';
  const current = { ...rows[4], ...indexEvidence(gpu), machine: { gpuSampling: 'ok' } };
  assert.equal(comparisonFor(current, [old], () => load).metrics.length, 0);
  assert.equal(indexEvidence({ ...gpu, repetitions: 2 }).complete, false);
});

test('matching noisy observations compare pixel counts but never certify frame times', () => {
  const entry = (id, hour, value) => {
    const run = sample(id, hour);
    run.cases[0].metrics.push({ name: 'covered', source: 'image', unit: 'px', samples: [value] });
    const metric = { n: 1, med: value, p95: value };
    return { ...save(id), ...indexEvidence(run), startedAt: run.startedAt,
      cases: { a: { metrics: { 'covered (px)': metric, 'frame (ms)': metric } } } };
  };
  const earlier = entry('a', 1, 100);
  const now = entry('b', 2, 110);
  const compare = other => comparisonFor(now, [other], () => ({ condition: 'noisy', categories: ['game'] }));
  assert.deepEqual(compare(earlier).metrics.map(m => [m.key, m.change]), [['covered (px)', 0.1]]);
  assert.match(compare(earlier).reason, /Noisy/);
  assert.deepEqual(compare({ ...earlier, load: 'clean' }).metrics, []);
});

test('shared functional mode consumes only a live parallel GPU ticket for the right workspace', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-shared-'));
  const name = '123-456.json';
  const ticket = { root: dir, managed: true, running: true, mode: 'parallel', lane: 'gpu' };
  const valid = (patch, alive = true) => {
    writeFileSync(join(dir, name), JSON.stringify({ ...ticket, ...patch }));
    return validSharedSlot(name, dir, dir, () => alive);
  };
  assert.equal(valid({}), true);
  assert.equal(valid({}, false), false);
  for (const patch of [{ root: tmpdir() }, { lane: 'default' }, { running: false }, { managed: false }, { mode: 'exclusive' }]) {
    assert.equal(valid(patch), false);
  }
  assert.equal(validSharedSlot('../' + name, dir, dir, () => true), false);
  const args = ['--url', request.url, '--suite', 's', '--version', '1', '--require', 'functional', '--profile', 'headless-hardware', '--queue-ticket-env', 'TEST_TICKET'];
  assert.throws(() => parseArgs(args), /noisy/);
  args.push('--noisy');
  assert.equal(parseArgs(args).ticketEnv, 'TEST_TICKET');
  for (const extra of [['--keep-open'], ['--profile', 'visible-browser'], ['--require', 'auto'], ['--url', request.url + '&testRecordings=1']]) {
    assert.throws(() => parseArgs([...args, ...extra]), /functional/);
  }
});
