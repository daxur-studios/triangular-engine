import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { baselineFromRun } from './triangular-test-baseline.mjs';
import { caseSummaries, computeFingerprint, createReceiver, loadConfig, MACHINE_PATH, receiverRoot, SINK_PATH, validateFrameSidecar } from './triangular-test-receiver.mjs';
import {
  attachMachine, createMachineMonitor, distribution, machineWarnings, OTHER_APP_MEASURING, parseGpuLine, summarizeCapture, systemProbe, systemSampler,
} from './triangular-test-machine.mjs';
import { createMeasuringLock } from './triangular-test-lock.mjs';
import { machineText, summarize } from './triangular-test-summary.mjs';

const run = (id, startedAt, fail = false) => ({
  schemaVersion: 1, runId: id, suite: { id: 'demo', version: 2 }, profile: 'visible-browser', startedAt, status: 'completed',
  automatedVerdict: fail ? 'fail' : 'pass', performanceVerdict: 'unassessed', visualReview: 'pending',
  cases: [{ scenario: { id: 's1', label: 'S1' }, repetition: 1, status: 'completed', checks: [{ name: 'bounded', passed: !fail, detail: 'x' }],
    metrics: [{ name: 'cpu', unit: 'ms', source: 't', samples: [1, 2, 3, 4, 10] }] }], errors: [],
});

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'tri-sink-'));
  const g = (...a) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
  g('init'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'n');
  mkdirSync(join(root, 'src')); writeFileSync(join(root, 'src/a.txt'), 'one');
  g('add', '.'); g('commit', '-m', 'init');
  writeFileSync(join(root, 'triangular-test.config.json'), JSON.stringify({ fingerprintPaths: ['src'] }));
  return root;
}

test('fingerprint changes with edits under configured paths only', () => {
  const root = repo();
  const a = computeFingerprint(root, ['src']).hash;
  writeFileSync(join(root, 'other.txt'), 'x');
  assert.equal(computeFingerprint(root, ['src']).hash, a);
  writeFileSync(join(root, 'src/a.txt'), 'two');
  assert.notEqual(computeFingerprint(root, ['src']).hash, a);
});

test('receiver stores runs, accumulates, and rejects junk; summary flags stale', async () => {
  const root = repo();
  const server = createReceiver(root, loadConfig(root));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}${SINK_PATH}`;
  const post = (body) => fetch(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  assert.equal((await post(run('r1', '2026-10-18T10:00:00Z'))).status, 200);
  assert.equal((await post(run('r2', '2026-10-18T11:00:00Z', true))).status, 200);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post({ schemaVersion: 2 })).status, 400);
  server.close();
  const rows = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(rows.length, 2);
  assert.match(rows[0].file, /^demo@v2\/.+_visible-browser_[0-9a-f]{8}-[0-9a-f]{8}_[0-9a-f]{12}\.json$/);
  const read = (f) => JSON.parse(readFileSync(join(root, 'artifacts/test-runs', f), 'utf8'));
  assert.equal(read(rows[0].file).fingerprint.hash, rows[0].fingerprint);
  const text = summarize(rows, read, rows[0].fingerprint);
  assert.match(text, /current/);
  assert.match(text, /med 3\.00 p95 10\.00 max 10\.00/);
  assert.match(text, /FAIL bounded — x/);
  assert.match(summarize(rows, read, 'different-hash'), /STALE/);
});

test('index lines carry case summaries, so the summary opens no result file', async () => {
  const root = repo();
  const server = createReceiver(root, loadConfig(root));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}${SINK_PATH}`;
  const body = run('r1', '2026-10-18T10:00:00Z', true);
  body.cases.push({ ...body.cases[0], repetition: 2, checks: [], metrics: [
    { name: 'cpu', unit: 'ms', source: 't', samples: [5.800000011920929] },
    { name: 'draws', unit: 'count', source: 't', samples: [2, 2, 2] },
  ] });
  body.cases[0].checks[0].detail = 'range [ 1, 2 ]';
  body.cases[0].validityIssues = ['GPU vendor amd differs from expected nvidia'];
  body.cases[1].validityIssues = ['GPU vendor amd differs from expected nvidia', 'Page lost focus'];
  assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify(body) })).status, 200);
  server.close();
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(row.cases.s1.metrics['cpu (ms)'], { n: 6, min: 1, med: 3, p95: 10, max: 10 });
  assert.deepEqual(row.cases.s1.failed, ['bounded — range [ 1, 2 ]']);
  const text = summarize([row], () => assert.fail('result file opened'), row.fingerprint);
  assert.match(text, /cpu \(ms\) med 3\.00 p95 10\.00 max 10\.00 \| draws \(count\) = 2\.00/);
  assert.match(text, /FAIL bounded — range \[ 1, 2 \]/);
  assert.deepEqual(row.cases.s1.invalid, ['GPU vendor amd differs from expected nvidia', 'Page lost focus']);
  assert.match(text, /INVALID GPU vendor amd differs from expected nvidia\n    INVALID Page lost focus/);
  assert.doesNotMatch(summarize([row], () => null, row.fingerprint, { metric: 'cpu' }), /draws/);
  const stored = readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8');
  assert.match(stored, /"samples": \[5\.8\]/);
  assert.match(stored, /"samples": \[1,2,3,4,10\]/);
  assert.match(stored, /"detail": "range \[ 1, 2 \]"/);
});

