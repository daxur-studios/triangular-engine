// Functional consumer test. Supply a built/extracted engine and a compatible physics pkg directory.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import '@angular/compiler';
import { Mesh, Raycaster, Vector3 } from 'three';

const [, , engine, physics] = process.argv;
const from = createRequire(resolve(engine, 'package.json'));
const load = name => import(pathToFileURL(from.resolve('triangular-engine/' + name)));
const { generateTerrainVolumeMesh } = await load('terrain/core');
const { createTerrainVolumeGeometry } = await load('terrain');
const { createPlanetVolumeStream, rebasePlanetVolume, LodTerrainBody } = await load('lod-surface/core');
assert.equal(typeof LodTerrainBody.prototype.setVolume, 'function');
const { Core, World, CommandBatch, compileRover, rover, driveRover } = await import(pathToFileURL(resolve(physics, 'index.js')));
const core = await Core.load(new Uint8Array(readFileSync(resolve(physics, 'beam_core.wasm'))));

const R = 6371000;
const ridge = (x,z) => Math.max(0, Math.min(8, 11-1.6*Math.abs(x), 14-2*Math.abs(z)));
function meshes(planet) {
  const y = planet ? R : 0, anchorM = [0,y,0];
  const tunnel = {mode:'cut', fromM:[-9,y+3.25,0], toM:[9,y+3.25,0], radiusM:3.2};
  const shaft = {mode:'cut', fromM:[0,y+5,0], toM:[0,y+9,0], radiusM:2.6};
  if (!planet) {
    const box = {anchorM, minM:[-10,-2,-10], maxM:[10,11,10], cells:[40,26,40]};
    return open => generateTerrainVolumeMesh(box,(x,h,z)=>h-ridge(x,z),open?[tunnel,shaft]:[tunnel]);
  }

  // Four finest leaves around the +Y pole. Relief ends before their outside
  // edges, so the curved perimeter rounds to a rectangle in this local frame.
  const stream = createPlanetVolumeStream({radiusM:R,layerM:0.5,baseLevel:14}, ([x,,z],detail) => {
    const height = detail*ridge(R*x,R*z);
    return {base:0,value:h=>h-height};
  });
  const half = 2**19, extent = Math.fround(R*Math.sin(Math.PI/(4*half)));
  return open => {
    const leaves = stream.select([open?1:-1,R+3,0],0.00136).filter(t=>t.root===2 && t.level===20 &&
      Math.abs(t.i-half+0.5)===0.5 && Math.abs(t.j-half+0.5)===0.5);
    assert.equal(leaves.length,4);
    const tiles = leaves.map(t=>stream.generate(t,open?[tunnel,shaft]:[tunnel]));
    const mesh = rebasePlanetVolume(tiles,anchorM);
    for (const x of [-extent,extent]) for (const z of [-extent,extent]) {
      assert.ok(mesh.positions.some((v,i)=>i%3===0 && v===x && mesh.positions[i+2]===z));
    }
    return {...mesh, minM:[-extent,-2,-extent], maxM:[extent,11,extent]};
  };
}

function drive(planet) {
  const world = new World(core), replay = new World(core);
  const build = meshes(planet), roof = build(false), opened = build(true);
  const setup = new CommandBatch();
  if (planet) {
    setup.setPlanet({centre:[0,-R,0],radius:R,g0:9.81});
    setup.setPlanetGround(0.8);
  } else setup.setTerrain(2,2,-60,-60,120,0.8);
  const car = rover({length:2,width:1.2,height:0.5,x:-22,z:0,axleHeight:0.452,chassisMass:340,stub:0.3,
    wheel:{rimNodes:24,radius:0.4,material:'steel',memberArea:2e-4,mass:30,nodeRadius:0.05}});
  compileRover(setup,car);
  for (const {hinge} of car.wheels) setup.addWheel(hinge[3],hinge[4],0.45,0.12,0.012);
  assert.equal(world.apply(setup).rejected,0);
  const motor = new CommandBatch();
  driveRover(motor,car,7/0.45,150);
  world.setTerrainMesh(roof);
  const view = new Mesh(createTerrainVolumeGeometry(roof));
  const ground = y=>core.groundSample(world.host,0,y,0).height;
  const hit = (y,dy)=>new Raycaster(new Vector3(0,y,0),new Vector3(0,dy,0)).intersectObject(view)[0]?.point.y;
  const floor = ground(1), top = ground(10), ceiling = hit(1,1);
  assert.ok(Math.abs(floor-hit(1,-1))<1e-5 && Math.abs(top-hit(10,-1))<1e-5);
  assert.ok(floor<0.2 && ceiling>5 && ceiling<top);
  let ticket, pending, waiting = 0, swapped = false, under = 0, x;
  for (let i=0;i<710;i++) {
    if (i===60) assert.equal(world.apply(motor).rejected,0);
    world.step();
    if (swapped) replay.step();
    const p = world.positions(), center = k=>(p[k]+p[k+3]+p[k+6]+p[k+9])/4;
    x = center(0);
    if (Math.abs(x)<4) {
      under++;
      assert.ok(center(1)>-0.5 && center(1)<1.2);
      if (!pending) {
        ticket = world.prepareTerrainMesh(opened);
        pending = createTerrainVolumeGeometry(opened);
      }
      if (!swapped) {
        waiting++;
        assert.equal(ground(10),top);
        assert.equal(hit(1,1),ceiling);
        if (x>=-0.5) {
          world.activateTerrainMesh(ticket);
          view.geometry.dispose();
          view.geometry = pending;
          assert.equal(hit(1,1),undefined);
          assert.ok(Math.abs(ground(10)-floor)<1e-5 && Math.abs(hit(10,-1)-floor)<1e-5);
          core.loadWorld(replay.host,core.saveWorld(world.host));
          swapped = true;
        }
      }
    }
    if (swapped && i%30===0) assert.equal(replay.stateHash,world.stateHash);
  }
  assert.ok(swapped && waiting>10 && under>30 && x>20);
  assert.equal(replay.stateHash,world.stateHash);
  console.log({planet,waiting,under,x,floor,ceiling,top,hash:String(world.stateHash),faces:[roof,opened].map(m=>m.indices.length/3)});
  view.geometry.dispose();
  view.material.dispose();
  world.free();
  replay.free();
}
drive(false);
drive(true);
