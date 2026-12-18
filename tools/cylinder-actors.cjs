const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { build } = require('esbuild');
(async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
export { Airplane } from './airfield';
export { Pedestrian } from './pedestrian';
export { Core, BEAM_BROKEN } from '@daxur-studios/ribcage';
export { Route } from './route';
export { berth } from './dock';
export { radius } from './habitat';
`,
      resolveDir: path.resolve(
        __dirname,
        '../projects/demo-app/src/app/pages/cylinder-coast',
      ),
    },
    platform: 'node',
    bundle: true,
    format: 'esm',
    write: false,
  });
  const { Core, BEAM_BROKEN, Airplane, Pedestrian, Route, berth, radius } =
    await import(
      'data:text/javascript;base64,' +
        Buffer.from(outputFiles[0].contents).toString('base64')
    );
  const core = await Core.load(
    fs.readFileSync(require.resolve('@daxur-studios/ribcage/beam_core.wasm')),
  );
  if (process.argv.includes('--handling')) {
    const { checkHandling } = require('./cylinder-departure.cjs');
    for (const scale of [1, 0.25, 0.5, 10])
      checkHandling({ core, Airplane, radius }, scale);
    return;
  }
  if (process.argv.includes('--coast')) {
    const { exerciseFlight } = require('./cylinder-departure.cjs');
    for (const scale of [1,0.25,0.5,10]) {
      const run = exerciseFlight({ core, Airplane, Route, berth, BEAM_BROKEN, radius }, scale);
      fs.mkdirSync('artifacts/cylinder-coast', {recursive:true});
      fs.writeFileSync('artifacts/cylinder-coast/coast-'+process.pid+'-'+scale+'.json', JSON.stringify(run));
    }
    return;
  }
  const results = [];
  for (const scale of [0.25, 0.5, 1, 10]) {
    const omega = Math.sqrt(9.81 / (radius * scale));
    const walk = new Pedestrian(core, scale, new Route(berth()));
    for (let i = 0; i < 480; i++) {
      walk.turn = i >= 300 && i < 345 ? 1 : 0;
      walk.advance(omega);
    }
    const { x, z } = walk;
    walk.walking = false;
    for (let i = 0; i < 180; i++) walk.advance(omega);
    const drift = Math.hypot(walk.x - x, walk.z - z);
    const height =
      walk.positions[3 * walk.body.head + 1] -
      walk.positions[3 * walk.body.feet[0] + 1];
    walk.dispose();
    const a = new Airplane(core, scale);
    let maxBank = 0,
      maxOffset = 0,
      stopAt = 0,
      roll = 0;
    while (a.step < 6000 && !a.outside) {
      a.advance(omega);
      maxBank = Math.max(maxBank, Math.abs(a.bank));
      maxOffset = Math.max(maxOffset, Math.abs(a.x));
      if (!stopAt && a.stopped) {
        stopAt = a.step;
        roll = a.z;
      }
      if (stopAt && a.step >= stopAt + 120) break;
      if (a.step % 900 === 0)
        console.log(scale, a.step, 'steps', a.z.toFixed(1), 'm');
    }
    const broken = a.world
      .snapshot()
      .beams.flags.filter((f) => f & BEAM_BROKEN).length;
    const { peak, takeoff, touchdown, sink, rebound, stopped } = a;
    const result = {
      scale,
      x,
      z,
      drift,
      height,
      peak,
      takeoff,
      touchdown,
      sink,
      stopAt,
      roll,
      creep: Math.abs(a.z - roll),
      maxBank,
      maxOffset,
      rebound,
      broken,
      stopped,
    };
    console.log(JSON.stringify(result,(_,v)=>typeof v==='number'?Math.round(v*1000)/1000:v));
    results.push(result);
    fs.mkdirSync('artifacts/cylinder-coast',{recursive:true});
    fs.writeFileSync('artifacts/cylinder-coast/actors-'+process.pid+'.json',JSON.stringify(results,null,2));
    a.dispose();
  }
  for (const r of results) {
    assert.ok(
      r.z > 2 && Math.abs(r.x) > 0.25 && r.drift < 1 && r.height > 1.4,
      'walk ' + r.scale,
    );
    assert.ok(
      r.peak > 10 &&
        r.touchdown > r.takeoff + 400 &&
        r.stopped &&
        r.creep < 0.5 &&
        r.maxOffset < 50 &&
        r.rebound < 0.25 &&
        !r.broken,
      'landing ' + r.scale,
    );
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
