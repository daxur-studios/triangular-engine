const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('esbuild');

async function main() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Boat } from './boat';
        export { Core } from '@daxur-studios/ribcage';
        export { radius } from './habitat';`,
      resolveDir: path.resolve(
        __dirname,
        '../projects/demo-app/src/app/pages/cylinder-coast',
      ),
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  });
  const { Boat, Core, radius } = await import(
    'data:text/javascript;base64,' +
      Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const core = await Core.load(
    fs.readFileSync(require.resolve('@daxur-studios/ribcage/beam_core.wasm')),
  );
  for (const scale of [0.25, 0.5, 1, 10]) {
    const omega = Math.sqrt(9.81 / (radius * scale));
    for (const mode of ['Lake', 'Off', 'River']) {
      const a = new Boat(core, scale, mode === 'Lake' ? 'Lake' : 'River');
      try {
        a.flowing = mode !== 'Off';
        for (let i = 0; i < 1800; i++) {
          a.advance(omega);
          assert.ok(Math.abs(a.immersion - 0.22) < 0.012 && a.clearance > 1);
        }
        if (mode === 'River')
          assert.ok(a.distance > 20 && a.current > 1 && a.station < 38);
        else assert.ok(Math.abs(a.x) < 0.05 && a.speed < 0.005);
        console.log(scale, mode, a.distance, a.current);
      } finally {
        a.dispose();
      }
    }
  }
  const omega = Math.sqrt(9.81 / (radius * 0.25));
  // Steer towards surveyed waypoints using just the same two controls.
  const a = new Boat(core, 0.25, 'River');
  let clearance = Infinity;
  try {
    const targets = [
      [6200, -130],
      [6400, -270],
      [6600, -370],
      [6820, -430],
      [7050, -440],
      [7350, -415],
      [7700, -410],
      [8150, -373],
    ];
    while (a.step < 5500 && a.axial < 8000) {
      const [x, s] = targets.find(([x]) => x > a.axial + 35);
      a.throttle = 1;
      a.helm = Math.max(
        -1,
        Math.min(1, (a.heading - Math.atan2(x - a.axial, s - a.station)) * 3),
      );
      a.advance(omega);
      clearance = Math.min(clearance, a.clearance);
    }
    console.log(
      'Lake arrival',
      a.step,
      a.axial,
      a.station,
      a.distance,
      clearance,
    );
    assert.ok(
      a.axial >= 8000 && clearance > 1 && a.current === 0 && a.origin.s < -400,
    );
  } finally {
    a.dispose();
  }
  const boat = new Boat(core, 0.25, 'Mouth');
  try {
    core.setEventFloors(boat.world.host, 0, 0);
    let hits = 0;
    for (let i = 0; i < 1200; i++) {
      boat.throttle = i < 830 ? 1 : -1;
      boat.helm = i < 170 ? -1 : 0;
      boat.advance(omega);
      hits += core.impacts(boat.world.host).length;
      if (i === 829)
        assert.ok(
          hits > 0 && boat.speed < 0.1 && Math.abs(boat.clearance) < 0.03,
        );
    }
    console.log(
      'Ground contacts and recovered clearance',
      hits,
      boat.clearance,
    );
    assert.ok(boat.clearance > 2 && boat.speed > 4 && boat.axial < 7550);
  } finally {
    boat.dispose();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
