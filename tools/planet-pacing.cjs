// Development-page diagnostic. Keep the game and its v1 testing suite unchanged.
// node tools/planet-pacing.cjs <fresh-folder-name> [--trace]
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { trace } = require('./planet-flight-trace.cjs');
const traced = process.argv.includes('--trace');
const root = 'artifacts/094/pacing/';
const dir = root + process.argv[2];
const count = 1080;
const rounds = traced ? 2 : 4;
const url = 'http://triangular-demo.localhost:4200/planet-showcase?detail=world&seed=17';
const cpu = () =>
  os
    .cpus()
    .reduce(
      ([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((x, y) => x + y)],
      [0, 0],
    );
function gpu() {
  try {
    return execFileSync(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,clocks.gr,temperature.gpu,pstate', '--format=csv,noheader'],
      { windowsHide: true, encoding: 'utf8' },
    ).trim();
  } catch {
    return 'unavailable';
  }
}

async function measure({ motion, hud, count }) {
  const c = ng.getComponent(document.querySelector('app-planet-showcase'));
  const { engine } = c,
    camera = engine.camera;
  const statsEl = document.querySelector('engine-stats');
  const stats = ng.getComponent(statsEl);
  const range = document.querySelector('input[aria-label="Distance"]');
  const section = range.closest('section');
  const display = stats.engineService,
    setter = c.zoom.set;
  const sampler = engine.fpsController.frameSampler;
  const queue = engine.renderer.backend.device.queue;
  const style = document.createElement('style');
  if (sampler.isActive || stats.expanded() || c.focus() || c.clouds() || c.mode() !== 'Fresh')
    throw Error('Unexpected initial conditions');
  const frames = [],
    callbacks = [],
    stamps = [],
    changes = [];
  const observer = new MutationObserver(() => changes.push(performance.now()));
  const next = () =>
    new Promise((resolve) => {
      const sub = engine.renderComplete$.subscribe(() => {
        sub.unsubscribe();
        resolve(performance.now());
      });
    });
  let tick, raf;
  const loop = (stamp) => {
    stamps.push(stamp);
    callbacks.push(performance.now());
    raf = requestAnimationFrame(loop);
  };
  const ticks = engine.tick$.subscribe(() => (tick = performance.now()));
  const pose = (i) => (motion === 'still' ? 0.32 : 0.5 + 0.5 * Math.cos((2 * Math.PI * i) / 360));
  let summary,
    anchor,
    sliderChanges = 0,
    lastValue,
    firstPosition;
  try {
    c.seek(pose(0));
    await next();
    if (hud === 'limited') {
      // Test only the display cadence. Never skip camera poses or delay the endpoints.
      let previous = -Infinity;
      c.zoom.set = (t) => {
        const now = performance.now();
        if (now - previous >= 100 || t === 0 || t === 1) {
          setter(t);
          previous = now;
        }
      };
    } else if (hud !== 'live') {
      // The world's camera uses the argument to seek. Only the slider reads zoom().
      c.zoom.set = () => {};
      // Freeze the compact view only. Engine telemetry and GPU timing keep running.
      const fpsController = {};
      for (const key of ['status', 'displayCount', 'gpuFrameTime', 'uncappedFps', 'frameTime']) {
        const value = engine.fpsController[key]();
        fpsController[key] = () => value;
      }
      stats.engineService = { fpsController };
      style.textContent = 'engine-stats * {animation:none!important; transition:none!important}';
      if (hud === 'hidden') style.textContent += 'engine-stats, section {visibility:hidden!important}';
      document.head.append(style);
      ng.applyChanges(stats);
    }
    for (let i = 1; i <= 180; i++) {
      if (motion === 'zoom') c.seek(pose(i * 2));
      await next();
    }
    for (const el of [statsEl.querySelector('.perf-header'), section]) {
      if (
        !el?.getBoundingClientRect().width ||
        (getComputedStyle(el).visibility === 'hidden') !== (hud === 'hidden')
      )
        throw Error('Unexpected HUD visibility');
      observer.observe(el, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    }
    lastValue = range.value;
    firstPosition = camera.position.clone();
    raf = requestAnimationFrame(loop);
    performance.clearMarks('flight-anchor');
    anchor = performance.mark('flight-anchor').startTime;
    sampler.start();
    let last = await next();
    for (let i = 1; i <= count; i++) {
      if (motion === 'zoom') c.seek(pose(i));
      const end = await next(),
        land = c.land().terrain();
      if (
        !c.population().visible ||
        !land.object.visible ||
        !land.stats.drawn ||
        !c.sea().terrain().object.visible ||
        c.activeRings() ||
        tick < last ||
        document.hidden
      )
        throw Error('Lost scene or engine tick');
      if (range.value !== lastValue) sliderChanges++;
      lastValue = range.value;
      const frame = {
        last,
        tick,
        end,
        wall: end - last,
        cpu: end - tick,
        land: land.selectionMs,
        leaves: land.stats.drawn,
        displacement: camera.position.distanceTo(firstPosition),
      };
      frames.push(frame);
      queue.onSubmittedWorkDone().then(() => (frame.done = performance.now()));
      last = end;
    }
  } finally {
    observer.disconnect();
    ticks.unsubscribe();
    cancelAnimationFrame(raf);
    if (sampler.isActive) summary = sampler.stop();
    stats.engineService = display;
    c.zoom.set = setter;
    style.remove();
    ng.applyChanges(stats);
  }
  await queue.onSubmittedWorkDone();
  const { gpuPasses, ...statsSummary } = summary;
  return {
    motion,
    hud,
    frames,
    callbacks,
    stamps,
    changes,
    sliderChanges,
    anchor,
    summary: statsSummary,
    gpuCheck: gpuPasses?.selfTest,
    gpuTotal: gpuPasses?.total,
  };
}

// The same tab without Angular or the engine. A blank page tests rAF delivery,
// a changing solid colour adds a minimal WebGPU submission and canvas compositing.
async function control({ motion, count }) {
  let device, context, adapterInfo;
  if (motion === 'clear') {
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    });
    adapterInfo = [adapter.info.vendor, adapter.info.device, adapter.info.description];
    device = await adapter.requestDevice();
    const canvas = document.createElement('canvas');
    document.body.style.margin = '0';
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    document.body.append(canvas);
    context = canvas.getContext('webgpu');
    context.configure({
      device,
      format: navigator.gpu.getPreferredCanvasFormat(),
    });
  }
  const frames = [],
    callbacks = [],
    stamps = [];
  let last, anchor;
  for (let i = -179; i <= count; i++) {
    stamps.push(await new Promise(requestAnimationFrame));
    if (document.hidden) throw Error('Hidden control');
    if (i === 0) {
      performance.clearMarks('flight-anchor');
      anchor = performance.mark('flight-anchor').startTime;
    }
    const tick = performance.now();
    callbacks.push(tick);
    if (device) {
      const encoder = device.createCommandEncoder();
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: context.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [(i & 255) / 255, 0.3, 0.5, 1],
            },
          ],
        })
        .end();
      device.queue.submit([encoder.finish()]);
    }
    const end = performance.now();
    if (i > 0) {
      const frame = { last, tick, end, wall: end - last, cpu: end - tick };
      frames.push(frame);
      device?.queue.onSubmittedWorkDone().then(() => (frame.done = performance.now()));
    }
    last = end;
  }
  await device?.queue.onSubmittedWorkDone();
  device?.destroy();
  return { motion, hud: 'none', adapterInfo, frames, callbacks, stamps, anchor };
}

