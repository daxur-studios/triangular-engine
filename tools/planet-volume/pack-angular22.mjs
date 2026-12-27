// Local candidate only. Keep the original production build and other consumers' archives intact.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const built = 'dist/triangular-engine';
const manifest = JSON.parse(readFileSync(join(built, 'package.json'), 'utf8'));
const bundle = entry => readFileSync(join(built, manifest.exports[entry].default), 'utf8');
assert.match(bundle('.'), /version: "22\./, 'Use the Angular 22 partial production build');
assert.match(bundle('./lod-surface/core'), /createPlanetVolumeStream/);
assert.match(bundle('./terrain/core'), /generateTerrainVolumeMesh/);
const peers = manifest.peerDependencies;
for (const key of Object.keys(peers)) {
  if (key.startsWith('@angular/')) peers[key] = '^22.0.0';
}
peers['@daxur-studios/portal-layout'] = '^0.1.0';
peers['@daxur-studios/mermaid-runtime'] = '^0.3.0';
manifest.private = true;

mkdirSync('artifacts/volume', {recursive: true});
const stage = mkdtempSync('artifacts/volume/angular22-');
cpSync(built, stage, {recursive: true});
writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
mkdirSync('ignore/packages', {recursive: true});
const dest = mkdtempSync('ignore/packages/candidate-');
const npm = process.argv[2] ?? join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const filename = execFileSync(process.execPath, [npm, 'pack', './' + stage, '--pack-destination', dest,
  '--offline', '--ignore-scripts', '--silent'], {encoding: 'utf8'}).trim();
const packed = join(dest, filename);
const hash = createHash('sha256').update(readFileSync(packed)).digest('hex');
const archive = 'ignore/packages/triangular-engine-' + manifest.version + '-' + hash.slice(0, 12) + '.tgz';
if (existsSync(archive)) assert.deepEqual(readFileSync(archive), readFileSync(packed));
else renameSync(packed, archive);
console.log(JSON.stringify({archive, hash}));