test('index lines carry the mode, each case window and the A/B outcomes, and summary prints them', async () => {
  const root = repo();
  const server = createReceiver(root, loadConfig(root));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}${SINK_PATH}`;
  const body = { ...run('r2', '2026-10-20T10:00:00Z'), mode: 'quick' };
  body.cases[0].window = { mode: 'quick', elapsedMs: 1432.7, stoppedBy: 'settled' };
  body.cases[0].retries = 1;
  const arm = (value) => ({ value, rounds: [value], spread: 0, halfRange: 0.001 });
  body.ablations = [
    { group: 'orbit', feature: 'shadows', metric: 'gpuPassTotal', invalidRounds: 0,
      result: { statistic: 'median', verdict: 'slower', a: arm(0.045), b: arm(0.081), difference: 0.036, relative: 0.8, noiseBand: 0.0014, reasons: [] } },
    { group: 'ground', feature: 'shadows', metric: 'gpuPassTotal', invalidRounds: 1,
      result: { statistic: 'median', verdict: 'rejected', a: arm(0.09), b: arm(0.2), difference: 0.11, relative: 1.2, noiseBand: 0.01, reasons: ['Arm A spread 20.0 % exceeds 15.0 %'] } },
  ];
  assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify(body) })).status, 200);
  server.close();
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(row.mode, 'quick');
  assert.match(row.file, /_visible-browser_quick_/);
  const text = summarize([row], () => assert.fail('result file opened'), row.fingerprint);
  assert.match(text, /visible-browser quick/);
  assert.match(text, /s1 \[settled 1\.433s, redone 1x\]:/);
  assert.match(text, /A\/B shadows @ orbit gpuPassTotal median: B 0\.081 vs A 0\.045 \(\+80\.0%\) slower, noise 0\.001/);
  assert.match(text, /A\/B shadows @ ground gpuPassTotal median: REJECTED Arm A spread 20\.0 % exceeds 15\.0 % \| 1 invalid rounds/);
});

test('summary falls back to the result file for index lines written before case summaries', () => {
  const old = { savedAt: 'x', startedAt: '2026-10-18T10:00:00Z', suite: 'demo', version: 2, profile: 'visible-browser',
    fingerprint: 'h', automatedVerdict: 'pass', performanceVerdict: 'unassessed', visualReview: 'pending', file: 'f.json' };
  assert.match(summarize([old], () => run('r1', old.startedAt), 'h'), /cpu \(ms\) med 3\.00 p95 10\.00/);
  assert.match(summarize([old], () => null, 'h'), /full result file missing/);
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fakeCapture = (util = 50, throttle = 0n) => ({
  ms: 1000, cpu: [10, 20, 30, 40, 50], ram: [8000, 7900], gpuReason: 'x',
  gpu: [{ util, vramUsedMiB: 250, vramTotalMiB: 16384, tempC: 46, powerW: 24.4, smClockMHz: 930, pstate: 3, throttle }],
});

test('nvidia-smi lines parse, unsupported columns become undefined, and blocks use nearest-rank statistics', () => {
  assert.deepEqual(parseGpuLine('27, 250, 16384, 46, 24.43, 930, P3, 0x0000000000000001'),
    { util: 27, vramUsedMiB: 250, vramTotalMiB: 16384, tempC: 46, powerW: 24.43, smClockMHz: 930, pstate: 3, throttle: 1n });
  const partial = parseGpuLine('[N/A], 250, 16384, 46, [N/A], 930, P0, [N/A]');
  assert.equal(partial.util, undefined);
  assert.equal(partial.throttle, undefined);
  assert.equal(parseGpuLine('not a gpu line'), null);
  assert.deepEqual(distribution([5, 1, 4, 2, 3, NaN]), { n: 5, min: 1, med: 3, p95: 5, max: 5 });
  assert.equal(distribution([]), undefined);
  const block = summarizeCapture({ ...fakeCapture(), gpu: [fakeCapture(10, 4n).gpu[0], fakeCapture(30, 0x20n).gpu[0]] });
  assert.equal(block.gpu.throttleReasons, '0x24');
  assert.deepEqual(block.gpu.util, { n: 2, min: 10, med: 10, p95: 30, max: 30 });
  assert.equal(block.cpuPct.med, 30);
  assert.deepEqual(summarizeCapture({ ...fakeCapture(), gpu: [] }), { ms: 1000, cpuPct: block.cpuPct, freeRamMiB: block.freeRamMiB, gpu: 'unavailable', gpuReason: 'x' });
});

test('system sampler reads CPU load, free RAM and a looping nvidia-smi, and tolerates its absence', async () => {
  let busy = 0;
  const cpus = () => { busy += 50; return [{ times: { user: busy, nice: 0, sys: 0, idle: 150 + busy, irq: 0 } }]; };
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), killed: false, kill() { this.killed = true; } });
  const sampler = systemSampler({ spawnImpl: () => child, cpus, freemem: () => 4 * 1024 * 1024 * 1024 });
  const handle = sampler.start(10);
  child.stdout.emit('data', '25, 250, 16384, 45, 23.6, 795, P3, 0x1\r\n29, 250, 16384, 4');
  child.stdout.emit('data', '5, 24.1, 915, P3, 0x1\r\n');
  await wait(60);
  const capture = await handle.stop();
  assert.equal(child.killed, true);
  assert.equal(capture.gpu.length, 2);
  assert.ok(capture.cpu.length >= 2 && capture.cpu.every((v) => v > 0 && v <= 100));
  assert.equal(capture.ram[0], 4096);

  const missing = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill() {} });
  const absent = systemSampler({ spawnImpl: () => missing, cpus, freemem: () => 1 }).start(10);
  missing.emit('error', Object.assign(new Error('spawn nvidia-smi ENOENT'), { code: 'ENOENT' }));
  const none = summarizeCapture(await absent.stop());
  assert.equal(none.gpu, 'unavailable');
  assert.match(none.gpuReason, /not found/);
  const throwing = systemSampler({ spawnImpl: () => { throw new Error('boom'); }, cpus, freemem: () => 1 }).start(10);
  assert.equal(summarizeCapture(await throwing.stop()).gpu, 'unavailable');
});

test('probe reports battery power, scheme and heaviest processes from the Windows script, and skips other systems', async () => {
  const exec = async (file) => {
    if (file === 'powershell.exe') return { stdout: JSON.stringify({ batteryStatus: 1, top: [{ pid: 7, name: 'some-app', cpuS: 0.8 }] }) };
    if (file === 'powercfg') return { stdout: 'Power Scheme GUID: abc  (Balanced)\r\n' };
    return { stdout: '9, C:\\Apps\\game.exe, 512\n8, x.exe, [N/A]\n' };
  };
  const win = await systemProbe({ platform: 'win32', exec });
  assert.deepEqual(win.power, { source: 'battery', battery: true, scheme: 'Balanced' });
  assert.deepEqual(win.processes, [{ pid: 7, name: 'some-app', cpuCoreShare: 0.8 }]);
  assert.equal(win.gpuApps[0].name, 'game.exe');
  const other = await systemProbe({ platform: 'linux', exec: async () => { throw new Error('no nvidia-smi'); } });
  assert.deepEqual(other, { platform: 'linux', power: { source: 'unchecked' }, processes: [], gpuApps: [] });
});

test('receiver samples between start and stop, stores the machine block and a tiny index summary, and summary prints it', async () => {
  const root = repo();
  const starts = [];
  const sampler = { start: (interval) => { starts.push(interval); return { stop: async () => fakeCapture(50, 4n) }; } };
  const probe = async () => ({ platform: 'win32', power: { source: 'battery', scheme: 'Balanced' }, processes: [{ pid: 1, name: 'private-process', cpuCoreShare: 0.9 }], gpuApps: [{ pid: 9, name: 'game.exe', memMiB: 900 }] });
  const monitor = createMachineMonitor({ sampler, probe, preflightMs: 0 });
  const server = createReceiver(root, loadConfig(root), { monitor });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const msg = { runId: 'r1', suiteId: 'demo', suiteVersion: 2, scenarioId: 's1', repetition: 1 };
  assert.equal((await post(`${MACHINE_PATH}/prepare`, { runId: 'r1' })).status, 200);
  await wait(20);
  assert.equal((await post(`${MACHINE_PATH}/start`, msg)).status, 200);
  assert.equal((await post(`${MACHINE_PATH}/stop`, msg)).status, 200);
  assert.equal((await post(`${MACHINE_PATH}/start`, { runId: 'r1' })).status, 400);
  assert.equal((await post(`${MACHINE_PATH}/start`, 'junk')).status, 400);
  assert.equal((await post(`${MACHINE_PATH}/other`, msg)).status, 404);
  assert.equal((await post(`${MACHINE_PATH}/stop`, { ...msg, scenarioId: 'never-started' })).status, 200);
  // A start whose stop message was lost is still finished when the result arrives.
  assert.equal((await post(`${MACHINE_PATH}/start`, { ...msg, repetition: 2 })).status, 200);

  const body = run('r1', '2026-10-18T10:00:00Z');
  body.suite.purpose = 'performance';
  body.environment = { 'gpu.vendor': 'nvidia', 'gpu.backend': 'webgpu' };
  body.cases.push({ ...body.cases[0], repetition: 2 });
  assert.equal((await post(SINK_PATH, body)).status, 200);
  const bare = run('r2', '2026-10-18T11:00:00Z');
  assert.equal((await post(SINK_PATH, bare)).status, 200);
  server.close();

  const dir = join(root, 'artifacts/test-runs');
  const [row, plain] = readFileSync(join(dir, 'index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(row.machine, { warnings: ['on-battery', 'gpu-busy-before-start', 'gpu-throttled'], cases: 2, cpuMedPct: 30, gpuUtilMedPct: 50, gpuTempMaxC: 46, gpuSampling: 'ok' });
  assert.equal(row.gpu, 'nvidia');
  assert.equal(row.gpuBackend, 'webgpu');
  assert.doesNotMatch(JSON.stringify(row), /private-process/);
  assert.equal(plain.machine, undefined);
  const stored = JSON.parse(readFileSync(join(dir, row.file), 'utf8'));
  assert.equal(stored.cases[0].machine.cpuPct.med, 30);
  assert.equal(stored.cases[0].machine.gpu.util.max, 50);
  assert.equal(stored.cases[1].machine.freeRamMiB.min, 7900);
  assert.equal(stored.machine.preflight.processes[0].name, 'private-process');
  assert.equal(stored.machine.preflight.idle.gpu.util.med, 50);
  assert.equal(stored.machine.preflight.overlapped, undefined);
  assert.equal(starts[0], 250);

  const text = summarize([row, plain], () => assert.fail('result file opened'), row.fingerprint);
  assert.match(text, /machine: gpu nvidia\/webgpu \| load med gpu 50% cpu 30% 46C \| WARN on-battery, gpu-busy-before-start, gpu-throttled/);
  assert.equal(text.match(/machine:/g).length, 1);
});

test('gpu-busy-before-start keys on a non-browser GPU process, not on the page\'s own load', () => {
  const idle = { gpu: { util: { med: 45 }, tempC: { max: 51 } } };
  const busy = (gpuApps) => machineWarnings({ gpuApps, idle }, {}).includes('gpu-busy-before-start');
  assert.equal(busy([{ pid: 1, name: 'chrome.exe' }, { pid: 2, name: 'chrome.exe' }]), false);
  assert.equal(busy([{ pid: 1, name: 'chrome.exe' }, { pid: 3, name: 'game.exe' }]), true);
  assert.equal(busy([{ pid: 3, name: 'game.exe' }].map((app) => ({ ...app, name: undefined }))), true);
  // The compositor is always listed, often unreadable: not other work.
  assert.equal(busy([{ pid: 1, name: 'chrome.exe' }, { pid: 4, name: '[Insufficient Permissions]' }, { pid: 5, name: 'dwm.exe' }]), false);
  // No process list: fall back to the idle load threshold, above the page's own load (45 % here).
  assert.equal(busy([]), false);
  assert.equal(busy([{ name: 'LeagueClientUxRender.exe' }]), false);
  assert.equal(busy([{ name: 'League of Legends.exe' }]), true);
  assert.equal(machineWarnings({ gpuApps: [], idle: { gpu: { util: { med: 90 } } } }, {}).includes('gpu-busy-before-start'), true);
  assert.equal(machineWarnings({ gpuApps: [], idle: { gpu: { util: { med: 75 } } } }, {}).includes('gpu-busy-before-start'), false);
  assert.equal(machineWarnings({ gpuApps: [], idle: { gpu: { util: { med: 5 } } } }, {}).includes('gpu-busy-before-start'), false);
});

test('machine warnings: unavailable GPU sampling and a missing adapter are marked, not failed', async () => {
  const root = repo();
  const sampler = { start: () => ({ stop: async () => ({ ...fakeCapture(), gpu: [], gpuReason: 'nvidia-smi not found' }) }) };
  const monitor = createMachineMonitor({ sampler, probe: async () => ({ platform: 'win32', power: { source: 'ac' }, processes: [], gpuApps: [] }), preflightMs: 0 });
  const server = createReceiver(root, loadConfig(root), { monitor });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const msg = { runId: 'r1', suiteId: 'demo', suiteVersion: 2, scenarioId: 's1', repetition: 1 };
  for (const action of ['start', 'stop']) await fetch(`${base}${MACHINE_PATH}/${action}`, { method: 'POST', body: JSON.stringify(msg) });
  const body = run('r1', '2026-10-18T10:00:00Z');
  body.suite.purpose = 'performance';
  assert.equal((await fetch(`${base}${SINK_PATH}`, { method: 'POST', body: JSON.stringify(body) })).status, 200);
  server.close();
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(row.machine.gpuSampling, 'unavailable');
  assert.ok(row.machine.warnings.includes('gpu-adapter-unrecorded'));
  assert.ok(!row.machine.warnings.includes('on-battery'));
  const stored = JSON.parse(readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8'));
  assert.equal(stored.cases[0].machine.gpu, 'unavailable');
  assert.equal(stored.cases[0].machine.gpuReason, 'nvidia-smi not found');
  assert.match(machineText({ ...row, machine: { ...row.machine, warnings: ['gpu-adapter-unrecorded'] } }), /gpu not recorded \| load med gpu n\/a cpu 30% \| WARN gpu-adapter-unrecorded/);
});

test('prepare answers after the preflight settles, so the first start is not overlapped', async () => {
  const root = repo();
  let probed = false;
  const sampler = { start: () => ({ stop: async () => fakeCapture() }) };
  const probe = async () => { await wait(150); probed = true; return { platform: 'win32', power: { source: 'ac' }, processes: [], gpuApps: [] }; };
  const monitor = createMachineMonitor({ sampler, probe, preflightMs: 0 });
  const server = createReceiver(root, loadConfig(root), { monitor });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const msg = { runId: 'r1', suiteId: 'demo', suiteVersion: 2, scenarioId: 's1', repetition: 1 };
  const prepared = await fetch(`${base}${MACHINE_PATH}/prepare`, { method: 'POST', body: JSON.stringify({ runId: 'r1' }) });
  assert.equal(probed, true);
  assert.deepEqual(await prepared.json(), { ok: true, sampling: true, preflight: 'done' });
  for (const action of ['start', 'stop']) await fetch(`${base}${MACHINE_PATH}/${action}`, { method: 'POST', body: JSON.stringify(msg) });
  const body = run('r1', '2026-10-18T10:00:00Z');
  body.suite.purpose = 'performance';
  assert.equal((await fetch(`${base}${SINK_PATH}`, { method: 'POST', body: JSON.stringify(body) })).status, 200);
  server.close();
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(!row.machine.warnings.includes('preflight-overlapped-measurement'));
});

test('a hung preflight probe does not hold prepare past its bound, and a late start still reports the overlap', async () => {
  const root = repo();
  const sampler = { start: () => ({ stop: async () => fakeCapture() }) };
  const monitor = createMachineMonitor({ sampler, probe: () => new Promise(() => {}), preflightMs: 0 });
  const server = createReceiver(root, loadConfig(root), { monitor, prepareWaitMs: 100 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const msg = { runId: 'r1', suiteId: 'demo', suiteVersion: 2, scenarioId: 's1', repetition: 1 };
  const began = Date.now();
  const prepared = await fetch(`${base}${MACHINE_PATH}/prepare`, { method: 'POST', body: JSON.stringify({ runId: 'r1' }) });
  assert.ok(Date.now() - began < 2000);
  assert.deepEqual(await prepared.json(), { ok: true, sampling: true, preflight: 'pending' });
  assert.deepEqual(await (await fetch(`${base}${MACHINE_PATH}/start`, { method: 'POST', body: JSON.stringify(msg) })).json(), { ok: true, sampling: true });
  server.close();
  assert.equal(machineWarnings({ overlapped: true }, {}).includes('preflight-overlapped-measurement'), true);
});

test('a receiver without machine sampling still answers the timing messages', async () => {
  const root = repo();
  const server = createReceiver(root, { ...loadConfig(root), machineSampling: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const response = await fetch(`http://127.0.0.1:${server.address().port}${MACHINE_PATH}/start`, { method: 'POST', body: JSON.stringify({ runId: 'r', scenarioId: 's', repetition: 1 }) });
  assert.deepEqual(await response.json(), { ok: true, sampling: false });
  server.close();
});

