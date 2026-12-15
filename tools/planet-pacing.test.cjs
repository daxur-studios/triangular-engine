const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { trace } = require('./planet-flight-trace.cjs');
const { summarize, stalls } = require('./planet-pacing-summary.cjs');

function windowData() {
  return {
    round: 1,
    anchor: 5,
    frames: [
      { last: 5, tick: 9, end: 11, cpu: 2, wall: 6, done: 35 },
      { last: 11, tick: 37, end: 40, cpu: 3, wall: 29, done: 42 },
      { last: 40, tick: 42, end: 60, cpu: 18, wall: 20 },
    ],
    callbacks: [6, 12, 38, 44, 50, 56],
    stamps: [5, 11, 37, 43, 49, 55],
    changes: [39],
    gpuCheck: { passed: false },
    gpuTotal: { samples: [100] },
  };
}
test('separates late callbacks, late queue delivery and expensive rendering', () => {
  const row = windowData();
  const s = summarize([row]);
  assert.equal(s.over, 2);
  assert.equal(s.cpuOver, 1);
  assert.equal(s.waitOver, 1);
  assert.equal(s.rafOver, 1);
  assert.equal(s.doneOver, 1);
  assert.equal(s.gpuMax, undefined);
  assert.deepEqual(
    stalls(row).map((f) => [f.frame, f.hud, f.done]),
    [
      [2, true, 24],
      [3, false, 2],
    ],
  );
});
test('does not charge one delayed callback to both adjacent intervals', () => {
  const row = { ...windowData(), callbacks: [12, 45], stamps: [10, 43] };
  assert.deepEqual(
    stalls(row).map((f) => f.raf),
    [33, 0],
  );
});
function session(dataLossOccurred = false) {
  const cdp = new EventEmitter();
  cdp.send = async (name) => {
    if (name !== 'Tracing.end') return;
    cdp.emit('Tracing.dataCollected', {
      value: [
        { name: 'thread_name', pid: 2, tid: 7, args: { name: 'CrGpuMain' } },
        { name: 'flight-anchor', pid: 1, tid: 2, ts: 50000 },
        { name: 'Paint', pid: 1, tid: 2, ts: 56000, dur: 1500 },
        { name: 'Layout', pid: 1, tid: 2, ts: 49000, dur: 200 },
        { name: 'Work', pid: 2, tid: 7, ts: 56000, dur: 1000 },
        { name: 'Work', pid: 2, tid: 7, ts: 82000, dur: 3000 },
      ],
    });
    cdp.emit('Tracing.tracingComplete', { dataLossOccurred });
  };
  return cdp;
}
test('maps browser work to the measurement clock and ignores warmup paint', async () => {
  const cdp = session();
  const row = await trace(cdp, async () => windowData(), true);
  assert.deepEqual(row.timeline, { Paint: { count: 1, total: 1.5, max: 1.5 } });
  assert.equal(row.frames[1].lanes[0].maxGap, 25);
  assert.equal(row.frames[1].events[0][0], 'Paint');
  assert.equal(cdp.listenerCount('Tracing.dataCollected'), 0);
});
test('rejects missing trace data and releases listeners after a failed flight', async () => {
  await assert.rejects(
    trace(session(true), async () => windowData(), true),
    /Incomplete/,
  );
  const cdp = session();
  await assert.rejects(
    trace(
      cdp,
      async () => {
        throw Error('flight failed');
      },
      true,
    ),
    /flight failed/,
  );
  assert.equal(cdp.listenerCount('Tracing.dataCollected'), 0);
});
