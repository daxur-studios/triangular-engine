const { build } = require('esbuild'),
  fs = require('node:fs'),
  { execFileSync } = require('node:child_process');
// Compare only convex-hull3.ts against an explicit reference. No checkout or working tree changes.
const ref = process.argv[2];
if (!/^[0-9a-f]{7,40}$/i.test(ref ?? '')) throw Error('Pass the reference Git commit hash');
const out = require('node:path').resolve('artifacts/094/startup/cells-' + ref);
fs.mkdirSync(out, { recursive: true });
const dir = 'projects/triangular-engine/worldgen/core/';
async function load(original) {
  const outfile = out + '/' + (original ? 'before' : 'after') + '.cjs';
  await build({
    stdin: {
      contents: `
    export {fibonacciSpherePoints} from './fibonacci-sphere';
    export {relaxPointsOnSphere} from './lloyd-relaxation';
    export {computeConvexHull3} from './convex-hull3';
    export {buildDualCells} from './dual-cells';
  `,
      resolveDir: dir,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    outfile,
    plugins: original
      ? [
          {
            name: 'reference',
            setup(b) {
              b.onLoad({ filter: /convex-hull3\.ts$/ }, () => ({
                loader: 'ts',
                contents: execFileSync('git', ['show', ref + ':' + dir + 'convex-hull3.ts'], { encoding: 'utf8' }),
              }));
            },
          },
        ]
      : [],
  });
  return require(outfile);
}
function test(engine, count, seed) {
  const start = performance.now();
  const pts = engine.fibonacciSpherePoints({ count, seed, jitter: 0.15 });
  const sites = engine.relaxPointsOnSphere(pts, 2);
  const { faces } = engine.computeConvexHull3(sites);
  const cells = engine.buildDualCells(count, faces);
  const ms = performance.now() - start;
  const hash = require('node:crypto')
    .createHash('sha256')
    .update(JSON.stringify({ sites, cells, faces }))
    .digest('hex');
  return { ms, hash };
}
(async () => {
  const before = await load(true),
    after = await load(false),
    rows = [];
  for (const engine of [before, after]) test(engine, 701, 222);
  for (const count of [1000, 3000, 10000])
    for (const seed of [3, 17, 42]) {
      const results = (seed === 17 ? [after, before] : [before, after]).map((engine) => test(engine, count, seed));
      const [a, b] = seed === 17 ? results.reverse() : results;
      if (a.hash !== b.hash) throw Error('mismatch');
      console.log(count, seed, Math.round(a.ms), Math.round(b.ms), a.hash.slice(0, 12));
      rows.push({ count, seed, a, b });
      fs.writeFileSync(out + '/cells.json', JSON.stringify(rows));
    }
})();
