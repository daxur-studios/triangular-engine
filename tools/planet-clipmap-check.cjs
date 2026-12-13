/** Run against the live demo via ae queue run --exclusive. No screenshot readback during timing. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const morph = process.argv.includes('morph');
const seams = process.argv.includes('seams');
// 'dry' records timings. 'horizon' reuses those steps with a level camera
// to check silhouettes without repeating the performance run.
const horizon = process.argv.includes('horizon');
const dry = horizon || process.argv.includes('dry');
const flights = dry ? ['foot', 'ridge', 'rim'] : seams ? ['low', 'edge', 'corner'] : null;
const dir = 'artifacts/094/terrain' + (morph ? '/morph' : horizon ? '/horizon' : dry ? '/valley' : seams ? '/daylight' : '');
fs.mkdirSync(dir, { recursive: true });

async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 240));
    });
    page.setDefaultTimeout(90000);
    const url = 'http://triangular-demo.localhost:4200/planet-showcase';
    let failed = false;
    if (morph) {
      await page.goto(url + '?testSuite=bay-morph&testVersion=1&testProfile=headless-hardware&testAutoStart=1');
      try {
        await page.waitForFunction(() => document.querySelector('app-planet-showcase') && window.ng?.getComponent(document.querySelector('app-planet-showcase'))?.result, null, { timeout: 120000 });
      } catch (e) {
        console.log((await page.locator('body').innerText()).slice(-1400));
        throw e;
      }
      const result = await page.evaluate(() => window.ng.getComponent(document.querySelector('app-planet-showcase')).result);
      fs.writeFileSync(dir + '/result.json', JSON.stringify(result));
      console.log(result.status, result.automatedVerdict, result.performanceVerdict, result.errors, result.environment.canvas);
      for (const item of result.cases)
        console.log(item.scenario.id, item.status, item.details, item.metrics[0]?.summary, item.checks);
      failed = result.automatedVerdict !== 'pass' || result.cases.length !== 4;
      // Capture at full viewport, without the test sidebar.
    }
    await page.goto(url);
    await page
      .getByText(/Seed 3/)
      .first()
      .waitFor();
    await page.waitForTimeout(4500);
    console.log(
      await page.evaluate(() => {
        const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
        if (c.clouds()) c.toggleSky();
        // Search the sun-facing edges for relief so that water cannot hide cracks.
        const source = c.land().terrain().source;
        const sample = (x, y, z) => {
          const k = c.radius / Math.hypot(x, y, z);
          return source.heightAt(x * k, y * k, z * k);
        };
        const choose = (points) => points.sort((a, b) => score(b) - score(a))[0];
        const score = ([x, y, z]) => sample(x, y, z) + 100 * (-0.6 * x - 0.48 * y + 0.64 * z);
        const corner = choose([
          [-1, -1, 1],
          [-1, 1, 1],
          [1, -1, 1],
          [-1, -1, -1],
        ]);
        const edges = [];
        for (let i = -16; i <= 16; i++) edges.push([-1, i / 20, 1], [i / 20, -1, 1], [-1, -1, i / 20]);
        const edge = choose(edges);
        let shore = -20000;
        while (shore < 30000 && sample(-10000, shore, 600000) < 0) shore += 50;
        window.routeInfo = {
          edge,
          corner,
          shore,
          edgeHeight: sample(...edge),
          cornerHeight: sample(...corner),
        };
        window.flyTerrain = (path, a) => {
          const camera = c.engine.camera;
          const pos = camera.position;
          const r = c.radius;
          const route = {
            foot: [-23500, 46000, 22, 3],
            ridge: [54000, 5500, 700, 65],
            rim: [-53000, 54000, 4800, 650],
          }[path];
          if (route) {
            const [cx, cy, span] = route;
            const x = cx + span * Math.sin(a), y = cy + span * 0.4 * Math.cos(a);
            pos.set(x, y, Math.sqrt(r * r - x * x - y * y));
            if (camera.near > 0.2) {
              camera.near = 0.2;
              camera.updateProjectionMatrix();
            }
          } else if (path === 'low') {
            c.place([-10 + 0.85 * Math.sin(a), shore / 1000 - 0.16 * Math.cos(a), 0.25, -10, 15]);
          } else {
            const t = 0.035 * Math.sin(a);
            const [x, y, z] = path === 'corner' ? corner : edge;
            pos.set(x * (1 + t), y * (1 - t), z).setLength(r);
          }
          pos.setLength(r);
          const ground = Math.max(0, c.land().terrain().source.heightAt(pos.x, pos.y, pos.z));
          if (route && !(ground > 0)) throw Error('Wet route ' + path);
          const height = route ? route[3] : path === 'low' ? 110 + 60 * Math.sin(2 * a) : 3500;
          pos.setLength(r + ground + height);
          camera.up.copy(pos).normalize();
          const forward = pos.clone();
          if (path === 'foot') forward.set(1, 0.3 + 0.25 * Math.sin(a), 0);
          else if (path === 'ridge') forward.set(-1, -0.5 + 0.25 * Math.sin(a), 0);
          else if (route) forward.set(0.2 + 0.25 * Math.sin(a), 1, 0);
          else if (path === 'low') forward.set(-0.3 * Math.sin(a), 1, 0);
          else forward.set(-1, 0.5, -1);
          camera.lookAt(
            forward
              .projectOnPlane(camera.up)
              .setLength(height * 2.2)
              .add(pos)
              .addScaledVector(camera.up, height * (path === 'rim' ? -0.22 : window.levelView ? 0.08 : -1)),
          );
          c.forest?.updateDistance(pos);
          c.harbour?.updateDistance(pos);
          return ground;
        };
        const canvas = document.querySelector('canvas');
        return [
          window.routeInfo,
          canvas.width,
          canvas.height,
          c.engine.renderer.backend.constructor.name,
          c.land().terrain().settings.cellPixels,
        ];
      }),
    );
    if (morph) {
      for (const rings of [false, true]) {
        for (const amount of [0.05, 0.15, 0.5, 1]) {
          await page.evaluate(({ rings, amount }) => {
            const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
            c.rings.set(rings);
            c.go('Quay');
            c.flatten(amount);
          }, { rings, amount });
          await page.waitForTimeout(900);
          const shot = await page.locator('canvas').first().screenshot({ path: dir + '/' + amount + (rings ? '-rings' : '-tree') + '.jpg', quality: 95 });
          // Exclude both HUDs and the sky background. Patch counts alone can't catch a missed planet.
          const rgb = await require('sharp')(shot).extract({ left: 640, top: 360, width: 640, height: 360 }).removeAlpha().raw().toBuffer();
          let lit = 0;
          for (let i = 0; i < rgb.length; i += 3)
            if (Math.max(rgb[i], rgb[i + 1], rgb[i + 2]) > 50) lit++;
          console.log('lit centre pixels', rings, amount, lit);
          if (lit < 640 * 360 * 0.05) failed = true;
        }
      }
    }
    await page.evaluate(value => { window.levelView = value; }, horizon);
    for (const rings of [false, true]) {
      for (const view of morph ? [] : flights ?? ['Quay', 'Crater', 'Bay']) {
        await page.evaluate(
          ({ rings, view }) => {
            const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
            c.rings.set(rings);
            if (['low', 'edge', 'corner', 'foot', 'ridge', 'rim'].includes(view)) window.flyTerrain(view, 0);
            else c.go(view);
          },
          { rings, view },
        );
        await page.waitForTimeout(650);
        const state = await page.evaluate(() => {
          const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
          const b = c.land().terrain();
          return { clip: c.activeRings(), drawn: b.stats.drawn, depth: b.stats.deepestLevel };
        });
        if (state.clip !== rings) throw Error('wrong mode ' + view);
        console.log(view, state);
        await page
          .locator('canvas')
          .first()
          .screenshot({ path: dir + '/' + view + '-' + (rings ? 'rings' : 'tree') + '.jpg', quality: 95 });
      }
    }
    const probes = {};
    const findSteps = samples => [0, 120, 240, 360].map(start => {
      let best = start;
      for (let i = start + 1; i < start + 120; i++)
        if (samples[i][4] > samples[best][4]) best = i;
      return best;
    });
    if (horizon) {
      const log = fs.readFileSync('artifacts/094/terrain/valley/samples.jsonl', 'utf8');
      for (const row of log.trim().split('\n').map(JSON.parse))
        if (row.rings) probes[row.path] = findSteps(row.samples);
    }
    for (const path of morph ? [] : flights ?? ['coast', 'climb']) {
      if (horizon) continue;
      for (const rings of [false, true, true, false]) {
        const data = await page.evaluate(
          async ({ rings, path }) => {
            const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
            const body = c.land().terrain();
            const sampler = c.engine.fpsController.frameSampler;
            c.rings.set(rings);
            const frames = 480;
            const samples = [];
            for (let i = -90; i < frames; i++) {
              const a = (i * 2 * Math.PI) / frames;
              const pose =
                path === 'coast'
                  ? [12 + 6 * Math.sin(a), 8 - 6 * Math.cos(a), 2.7 + 1.1 * Math.sin(2 * a), 12, 8]
                  : [45 * Math.sin(a), -40 - 65 * Math.cos(a), 6 + 75 * (1 - Math.cos(a)), -15, 18];
              if (path === 'coast' || path === 'climb') c.place(pose);
              else window.flyTerrain(path, a);
              if (i === 0) sampler.start();
              await new Promise(requestAnimationFrame);
              if (i < 0) continue;
              if (c.activeRings() !== rings || (body.selector === c.clip) !== rings)
                throw Error('selector fallback');
              const s = body.selector.stats;
              if (rings && (s.capHit || s.leaves > 4096)) throw Error('clipmap cap');
              samples.push([body.selectionMs, s.drawn, s.leaves, s.deepestLevel, s.geometryMeasured]);
            }
            const { gpuPasses, ...summary } = sampler.stop();
            const percentiles = samples[0].map((_, k) => {
              const v = samples.map((row) => row[k]).sort((a, b) => a - b);
              return [v[240], v[456], v[479]];
            });
            return { path, rings, summary, percentiles, samples };
          },
          { rings, path },
        );
        fs.appendFileSync(dir + '/samples.jsonl', JSON.stringify(data) + '\n');
        if (dry && rings) {
          // Target the busiest cache refill in each quarter of the flight.
          probes[path] = findSteps(data.samples);
        }
        delete data.samples;
        console.log(JSON.stringify(data));
      }
    }
    // Freeze the actual view and frustum. Only lag the tessellation by one
    // flight step so camera parallax cannot masquerade as a terrain jump.
    if (dry) for (const path of flights) {
      for (const rings of [false, true]) {
        for (const step of probes[path]) {
          const images = [];
          const hashes = [];
          for (const lag of [0, 1, 0]) {
            const hash = await page.evaluate(async ({ path, rings, step, lag }) => {
              const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
              c.rings.set(rings);
              window.flyTerrain(path, (step - lag) * Math.PI / 240);
              const previous = c.engine.camera.position.toArray();
              window.flyTerrain(path, step * Math.PI / 240);
              for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
              const selector = c.land().terrain().selector;
              if (lag) {
                const select = selector.select;
                selector.select = function(view) {
                  return select.call(this, { ...view, camera: previous });
                };
              } else delete selector.select;
              for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
              let hash = 0;
              for (let k = 0; k < selector.stats.drawn; k++) {
                const slot = selector.leaves[k];
                hash = Math.imul(hash, 31) + selector.i[slot] * 7 + selector.j[slot] | 0;
              }
              return hash;
            }, { path, rings, step, lag });
            hashes.push(hash);
            const png = await page.screenshot({ clip: { x: 360, y: 200, width: 1200, height: 720 } });
            images.push(await require('sharp')(png).removeAlpha().raw().toBuffer());
          }
          const changed = images.slice(1).map(image => {
            let count = 0;
            for (let i = 0; i < image.length; i += 3) {
              let delta = 0;
              for (let k = i; k < i + 3; k++) delta += Math.abs(image[k] - images[0][k]);
              if (delta > 45) count++;
            }
            return count;
          });
          console.log('lag/control pixels', path, rings, step, ...changed, 'tiles', ...hashes);
        }
      }
    }
    await page.evaluate(async () => {
      const c = window.ng.getComponent(document.querySelector('app-planet-showcase'));
      c.rings.set(true);
      c.go('Quay');
      for (const amount of [0, 0.25, 1, 0]) {
        c.flatten(amount);
        for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        if (!c.activeRings() || c.land().terrain().selector !== c.clip) throw Error('morph fallback');
      }
    });
    console.log('Clipmap stayed active through morph');
    if (failed) throw Error('Morph suite failed');
    if (errors.length) throw Error(errors[0]);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
