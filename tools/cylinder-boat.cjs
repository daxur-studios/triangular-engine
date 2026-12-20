const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { build } = require("esbuild");

async function main() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Boat } from './boat';
        export { Core } from '@daxur-studios/ribcage';
        export { radius, height } from './habitat';`,
      resolveDir: path.resolve(
        __dirname,
        "../projects/demo-app/src/app/pages/cylinder-coast",
      ),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const { Boat, Core, radius, height } = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
  const core = await Core.load(
    fs.readFileSync(require.resolve("@daxur-studios/ribcage/beam_core.wasm")),
  );
  for (const scale of [0.25, 0.5, 1, 10]) {
    for (const mode of ["Lake", "Off", "River"]) {
      const boat = new Boat(core, scale, mode === "Lake" ? "Lake" : "River");
      boat.flowing = mode === "River";
      let min = Infinity,
        max = -Infinity,
        bed = -Infinity;
      try {
        for (let i = 0; i < 3600 && !boat.finished; i++) {
          boat.advance(Math.sqrt(9.81 / (radius * scale)));
          if (i > 300) {
            min = Math.min(min, boat.immersion);
            max = Math.max(max, boat.immersion);
          }
          const s =
            boat.origin.s +
            radius * Math.atan2(boat.z, radius * scale - boat.y);
          bed = Math.max(
            bed,
            scale * height(boat.origin.x + boat.x / scale, s),
          );
        }
        const { step, distance, current, speed } = boat;
        console.log({
          scale,
          mode,
          step,
          distance,
          speed,
          current,
          min,
          max,
          bed,
        });
        assert.ok(min > 0.18 && max < 0.26 && bed < -0.5);
        if (mode === "River")
          assert.ok(boat.finished && speed > 2 && speed < current);
        else assert.ok(Math.abs(distance) < 0.05 && Math.abs(speed) < 0.005);
      } finally {
        boat.dispose();
      }
    }
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
