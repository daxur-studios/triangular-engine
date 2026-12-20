const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('esbuild');

function checkLanding({ landing, sink }) {
  assert.ok(landing && landing.forward > 20 && Math.abs(sink) < 3, 'Forward approach and gentle sink');
  assert.ok(Math.abs(landing.pitch) < 15 && Math.abs(landing.bank) < 5 && Math.abs(landing.yaw) < 5,
    'Wings level and aligned with the runway');
}

module.exports = { checkLanding };

function glide(Airplane, CommandBatch, core, omega, thermal) {
  const a = new Airplane(core, 1, undefined, 'Soar');
  let cut, entry, exit, rise = 0, sink = 0, climb = -Infinity;
  try {
    if (!thermal) {
      const b = new CommandBatch();
      b.setThermal(null);
      assert.equal(a.world.apply(b).rejected, 0);
    }
    while (a.step < 3600 && !a.paused && !a.touchdown && !exit) {
      a.advance(omega);
      // The launch speed governor can momentarily idle before the permanent cutoff.
      if (a.soaring && !a.delivered) cut ??= a.z;
      if (cut) assert.equal(a.delivered, 0);
      if (a.z >= 1010) entry ??= a.altitude;
      if (a.z >= 1370) exit = a.altitude;
      if (entry !== undefined) climb = Math.max(climb, a.vertical);
      rise = Math.max(rise, a.flow.rise);
      sink = Math.min(sink, a.flow.rise);
    }
    const result = { thermal, cut, entry, exit, gain: exit - entry, rise, sink, climb, broken: a.broken };
    console.log(JSON.stringify(result));
    assert.ok(cut < 1010 && exit > 0 && !a.broken);
    return result;
  } finally { a.dispose(); }
}

async function main() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Airplane } from './airfield';
        export { Core, CommandBatch } from '@daxur-studios/ribcage';
        export { radius } from './habitat';`,
      resolveDir: path.resolve(__dirname, '../projects/demo-app/src/app/pages/cylinder-coast'),
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  const { Airplane, CommandBatch, Core, radius } = await import('data:text/javascript;base64,' +
    Buffer.from(outputFiles[0].contents).toString('base64'));
  const core = await Core.load(fs.readFileSync(require.resolve('@daxur-studios/ribcage/beam_core.wasm')));
  const omega = Math.sqrt(9.81 / radius);
  const onlyLap = process.argv.includes('--lap-only');
  const control = !onlyLap && glide(Airplane, CommandBatch, core, omega, false);
  const lifted = !onlyLap && glide(Airplane, CommandBatch, core, omega, true);
  if (!onlyLap) assert.ok(control.gain < 0 && lifted.gain > 10 && lifted.rise > 6 && lifted.sink < -1);
  if (process.argv.includes('--glide')) return;
  const a = new Airplane(core, 1, undefined, 'Lap');
  let rise = 0, sink = 0;
  const samples = [], approach = [];
  let milestone = 0;
  try {
    while (a.step < 30000 && !a.stopped && !a.paused && !a.broken) {
      a.advance(omega);
      rise = Math.max(rise, a.flow.rise);
      sink = Math.min(sink, a.flow.rise);
      const angle = a.lapDistance / a.pivot * 180 / Math.PI;
      if (angle > 325 && a.step % 60 === 0) {
        approach.push({ step: a.step, angle, z: a.z, clearance: a.clearance, pitch: a.pitch, speed: a.speed,
          bank: a.bank, yaw: a.yaw, climb: a.climb, power: a.delivered, airspeed: a.airspeed });
      }
      if (angle >= milestone + 30) {
        milestone += 30;
        console.log(JSON.stringify({type:'progress', done:milestone, total:360, unit:'degrees'}));
        samples.push({step:a.step, angle, altitude:a.altitude, speed:a.horizontal, clearance:a.clearance});
      }
    }
    const result = {step:a.step, angle:a.lapDistance / a.pivot * 180 / Math.PI,
      landing:a.landing, touchdown:a.touchdown, sink:a.sink, stopped:a.stopped, broken:a.broken,
      stopZ:a.z, x:a.x, speed:a.horizontal, samples, rise, airSink:sink, control, lifted};
    fs.mkdirSync('artifacts/cylinder-coast', {recursive:true});
    fs.writeFileSync('artifacts/cylinder-coast/plane-lap-node.json', JSON.stringify(result));
    fs.writeFileSync('artifacts/cylinder-coast/approach.json', JSON.stringify(approach));
    console.log(JSON.stringify(result));
    checkLanding(result);
    assert.ok(rise > 4 && sink < -0.5);
    assert.ok(result.angle >= 360 && result.touchdown && result.stopped && !result.broken);
    assert.ok(result.stopZ >= 0 && result.stopZ < 1400 && Math.abs(result.x) < 60);
  } finally { a.dispose(); }
}
if (require.main === module) main().catch(e => { console.error(e.stack?.slice(-800)); process.exitCode = 1; });