const webp = (size) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(Math.max(0, size - 12), 7)]);
const upload = (caseId, index, bytes, type = 'image/webp') => ({ case: caseId, repetition: 1, index, type, data: bytes.toString('base64') });
const webm = (size) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(Math.max(0, size - 4), 7)]);
const recordingUpload = (caseId, bytes, mimeType = 'video/webm;codecs=vp8,opus') => ({ case: caseId, repetition: 1, index: 0, mimeType,
  durationMs: 1200, width: 640, height: 360, audio: true, data: bytes.toString('base64') });

async function listening(root, config = loadConfig(root)) {
  const server = createReceiver(root, { ...config, machineSampling: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}${SINK_PATH}` };
}

test('thumbnails are stored beside the result, only names reach the JSON and index, and limits drop with a reason', async (t) => {
  const root = repo();
  const { server, base } = await listening(root, { ...loadConfig(root), maxImageBytes: 2000, maxRunImageBytes: 3000 });
  t.after(() => server.closeAllConnections() ?? server.close());
  const body = run('r1', '2026-10-18T10:00:00Z');
  body.cases.push({ ...body.cases[0], scenario: { id: 's2', label: 'S2' }, limitations: ['kept'] });
  body.cases.push({ ...body.cases[0], scenario: { id: 's3', label: 'S3' } });
  const good = webp(1200);
  body.thumbnailUploads = [
    upload('s1', 0, good), upload('s1', 1, webp(1500)),
    upload('s2', 0, webp(5000)), // over the per-image limit
    upload('s3', 0, webp(1900)), // the run budget (3000) is used up by now
    upload('s1', 2, Buffer.from('not an image at all, but long enough')),
    upload('ghost', 0, good), // no such case
  ];
  const response = await (await fetch(base, { method: 'POST', body: JSON.stringify(body) })).json();
  assert.equal(response.ok, true);
  assert.deepEqual(response.thumbnails.length, 2);
  assert.equal(response.dropped.length, 4);
  assert.match(response.dropped.join('\n'), /s2: thumbnail dropped, 5 KB is over 2 KB|s2: thumbnail dropped, over 2 KB/);
  assert.match(response.dropped.join('\n'), /s3: thumbnail dropped, the run's \d MB of thumbnails is used up/);
  assert.match(response.dropped.join('\n'), /s1: thumbnail dropped, not a valid image/);
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const stem = row.file.replace(/\.json$/, '').split('/')[1];
  assert.deepEqual(row.cases.s1.thumbnails, [`demo@v2/${stem}/s1-r1-0.webp`, `demo@v2/${stem}/s1-r1-1.webp`]);
  assert.equal(row.cases.s2.thumbnails, undefined);
  const stored = JSON.parse(readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8'));
  assert.equal(stored.thumbnailUploads, undefined);
  assert.deepEqual(stored.cases[0].thumbnails, row.cases.s1.thumbnails);
  assert.deepEqual(stored.cases[1].limitations, ['kept', 's2: thumbnail dropped, over 2 KB']);
  assert.ok(readFileSync(join(root, 'artifacts/test-runs', row.cases.s1.thumbnails[0])).equals(good));
  // A result without images is stored exactly as before.
  const plain = await (await fetch(base, { method: 'POST', body: JSON.stringify(run('r2', '2026-10-18T11:00:00Z')) })).json();
  assert.deepEqual(plain.thumbnails, []);
});

test('recordings are bounded sidecars with metadata-only results and a range-enabled video route', async (t) => {
  const root = repo();
  const { server, base } = await listening(root, { ...loadConfig(root), maxRecordingBytes: 1000, maxRunRecordingBytes: 4096 });
  t.after(() => server.closeAllConnections() ?? server.close());
  const bytes = webm(32);
  const body = run('video-run', '2026-10-18T10:00:00Z');
  body.recordingUploads = [
    recordingUpload('s1', bytes),
    recordingUpload('s1', webm(1600)),
    recordingUpload('s1', bytes, 'video/mp4'),
    recordingUpload('ghost', bytes),
  ];
  const saved = await (await fetch(base, { method: 'POST', body: JSON.stringify(body) })).json();
  assert.equal(saved.recordings.length, 1);
  assert.equal(saved.dropped.length, 3);
  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const stored = JSON.parse(readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8'));
  assert.equal(stored.recordingUploads, undefined);
  assert.equal(stored.cases[0].recordings[0].file, saved.recordings[0].file);
  assert.equal(stored.cases[0].recordings[0].bytes, bytes.length);
  assert.match(stored.cases[0].limitations.join('\n'), /recording dropped, over 1 KB/);

  const url = `${base}/video?file=${encodeURIComponent(saved.recordings[0].file)}`;
  const range = await fetch(url, { headers: { range: 'bytes=0-3' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-type'), 'video/webm');
  assert.equal(range.headers.get('content-range'), `bytes 0-3/${bytes.length}`);
  assert.ok(Buffer.from(await range.arrayBuffer()).equals(bytes.subarray(0, 4)));
  assert.equal((await fetch(url, { headers: { range: 'bytes=999-' } })).status, 416);
});

const frameSidecar = (overrides = {}) => ({ schemaVersion: 1, shot: 's1', fps: 24, truncated: false,
  frames: [{ frame: 0, clipTimeMs: 0, frameTimeMs: 1000, camera: { position: [1, 2, 3], target: [0, 0, 0] }, state: { quality: 'High' }, extra: 'dropped' },
    { frame: 1, clipTimeMs: 41.5 }], ...overrides });

test('validateFrameSidecar keeps only the contract fields and names the first broken rule', () => {
  const ok = validateFrameSidecar(frameSidecar());
  assert.equal(ok.reason, undefined);
  assert.deepEqual(ok.sidecar.frames[0], { frame: 0, clipTimeMs: 0, frameTimeMs: 1000, camera: { position: [1, 2, 3], target: [0, 0, 0] }, state: { quality: 'High' } });
  assert.match(validateFrameSidecar(frameSidecar({ schemaVersion: 2 })).reason, /unknown sidecar version/);
  assert.match(validateFrameSidecar(frameSidecar({ shot: '' })).reason, /shot name/);
  assert.match(validateFrameSidecar(frameSidecar({ fps: 0 })).reason, /fps/);
  assert.match(validateFrameSidecar(frameSidecar({ truncated: 'no' })).reason, /truncated/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [] })).reason, /rows are not 1 to 600/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: Array.from({ length: 601 }, (_, i) => ({ frame: i, clipTimeMs: i })) })).reason, /rows are not 1 to 600/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0 }, { frame: 2, clipTimeMs: 50 }] })).reason, /row 1 is not numbered 1 in order/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 50 }, { frame: 1, clipTimeMs: 40 }] })).reason, /goes back/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0, camera: { position: [1, 'x', 3], target: [0, 0, 0] } }] })).reason, /camera/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0, state: { 'bad name': 1 } }] })).reason, /invalid state name/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0, state: { flag: null } }] })).reason, /not a short string/);
  assert.match(validateFrameSidecar(frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0, state: { label: 'x'.repeat(65) } }] })).reason, /not a short string/);
  assert.match(validateFrameSidecar(frameSidecar(), { maxSidecarBytes: 40 }).reason, /is over 0 KB/);
});

test('frame sidecars are stored beside their clip and referenced by name; invalid ones are dropped with a reason and the clip is kept', async (t) => {
  const root = repo();
  const { server, base } = await listening(root, { ...loadConfig(root), maxRecordingBytes: 1000, maxSidecarBytes: 2000 });
  t.after(() => server.closeAllConnections() ?? server.close());
  const body = run('frames-run', '2026-10-18T10:00:00Z');
  const sibling = (id) => ({ ...body.cases[0], scenario: { id, label: id.toUpperCase() } });
  body.cases.push(sibling('s2'), sibling('s3'), sibling('s4'), sibling('s5'));
  const clip = (caseId, bytes = webm(64)) => recordingUpload(caseId, bytes);
  body.recordingUploads = [
    { ...clip('s1'), sidecar: frameSidecar() },
    { ...clip('s2'), sidecar: frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0 }, { frame: 2, clipTimeMs: 50 }] }) },
    { ...clip('s3'), sidecar: frameSidecar({ frames: [{ frame: 0, clipTimeMs: 0, camera: { position: [Number.NaN, 0, 0], target: [0, 0, 0] } }] }) },
    { ...clip('s4'), sidecar: frameSidecar({ frames: Array.from({ length: 100 }, (_, i) => ({ frame: i, clipTimeMs: i, state: { label: 'y'.repeat(40) } })) }) },
    { ...clip('s5', webm(1600)), sidecar: frameSidecar() },
  ];
  const saved = await (await fetch(base, { method: 'POST', body: JSON.stringify(body) })).json();
  assert.equal(saved.ok, true);
  // Four clips are kept (s1 with its sidecar, s2-s4 without); s5's clip is over the clip limit and is dropped.
  assert.deepEqual(saved.recordings.map((r) => r.case), ['s1', 's2', 's3', 's4']);
  const text = saved.dropped.join('\n');
  assert.match(text, /s2: frame sidecar dropped, row 1 is not numbered 1 in order/);
  assert.match(text, /s3: frame sidecar dropped, row 0 has a camera that is not two finite vectors/);
  assert.match(text, /s4: frame sidecar dropped, \d+ KB is over 2 KB/);
  assert.match(text, /s5: recording dropped, over 1 KB/);
  assert.doesNotMatch(text, /s5: frame sidecar/);

  const [row] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const stored = JSON.parse(readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8'));
  const kept = stored.cases.find((c) => c.scenario.id === 's1').recordings[0];
  assert.equal(kept.frames, 2);
  assert.match(kept.sidecar, /\/s1-r1-0\.frames\.json$/);
  const onDisk = JSON.parse(readFileSync(join(root, 'artifacts/test-runs', kept.sidecar), 'utf8'));
  assert.deepEqual(onDisk, { schemaVersion: 1, shot: 's1', fps: 24, truncated: false, frames: [
    { frame: 0, clipTimeMs: 0, frameTimeMs: 1000, camera: { position: [1, 2, 3], target: [0, 0, 0] }, state: { quality: 'High' } },
    { frame: 1, clipTimeMs: 41.5 }] });
  const s2 = stored.cases.find((c) => c.scenario.id === 's2');
  assert.equal(s2.recordings[0].frames, undefined);
  assert.equal(s2.recordings[0].sidecar, undefined);
  assert.match(s2.limitations.join('\n'), /frame sidecar dropped/);
  assert.equal(stored.cases.find((c) => c.scenario.id === 's5').recordings, undefined);
  // The result JSON keeps metadata only: no rows, no camera values.
  assert.doesNotMatch(readFileSync(join(root, 'artifacts/test-runs', row.file), 'utf8'), /"clipTimeMs"|"camera"/);
});

test('read routes serve the index, one result and one image, and refuse anything outside the output folder', async (t) => {
  const root = repo();
  const { server, base } = await listening(root);
  t.after(() => server.closeAllConnections() ?? server.close());
  const body = run('r1', '2026-10-18T10:00:00Z');
  body.thumbnailUploads = [upload('s1', 0, webp(300))];
  const saved = await (await fetch(base, { method: 'POST', body: JSON.stringify(body) })).json();
  await fetch(base, { method: 'POST', body: JSON.stringify(run('r2', '2026-10-18T11:00:00Z')) });
  writeFileSync(join(root, 'artifacts/secret.json'), '{"secret":true}');
  writeFileSync(join(root, 'artifacts/test-runs/demo@v2/notes.txt'), 'x');

  const runs = await (await fetch(`${base}/runs`)).json();
  assert.equal(runs.runs.length, 2);
  assert.equal(runs.total, 2);
  assert.equal((await (await fetch(`${base}/runs?limit=1`)).json()).runs[0].runId, 'r2');

  const stored = await fetch(`${base}/run?file=${encodeURIComponent(saved.file)}`);
  assert.equal(stored.status, 200);
  assert.match(stored.headers.get('content-type'), /application\/json/);
  assert.equal((await stored.json()).runId, 'r1');

  const image = await fetch(`${base}/image?file=${encodeURIComponent(saved.thumbnails[0])}`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  assert.ok(Buffer.from(await image.arrayBuffer()).equals(webp(300)));

  for (const file of [
    '../secret.json', 'demo@v2/../../secret.json', '..%2Fsecret.json', '/etc/passwd', 'C:/Windows/win.ini', 'C:\\x.json', 'demo@v2\\x.json',
    'demo@v2/.hidden.json', 'demo@v2/notes.txt', 'demo@v2/%00.json', 'index.jsonl', 'demo@v2', '', 'demo@v2/a/b/c.json',
  ]) {
    const response = await fetch(`${base}/run?file=${encodeURIComponent(file)}`);
    assert.equal(response.status, 400, `run ${file}`);
    assert.equal((await fetch(`${base}/image?file=${encodeURIComponent(file)}`)).status, 400, `image ${file}`);
  }
  assert.equal((await fetch(`${base}/run?file=demo@v2/missing.json`)).status, 400);
  // A result is not an image and an image is not a result.
  assert.equal((await fetch(`${base}/image?file=${encodeURIComponent(saved.file)}`)).status, 400);
  assert.equal((await fetch(`${base}/run?file=${encodeURIComponent(saved.thumbnails[0])}`)).status, 400);
  assert.equal((await fetch(`${base}/runs`, { method: 'POST', body: '{}' })).status, 405);

  const local = await fetch(`${base}/runs`, { headers: { origin: 'http://triangular-demo.localhost:4200' } });
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://triangular-demo.localhost:4200');
  const foreign = await fetch(`${base}/runs`, { headers: { origin: 'https://example.com' } });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
});

// --- Several apps at once: identity, port ownership, the proxy under a router, and the cross-app timing lock ---

const RECEIVER = fileURLToPath(new URL('./triangular-test-receiver.mjs', import.meta.url));
const PROXY = fileURLToPath(new URL('./triangular-test-proxy.cjs', import.meta.url));

const freePort = () => new Promise((resolvePort, reject) => {
  const probe = createServer();
  probe.on('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolvePort(port)); });
});

/** A plain server standing in for another app's dev server (or anything else holding the port). */
async function foreignServer(port, respond) {
  const server = createServer((req, res) => respond(res));
  await new Promise((resolveListen) => server.listen(port, '127.0.0.1', resolveListen));
  return { close: () => { server.closeAllConnections(); server.close(); } };
}

/** Spawns the receiver for `cwd` on `port` and resolves with its exit code and output. */
function runReceiver(cwd, port) {
  return new Promise((resolveExit) => {
    const child = spawn(process.execPath, [RECEIVER], { cwd, env: { ...process.env, TRIANGULAR_TEST_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('exit', (code) => resolveExit({ code, out, err }));
  });
}

/** Spawns a receiver that stays up; resolves once it reports listening. The caller kills it. */
function startReceiver(cwd, port) {
  return new Promise((resolveUp, reject) => {
    const child = spawn(process.execPath, [RECEIVER], { cwd, env: { ...process.env, TRIANGULAR_TEST_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; if (out.includes('receiver on')) resolveUp(child); });
    child.on('exit', (code) => reject(new Error(`receiver exited ${code}: ${out}`)));
  });
}

test('GET identifies the receiver and its output folder, and keeps ok: true', async (t) => {
  const root = repo();
  const { server, base } = await listening(root);
  t.after(() => server.closeAllConnections() ?? server.close());
  const body = await (await fetch(base)).json();
  const expected = createHash('sha256').update(resolve(root, 'artifacts/test-runs')).digest('hex').slice(0, 12);
  assert.deepEqual(body, { ok: true, receiver: 'triangular-test', root: expected });
  assert.equal(receiverRoot(root, loadConfig(root)), expected);
});

test('EADDRINUSE against a foreign server exits 1 and names the port and what answered', async () => {
  const root = repo();
  const port = await freePort();
  const json = await foreignServer(port, (res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ app: 'other', ok: true })); });
  try {
    const exit = await runReceiver(root, port);
    assert.equal(exit.code, 1);
    assert.match(exit.err, new RegExp(`port ${port} is already in use`));
    assert.match(exit.err, /a JSON answer that is not a triangular-test receiver/);
    assert.equal(exit.out, '');
  } finally { json.close(); }
  const html = await foreignServer(port, (res) => { res.setHeader('content-type', 'text/html'); res.end('<html>dev server</html>'); });
  try {
    const exit = await runReceiver(root, port);
    assert.equal(exit.code, 1);
    assert.match(exit.err, /a non-JSON answer \(HTTP 200\)/);
  } finally { html.close(); }
});

test('EADDRINUSE against a receiver for another output folder exits 1', async () => {
  const mine = repo();
  const theirs = repo();
  writeFileSync(join(theirs, 'triangular-test.config.json'), JSON.stringify({ fingerprintPaths: ['src'], outputDir: 'their-results' }));
  const port = await freePort();
  const child = await startReceiver(theirs, port);
  try {
    const exit = await runReceiver(mine, port);
    assert.equal(exit.code, 1);
    assert.match(exit.err, new RegExp(`port ${port} is already in use`));
    assert.match(exit.err, new RegExp(`another output folder \\(root ${receiverRoot(theirs, loadConfig(theirs))}\\)`));
  } finally { child.kill(); }
});

test('EADDRINUSE against a receiver for the same output folder exits 0 and reuses it', async () => {
  const root = repo();
  const port = await freePort();
  const child = await startReceiver(root, port);
  try {
    const exit = await runReceiver(root, port);
    assert.equal(exit.code, 0);
    assert.match(exit.out, /reusing it/);
    assert.equal(exit.err, '');
  } finally { child.kill(); }
});

test('proxy.cjs under DAXUR_TEST_SINK spawns no receiver and still returns the forwarding mapping', () => {
  const root = repo();
  const env = { ...process.env, DAXUR_TEST_SINK: '1' };
  const script = `const m = require(${JSON.stringify(PROXY)})({ root: ${JSON.stringify(root)}, port: 4799 });`
    + ' console.log(JSON.stringify({ mapping: m, spawned: Boolean(globalThis.__triangularTestReceiver) }));';
  const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8' }).trim());
  assert.deepEqual(out.mapping, { '/__triangular-test-sink': { target: 'http://127.0.0.1:4799', secure: false, logLevel: 'warn' } });
  assert.equal(out.spawned, false);
});

test('proxy.cjs without DAXUR_TEST_SINK surfaces a receiver that refused its port', async () => {
  const root = repo();
  const port = await freePort();
  const foreign = await foreignServer(port, (res) => { res.setHeader('content-type', 'application/json'); res.end('{"app":"other"}'); });
  const env = { ...process.env };
  delete env.DAXUR_TEST_SINK;
  // The child exits on its own with 1 within this wait; the proxy prints its banner before the script ends.
  const script = `require(${JSON.stringify(PROXY)})({ root: ${JSON.stringify(root)}, port: ${port} });`
    + ' setTimeout(() => console.log(JSON.stringify(Boolean(globalThis.__triangularTestReceiver))), 1500);';
  try {
    const { stdout, stderr } = await new Promise((resolveRun) => execFile(process.execPath, ['-e', script], { env, encoding: 'utf8' },
      (error, out, err) => resolveRun({ stdout: out, stderr: err })));
    assert.equal(stdout.trim().split('\n').at(-1), 'true');
    assert.match(stderr, /port \d+ is already in use/);
    assert.match(stderr, new RegExp(`the receiver for this app did not start on port ${port} \\(exit 1`));
    assert.match(stderr, /NOT saved to this app's folder/);
  } finally { foreign.close(); }
});

function lockClock(start = 1_000_000) {
  let at = start;
  return { now: () => at, advance: (ms) => { at += ms; } };
}

test('the cross-app lock takes, releases, refuses a live holder and takes over a stale one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tri-lock-'));
  const clock = lockClock();
  const alive = (pid) => pid !== 999;
  const a = createMeasuringLock({ owner: 'aaaaaaaaaaaa', dir, now: clock.now, alive, pid: 100, ttlMs: 10_000, heartbeatMs: 0 });
  const b = createMeasuringLock({ owner: 'bbbbbbbbbbbb', dir, now: clock.now, alive, pid: 200, ttlMs: 10_000, heartbeatMs: 0 });
  const who = { runId: 'r1', scenarioId: 's1', repetition: 1 };
  const other = { runId: 'r2', scenarioId: 's9', repetition: 1 };
  assert.equal(a.file, join(dir, 'triangular-test-measuring.json'));

  assert.equal(a.take(who), true);
  assert.deepEqual(JSON.parse(readFileSync(a.file, 'utf8')), { root: 'aaaaaaaaaaaa', runId: 'r1', scenarioId: 's1', repetition: 1, pid: 100, expiresAt: 1_010_000 });
  assert.equal(b.take(other), false, 'a live lock from another root is not taken');
  assert.equal(b.release(who), false, 'a receiver releases only its own lock');
  assert.equal(a.take({ runId: 'r3', scenarioId: 's1', repetition: 1 }), false, 'one held lock per receiver');

  // The heartbeat extends the expiry, so a long case keeps the lock.
  clock.advance(8_000);
  a.heartbeat();
  clock.advance(5_000);
  assert.equal(b.take(other), false);
  assert.equal(a.release(who), true);
  assert.equal(existsSync(a.file), false);

  assert.equal(b.take(other), true);
  b.release(other);

  // Stale by expiry: a holder that stopped heartbeating.
  assert.equal(a.take(who), true);
  clock.advance(10_001);
  assert.equal(b.take(other), true, 'an expired lock is taken over');
  b.release(other);

  // Stale by a dead pid, with the expiry still in the future.
  writeFileSync(a.file, JSON.stringify({ root: 'dddddddddddd', runId: 'x', scenarioId: 'y', repetition: 1, pid: 999, expiresAt: clock.now() + 10_000 }));
  assert.equal(a.take(who), true, 'a lock whose pid is dead is taken over');
  assert.equal(JSON.parse(readFileSync(a.file, 'utf8')).root, 'aaaaaaaaaaaa');
  a.release(who);
});

test('waitFree waits out another root\'s live lock, ignores its own root, and reports its time limit', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tri-lock-'));
  const clock = lockClock();
  const alive = () => true;
  const holder = createMeasuringLock({ owner: 'aaaaaaaaaaaa', dir, now: clock.now, alive, pid: 100, ttlMs: 10_000, heartbeatMs: 0 });
  const waiter = createMeasuringLock({ owner: 'bbbbbbbbbbbb', dir, now: clock.now, alive, pid: 200, ttlMs: 10_000, heartbeatMs: 0 });
  const sameRoot = createMeasuringLock({ owner: 'aaaaaaaaaaaa', dir, now: clock.now, alive, pid: 300, heartbeatMs: 0 });
  const who = { runId: 'r1', scenarioId: 's1', repetition: 1 };
  const sleep = async (ms) => clock.advance(ms);
  holder.take(who);
  assert.equal(await waiter.waitFree({ timeoutMs: 1000, pollMs: 200, sleep }), false);
  assert.equal(await sameRoot.waitFree({ sleep }), true, 'its own root does not block');
  holder.release(who);
  assert.equal(await waiter.waitFree({ timeoutMs: 1000, pollMs: 200, sleep }), true);
});

test('a case that starts while another root holds the lock is marked other-app-measuring, and the run says so', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tri-lock-'));
  const sampler = { start: () => ({ stop: async () => fakeCapture() }) };
  const probe = async () => ({ platform: 'win32', power: { source: 'ac' }, processes: [], gpuApps: [] });
  const monA = createMachineMonitor({ sampler, probe, preflightMs: 0, lock: createMeasuringLock({ owner: 'aaaaaaaaaaaa', dir, heartbeatMs: 0 }) });
  const monB = createMachineMonitor({ sampler, probe, preflightMs: 0, lock: createMeasuringLock({ owner: 'bbbbbbbbbbbb', dir, heartbeatMs: 0 }) });
  const s1 = { runId: 'rA', scenarioId: 's1', repetition: 1 };
  const s2 = { runId: 'rB', scenarioId: 's1', repetition: 1 };
  monA.start(s1);
  monB.start(s2);
  await monA.stop(s1);
  await monB.stop(s2);
  const a = await monA.finish('rA');
  const b = await monB.finish('rB');
  assert.equal(a.cases['s1#1'].warnings, undefined);
  assert.deepEqual(b.cases['s1#1'].warnings, [OTHER_APP_MEASURING]);
  // The fake GPU load and B's preflight (still waiting on A's lock when B's case began) add their own warnings.
  assert.ok(b.warnings.includes(OTHER_APP_MEASURING));
  assert.ok(b.warnings.includes('preflight-overlapped-measurement'));
  assert.equal(a.warnings.includes(OTHER_APP_MEASURING), false);
  assert.equal(existsSync(join(dir, 'triangular-test-measuring.json')), false, 'the stop releases the lock');

  const row = attachMachine(run('rB', '2026-10-20T10:00:00Z'), b).index;
  assert.match(machineText({ machine: row }), /WARN .*other-app-measuring/);
});

test('prepare waits while another root holds the lock, answers pending at its bound, and then answers done', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tri-lock-'));
  const rootB = repo();
  const sampler = { start: () => ({ stop: async () => fakeCapture() }) };
  const probe = async () => ({ platform: 'win32', power: { source: 'ac' }, processes: [], gpuApps: [] });
  const monA = createMachineMonitor({ sampler, probe, preflightMs: 0, lock: createMeasuringLock({ owner: 'aaaaaaaaaaaa', dir, heartbeatMs: 0 }) });
  const monB = createMachineMonitor({ sampler, probe, preflightMs: 0, lock: createMeasuringLock({ owner: receiverRoot(rootB, loadConfig(rootB)), dir, heartbeatMs: 0 }) });
  const s1 = { runId: 'rA', scenarioId: 's1', repetition: 1 };
  monA.start(s1);
  const server = createReceiver(rootB, loadConfig(rootB), { monitor: monB, prepareWaitMs: 100 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}${MACHINE_PATH}`;
  const prepare = async () => (await fetch(`${base}/prepare`, { method: 'POST', body: JSON.stringify({ runId: 'rB' }) })).json();
  try {
    const began = Date.now();
    assert.deepEqual(await prepare(), { ok: true, sampling: true, preflight: 'pending' });
    assert.ok(Date.now() - began < 2000);
    await monA.stop(s1);
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    assert.deepEqual(await prepare(), { ok: true, sampling: true, preflight: 'done' });
  } finally { server.close(); }
});

test('a failed performance check reaches the case summary and the summary text', () => {
  const r = run('p1', '2026-01-01T00:00:00Z');
  r.cases[0].performanceChecks = [
    { metric: 'gpu', statistic: 'p95', kind: 'budget', limit: 1, actual: 1.5, passed: false },
    { metric: 'gpu', statistic: 'median', kind: 'baseline', limit: 1.1, actual: 1.5, base: 1, passed: false },
    { metric: 'cpu', statistic: 'p95', kind: 'budget', limit: 9, actual: 1, passed: true },
  ];
  const cases = caseSummaries(r);
  assert.deepEqual(cases.s1.failed, ['PERF gpu p95 1.5 > 1 (budget)', 'PERF gpu median 1.5 > 1.1 (baseline, base 1)']);
  const text = summarize([{ ...r, suite: 'demo', version: 2, profile: 'visible-browser', savedAt: '2026-01-01T00:00:00Z', fingerprint: 'h',
    performanceVerdict: 'fail', performanceNotes: ['Baseline b was recorded in quick mode'], cases, file: 'f.json' }], () => null, 'h');
  assert.match(text, /perf=fail/);
  assert.ok(text.includes("FAIL PERF gpu p95 1.5 > 1 (budget)"));
  assert.match(text, /PERF NOTE Baseline b/);
});

test('baselineFromRun keeps valid completed cases, combines repetitions and filters metrics', () => {
  const summary = (median, p95) => ({ count: 5, min: 0, median, p95, max: p95 });
  const c = (id, status, issues, med, extra = []) => ({ scenario: { id }, status, validityIssues: issues,
    metrics: [{ name: 'gpu', unit: 'ms', summary: summary(med, med + 1) }, { name: 'cpu', unit: 'ms', summary: summary(9, 9) }, ...extra] });
  const result = baselineFromRun({
    runId: 'r', startedAt: '2026-03-03T00:00:00Z', environment: { 'gpu.description': 'RTX' },
    cases: [c('a', 'completed', [], 1), c('a', 'completed', [], 2), c('a', 'completed', [], 3), c('a', 'completed', ['bad'], 50), c('b', 'failed', [], 1)],
  }, { metrics: ['gpu'] });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { runId: 'r', recordedAt: '2026-03-03T00:00:00Z', mode: 'standard', gpu: 'RTX', cases: { a: { gpu: { median: 2, p95: 3, unit: 'ms' } } } });
});