async function run() {
  if (!/^[a-z0-9-]+$/i.test(process.argv[2] || '')) throw Error('Supply a fresh folder name');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(dir);
  const meta = {
    url,
    count,
    rounds,
    traced,
    start: new Date(),
    gpuBefore: gpu(),
  };
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--enable-webgpu-developer-features',
      '--enable-unsafe-webgpu',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
    ],
  });
  try {
    meta.chrome = browser.version();
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
    });
    page.setDefaultTimeout(90000);
    await page.routeWebSocket(/.*/, () => {});
    const errors = [];
    page.on('crash', () => errors.push('Page crashed'));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (/invalid shader|uncaptured/i.test(m.text())) errors.push(m.text());
    });
    const cdp = await page.context().newCDPSession(page);
    const blank = new URL('/pacing-control', url).href;
    await page.route(blank, (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!DOCTYPE html><body></body>',
      }),
    );
    let path;
    async function sample(round, motion, hud) {
      const key = [round, motion, hud].join('-');
      if (hud === 'none') await page.goto(blank);
      const fn = () =>
        page.evaluate(hud === 'none' ? control : measure, {
          motion,
          hud,
          count,
        });
      const [idle, total] = cpu();
      let load;
      const capture = async () => {
        const data = await fn();
        const [endIdle, endTotal] = cpu();
        load = 100 * (1 - (endIdle - idle) / (endTotal - total));
        return data;
      };
      const row = traced ? await trace(cdp, capture, true) : await capture();
      row.cpuLoad = load;
      row.round = round;
      fs.writeFileSync(dir + '/' + key + '.json', JSON.stringify(row));
      const { frames, changes, sliderChanges } = row;
      console.log(
        key,
        'over budget',
        frames.filter((f) => f.wall > 1000 / 60).length,
        'max',
        Math.max(...frames.map((f) => f.wall)).toFixed(1),
        'HUD',
        changes?.length,
        sliderChanges,
        'load',
        Math.round(row.cpuLoad),
      );
      if (
        errors.length ||
        frames.length !== count ||
        (motion !== 'blank' && frames.some((f) => !Number.isFinite(f.done)))
      )
        throw Error('Invalid window ' + JSON.stringify(errors));
      if (hud === 'none') {
        if (motion === 'clear' && /swiftshader|llvmpipe/i.test(row.adapterInfo.join(' ')))
          throw Error('Software browser control');
        return;
      }
      const positions = frames.map((f) => f.displacement);
      if (motion === 'zoom') path ??= positions;
      if (
        (motion === 'zoom'
          ? Math.max(...positions) < 1e6 || positions.some((v, i) => Math.abs(v - path[i]) > 0.01)
          : Math.max(...positions) > 0.01) ||
        (hud === 'limited'
          ? !changes.length || !sliderChanges || sliderChanges >= count / 2
          : hud === 'live'
            ? !changes.length || (motion === 'zoom' && sliderChanges < count / 2)
            : changes.length || sliderChanges)
      )
        throw Error('Camera or HUD did not match ' + key);
    }
    const controls = async (first) => {
      for (let i = first; i < first + rounds / 2; i++)
        for (const motion of i % 2 ? ['blank', 'clear'] : ['clear', 'blank']) await sample(i, motion, 'none');
    };
    await controls(1);
    await page.goto(url);
    await page.waitForFunction(() => {
      const el = document.querySelector('app-planet-showcase');
      return el && window.ng?.getComponent(el)?.startup?.combined;
    });
    meta.env = await page.evaluate(() => {
      const c = ng.getComponent(document.querySelector('app-planet-showcase'));
      c.seek(0.32);
      return c.adapter.environment();
    });
    console.log(meta);
    if (
      meta.env['gpu.backend'] !== 'webgpu' ||
      /swiftshader|llvmpipe/i.test(JSON.stringify(meta.env)) ||
      meta.env.canvas !== '1920x1080'
    )
      throw Error('Invalid adapter');
    await require('./inhabited-ready.cjs')(page);
    await page.waitForSelector('engine-stats .perf-header');
    const cases = ['still live', 'zoom frozen', 'still hidden', 'zoom live', 'still frozen', 'zoom hidden'];
    if (traced) cases.push('zoom limited');
    for (let i = 0; i < rounds; i++) {
      const order = i < 2 ? [...cases] : [...cases.slice(3), ...cases.slice(0, 3)];
      for (const key of i % 2 ? order.reverse() : order) await sample(i + 1, ...key.split(' '));
    }
    await controls(1 + rounds / 2);
    meta.complete = true;
  } finally {
    await browser.close();
    meta.gpuAfter = gpu();
    meta.end = new Date();
    fs.writeFileSync(dir + '/meta.json', JSON.stringify(meta, null, 2));
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
