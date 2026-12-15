/** Navigation through first populated render. Use --profile only for diagnosis. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const profile = process.argv.includes('--profile');
const output = 'artifacts/094/startup/' + (process.argv[2] || 'trace');
const seeds = process.argv.includes('--all') ? [3, 17, 42] : [17];
fs.mkdirSync(output, { recursive: true });
async function run() {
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
    for (const seed of seeds) {
      const variants = process.argv.includes('--compare')
        ? seed === 17
          ? ['parallel', 'serial']
          : ['serial', 'parallel']
        : ['parallel'];
      let baseline;
      for (const variant of variants) {
        const path = output + '/' + seed + '-' + variant;
        const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
        // Keep live-reload messages from interrupting a measurement in this isolated tab.
        await page.routeWebSocket(/.*/, () => {});
        const errors = [];
        page.on('console', (m) => {
          if (/Parallel generation|invalid shader|uncaptured/i.test(m.text())) errors.push(m.text());
        });
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript(() => {
          window.tasks = [];
          window.pipelines = [];
          const device = window.GPUDevice?.prototype;
          if (device)
            for (const key of ['createRenderPipelineAsync', 'createRenderPipeline']) {
              const create = device[key];
              device[key] = function (desc) {
                const entry = { start: performance.now(), key, label: desc.label };
                pipelines.push(entry);
                const result = create.call(this, desc);
                entry.returned = performance.now();
                if (result.then)
                  result.then(
                    () => (entry.end = performance.now()),
                    () => (entry.failed = true),
                  );
                return result;
              };
            }
          new PerformanceObserver((list) =>
            list.getEntries().forEach((e) => tasks.push([e.startTime, e.duration])),
          ).observe({ type: 'longtask' });
        });
        const cdp = await page.context().newCDPSession(page);
        if (profile) await cdp.send('Profiler.enable');
        let original;
        for (const load of ['cold', 'warm']) {
          if (profile) await cdp.send('Profiler.start');
          if (load === 'cold')
            await page.goto(
              'http://triangular-demo.localhost:4200/planet-showcase?detail=world&seed=' +
                seed +
                '&startup=' +
                variant,
            );
          else await page.reload();
          await page.waitForFunction(
            () => {
              const el = document.querySelector('app-planet-showcase');
              return el && window.ng?.getComponent(el)?.startup.combined;
            },
            undefined,
            { timeout: 90000 },
          );
          if (profile) {
            const result = await cdp.send('Profiler.stop');
            fs.writeFileSync(path + '-' + load + '.cpuprofile', JSON.stringify(result.profile));
            console.log(
              result.profile.nodes
                .filter((n) => n.hitCount)
                .sort((a, b) => b.hitCount - a.hitCount)
                .slice(0, 14)
                .map((n) => [n.callFrame.functionName, n.hitCount]),
            );
          }
          const report = await page.evaluate(async () => {
            const c = ng.getComponent(document.querySelector('app-planet-showcase'));
            const env = c.adapter.environment();
            const { sites, roads, trees } = c.population().layout;
            let hash = 0;
            function bytes(v) {
              for (const x of v) hash = Math.imul(hash ^ x, 16777619);
            }
            bytes(new Uint8Array(c.drainage.baked.texels.buffer));
            bytes(c.drainage.rivers);
            bytes(
              new TextEncoder().encode(
                JSON.stringify([
                  sites.map((s) => [s.features, s.fields, s.roads, s.origin, s.east, s.south]),
                  roads,
                  trees,
                ]),
              ),
            );
            const nav = performance.getEntriesByType('navigation')[0];
            return {
              env,
              hash,
              trace: c.startup,
              airMs: c.air()?.atmosphere()?.lastBakeMs,
              costs: c.population().costs,
              tasks,
              pipelines,
              dom: nav.domContentLoadedEventEnd,
              requests: performance.getEntriesByType('resource').length,
            };
          });
          if (process.argv.includes('--check-image')) {
            await page.evaluate(() => ng.getComponent(document.querySelector('app-planet-showcase')).seek(0.32));
            await require('./inhabited-ready.cjs')(page);
            await page.screenshot({ path: path + '-' + load + '.jpg', quality: 90 });
          }
          console.log(
            seed,
            variant,
            load,
            report.hash,
            report.costs.workers,
            Math.round(report.trace.rendered),
            Math.round(report.trace.combined),
            report.tasks.filter((t) => t[1] > 500),
          );
          baseline ??= report.hash;
          if (report.hash !== baseline || (variant === 'parallel' && load === 'cold' && !report.costs.workers))
            throw Error('Unexpected result ' + JSON.stringify(errors));
          fs.writeFileSync(path + '-' + load + '.json', JSON.stringify(report));
          if (
            !Number.isFinite(report.airMs) ||
            !report.costs.links ||
            !report.costs.trees ||
            report.env['gpu.backend'] !== 'webgpu' ||
            /swiftshader|llvmpipe/i.test(JSON.stringify(report.env)) ||
            !!report.costs.cached !== (load === 'warm') ||
            errors.length
          )
            throw Error('Invalid run ' + JSON.stringify([report.env, errors]));
          if (load === 'cold') original = report.hash;
          if (original !== report.hash) throw Error('different world on reload');
          if (load === 'warm' && variant === 'parallel' && process.argv.includes('--flight')) {
            const flight = require('./planet-flight-trace.cjs');
            await flight(page, cdp, path, false);
            if (process.argv.includes('--both')) await flight(page, cdp, path + '-clipmap', true);
          }
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