test('summary prints a grouped breakdown sorted by share, and keeps group and share in the index', () => {
  const run = { cases: [
    { scenario: { id: 'n-10' }, status: 'completed', metrics: [
      { name: 'solve', unit: 'µs', samples: [8, 8], group: 'spans', share: 0.8 },
      { name: 'setup', unit: 'µs', samples: [1, 1], group: 'spans', share: 0.1 },
      { name: 'unattributed', unit: 'µs', samples: [1, 1], group: 'spans', share: 0.1 },
      { name: 'total', unit: 'µs', samples: [10, 10], group: 'spans', share: 1 },
      { name: 'timeUs', unit: 'µs', samples: [10, 10] },
    ] },
  ] };
  const cases = caseSummaries(run);
  assert.equal(cases['n-10'].metrics['solve (µs)'].share, 0.8);
  assert.equal(cases['n-10'].metrics['timeUs (µs)'].share, undefined);
  const text = summarize([{ suite: 's', version: 1, savedAt: '2026-01-01T00:00:00Z', profile: 'p', fingerprint: 'f', automatedVerdict: 'pass', performanceVerdict: 'unassessed', visualReview: 'not-required', file: 'x.json', cases }], () => null, 'f');
  assert.match(text, /n-10: timeUs \(µs\) = 10\.00\n/);
  const rows = text.split('\n').filter((l) => /^ {6}\S/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
  assert.deepEqual(rows, ['total', 'solve', 'setup', 'unattributed']);
  assert.match(text, /breakdown spans:/);
});

test('baseline tool records the engine and tolerances', () => {
  const run = { runId: 'r', startedAt: 'x', environment: { jsEngine: 'chrome 130.0' }, cases: [{ scenario: { id: 'a' }, status: 'completed', metrics: [{ name: 't', summary: { median: 1, p95: 2 } }] }] };
  const made = baselineFromRun(run, { tolerances: { t: { rel: 0.2, abs: 2 } } });
  assert.equal(made.jsEngine, 'chrome 130.0');
  assert.deepEqual(made.tolerances, { t: { rel: 0.2, abs: 2 } });
});

test('the result\'s load tag reaches the index line; the summary shows it with the launcher\'s load record', async () => {
  const root = repo();
  const server = createReceiver(root, loadConfig(root));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}${SINK_PATH}`;
  assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify({ ...run('n1', '2026-10-18T10:00:00Z'), load: 'noisy' }) })).status, 200);
  assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify(run('c1', '2026-10-18T11:00:00Z')) })).status, 200);
  server.close();
  const [noisy, clean] = readFileSync(join(root, 'artifacts/test-runs/index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(noisy.load, 'noisy');
  assert.equal('load' in clean, false, 'untagged runs stay untagged (read as clean)');
  const load = { condition: 'noisy', gpuMedPct: 45, gpuP95Pct: 80, cpuMedPct: 30, cpuP95Pct: 60, categories: ['game-client', 'ide'] };
  const text = summarize([noisy, clean], () => null, 'h', { readLoad: (file) => (file === noisy.file ? load : null) });
  assert.match(text, /load: noisy gpu 45\/80% cpu 30\/60% \[game-client, ide\]/);
});
