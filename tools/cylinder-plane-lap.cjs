const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('esbuild');

async function main() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Airplane } from './airfield';
        export { Core } from '@daxur-studios/ribcage';
        export { radius } from './habitat';`,
      resolveDir: path.resolve(__dirname, '../projects/demo-app/src/app/pages/cylinder-coast'),
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  const { Airplane, Core, radius } = await import('data:text/javascript;base64,' +
    Buffer.from(outputFiles[0].contents).toString('base64'));
  const core = await Core.load(fs.readFileSync(require.resolve('@daxur-studios/ribcage/beam_core.wasm')));
  const omega = Math.sqrt(9.81 / radius);
  const a = new Airplane(core, 1, undefined, 'Lap');
  const samples = [];
  let milestone = 0;
  try {
    while (a.step < 30000 && !a.stopped && !a.paused && !a.broken) {
      a.advance(omega);
      const angle = a.lapDistance / a.pivot * 180 / Math.PI;
      if (angle >= milestone + 30) {
        milestone += 30;
        console.log(JSON.stringify({type:'progress', done:milestone, total:360, unit:'degrees'}));
        samples.push({step:a.step, angle, altitude:a.altitude, speed:a.horizontal, clearance:a.clearance});
      }
    }
    const result = {step:a.step, angle:a.lapDistance / a.pivot * 180 / Math.PI,
      touchdown:a.touchdown, sink:a.sink, stopped:a.stopped, broken:a.broken,
      stopZ:a.z, x:a.x, speed:a.horizontal, samples};
    fs.mkdirSync('artifacts/cylinder-coast', {recursive:true});
    fs.writeFileSync('artifacts/cylinder-coast/plane-lap-node.json', JSON.stringify(result));
    console.log(JSON.stringify(result));
    assert.ok(result.angle >= 360 && result.touchdown && result.stopped && !result.broken);
    assert.ok(result.stopZ >= 0 && result.stopZ < 1400 && Math.abs(result.x) < 60);
  } finally { a.dispose(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
