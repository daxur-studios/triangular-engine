import { PerspectiveCamera, Vector3 } from 'three';
import { Subject } from 'rxjs';
import type { EngineService } from 'triangular-engine';
import type { TestContext } from 'triangular-engine/testing';
import { flightSuites, flightZoom, measureFlight } from './inhabited-tests';
import { finishWorld, sampleFaces } from './world-bake';
import { cellPlanetFor, runBake, shapeEarthTerrain, type BakedHeights, type Vec3 } from 'triangular-engine/lod-surface/core';
import { coverage, lane, miniatureScale, valleySite, village } from './valley-layout';
import { crossings, deckPoint, localRiver, span } from './crossings';
import { position, settle, settlements, woodland } from './settlements';
import { approaches, highways, roadReserve } from './highways';
import { readPlanet, savePlanet, worldKey } from './planet-cache';
import { networkStats, packMap, unpackMap } from './settled-world';
import { RADIUS } from './inlet';
import { Valley } from './valley';
import { ValleyFloor } from './valley-floor';

describe('First valley', () => {
  const sun: Vec3 = [-0.6,-0.48,0.64];
  it('assembles unordered face jobs exactly like the original globe, including shared edges', () => {
    const layout = {kind:'sphere',sizeM:RADIUS,warp:'equal-angle',k:5} as const;
    const planet = {...cellPlanetFor(RADIUS),cellCount:80,seed:17};
    const expected = runBake('cell-planet',layout,planet);
    const parts = [4,0,2].map(first=>sampleFaces({layout,planet,first,count:2}));
    const job = {layout,parts,seed:17,sun,count:0,density:0};
    expect(()=>finishWorld({...job,parts:parts.slice(1)})).toThrow();
    const rebuilt = finishWorld(job);
    const reference = shapeEarthTerrain(expected.baked);
    expect(rebuilt.baked.texels).toEqual(reference.terrain.texels);
    expect(rebuilt.baked.pyramid).toEqual(reference.terrain.pyramid);
    expect(rebuilt.rivers).toEqual(reference.rivers);
    expect(rebuilt.probes).toEqual(expected.probes);
  });

  it('compares identical zooms on both selectors and releases listeners after cancellation', async () => {
    const [tree,rings] = flightSuites(17)[0].scenarios;
    expect({...tree.settings,rings:true}).toEqual(rings.settings);
    expect([0,180,360,540,720].map(flightZoom)).toEqual([1,0,1,0,1]);
    const tick$ = new Subject<number>(), renderComplete$ = new Subject<{renderedAt:number}>();
    const stop = jasmine.createSpy().and.returnValue({gpuSamples:0,invalidReasons:[]});
    const engine = {tick$,renderComplete$,fpsController:{frameSampler:{start:()=>{},stop}}} as unknown as EngineService;
    const host = {engine,seek:()=>{},visible:()=>true,selection:()=>0.3,error:()=>'',timingError:()=>''};
    const controller = new AbortController();
    const context = {signal:controller.signal,wait:async()=>{
      controller.abort();
      controller.signal.throwIfAborted();
    }} as unknown as TestContext;
    await expectAsync(measureFlight(host,720,context)).toBeRejected();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(tick$.observed || renderComplete$.observed).toBeFalse();
  });

  it('sits two towns on dry banks and keeps both approaches clear',()=>{
    const river = (x:number,z:number)=>Number(Math.abs(x-Math.sin(z/10))<3);
    for (const seed of [3,17,42]) {
      const plot = settle(river,()=>240,seed)!;
      expect(plot.features.filter(f=>f.kind==='hall').length).toBe(2);
      expect(plot.features.filter(f=>f.kind==='house').length).toBeGreaterThanOrEqual(4);
      expect(plot.features).toEqual(settle(river,()=>240,seed)!.features);
      const deck = plot.features[0];
      const road = plot.roads[0];
      expect(road[4]).toEqual(deckPoint(deck,-deck.width/2));
      expect(road[5]).toEqual(deckPoint(deck,deck.width/2));
      expect(plot.features.slice(1).every(f=>river(f.x,f.z)===0)).toBeTrue();
      expect(settle(river,x=>x>35?-100:200,seed)).toBeUndefined();
      // A tributary intersects only the edge of the approach.
      expect(settle((x,z)=>x>15 && x<17 && z>2.5?1:river(x,z),()=>240,seed)).toBeUndefined();
    }
  });

  it('projects the town and road onto the sphere and samples elevation at each lot',()=>{
    const height = (x:number,z:number)=>150+x-z;
    const region = {...settle(x=>Number(Math.abs(x)<3),height,17)!,height,
      origin:new Vector3(0,0,RADIUS),east:new Vector3(1,0,0),south:new Vector3(0,-1,0)};
    const p = position(region,73,18);
    expect(p.length()).toBeCloseTo(RADIUS+205);
    expect(p.x/p.z*RADIUS/miniatureScale).toBeCloseTo(73);
    expect(-p.y/p.z*RADIUS/miniatureScale).toBeCloseTo(18);
  });

  it('keeps the sparse forest inside the full forest and refuses a submerged world',()=>{
    const side=17, texels=new Float32Array(6*side*side).fill(200);
    const baked={side,texels,layout:{kind:'sphere',sizeM:RADIUS,warp:'equal-angle',k:4}} as BakedHeights;
    const river=new Uint8Array(texels.length);
    const ids=new Set<string>();
    woodland(baked,river,42,[],0.02,(_,f)=>ids.add(f.id));
    expect(ids.size).toBeGreaterThan(100);
    woodland(baked,river,42,[],1,(_,f)=>ids.delete(f.id));
    expect(ids.size).toBe(0);
    texels.fill(-30);
    river.fill(255);
    expect(settlements(baked,river,3,new Vector3(...sun),12)).toEqual([]);
    woodland(baked,river,42,[],1,(_,f)=>ids.add(f.id));
    expect(ids.size).toBe(0);
  });

  it('grows different streets and landmarks without overlapping lots',()=>{
    const landmarks=new Set<string>(), sizes=new Set<number>();
    for (let seed=1;seed<=24;seed++) {
      const town=settle(x=>Number(Math.abs(x)<3),()=>200,seed)!;
      const lots=town.features.slice(1);
      sizes.add(lots.length);
      lots.forEach((f,i)=>{
        if (f.landmark) landmarks.add(f.landmark);
        expect(lots.slice(i+1).every(g=>Math.abs(f.x-g.x)>(f.width+g.width)/2 ||
          Math.abs(f.z-g.z)>(f.depth+g.depth)/2)).toBeTrue();
      });
    }
    expect(landmarks.size).toBe(3);
    expect(sizes.size).toBeGreaterThan(3);
  });

  function plain(x:number) {
    const up=new Vector3(x*miniatureScale,0,RADIUS).normalize();
    const south=new Vector3(0,-1,0);
    return {origin:up.clone().multiplyScalar(RADIUS),east:up.clone().cross(south),south,
      height:()=>200,river:(_x:number,_z:number)=>0,features:[],fields:[],
      roads:[[],[[0,-12],[0,12]]] as [number,number][][]};
  }

  it('routes around a wetland, leaves a gap across open water and clears the forest',()=>{
    const sites=[plain(235),plain(0)];
    sites[1].river=(x,z)=>Number(Math.abs(x-110)<32 && Math.abs(z)<40);
    const roads=highways(sites);
    expect(roads.length).toBe(1);
    expect(roads).toEqual(highways(sites));
    const line=approaches(sites[1],roads)[0];
    expect(line.some(p=>Math.abs(p[1])>42)).toBeTrue();
    expect(Math.abs(line[0][1])).toBeCloseTo(12);
    expect(Math.abs(approaches(sites[0],roads)[0].at(-1)![1])).toBeCloseTo(12);
    const reserved=roadReserve(roads);
    expect(roads[0].line.every(p=>reserved(p))).toBeTrue();
    expect(reserved(plain(110).origin)).toBeFalse();
    sites[1].river=x=>Number(Math.abs(x-110)<32);
    expect(highways(sites)).toEqual([]);
  });

  it('counts transitive links and leaves islands out of the regional total',()=>{
    const sites=[plain(0),plain(220),plain(440),plain(-800)];
    const roads=highways(sites);
    expect(networkStats({sites,roads})).toEqual({links:2,linkedTowns:6,largest:6});
  });

  it('reconstructs typed terrain samplers, road points and trees from plain storage',()=>{
    const side=17, texels=new Float32Array(6*side*side).fill(200);
    const baked={side,texels,layout:{kind:'sphere',sizeM:RADIUS,warp:'equal-angle',k:4}} as BakedHeights;
    const sites=[plain(0),plain(230)], roads=highways(sites);
    const trees=[{p:plain(40).origin,tree:{kind:'pine' as const,x:0,z:0,id:'tree-87',width:10,depth:10,
      height:10*1.76,tone:0.77,band:2}}];
    const packed=packMap({sites,roads,trees});
    const restored=unpackMap(baked,new Uint8Array(texels.length),structuredClone(packed));
    expect(restored.trees).toEqual(trees);
    expect(restored.roads).toEqual(roads);
    expect(restored.sites[0].height(1,1)).toBeCloseTo(200);
    expect(restored.sites[0].river(1,1)).toBe(0);
    expect(packMap(restored)).toEqual(packed);
  });

  it('separates generator settings and caps the browser cache at three worlds',async()=>{
    const side=5, texels=new Float32Array(6*side*side).fill(190);
    const baked={side,faces:6,texels,layout:{kind:'sphere',sizeM:RADIUS,warp:'equal-angle',k:2}} as BakedHeights;
    const key=(seed:number,density=1)=>worldKey(['cell-planet',baked.layout],seed,sun,48,density);
    const terrain={baked,roundTripMs:0,probes:{face:[],u:[],v:[],direct:[]}};
    const map={sites:[plain(0)],trees:[],roads:[]};
    // ChromeHeadless runs in its own fresh Karma origin.
    for (const seed of [1,2,3,4]) {
      const size=await savePlanet(key(seed),terrain,new Uint8Array(texels.length),map);
      expect(size).toBe(texels.byteLength+texels.length);
    }
    expect(await readPlanet(key(1))).toBeUndefined();
    expect(await readPlanet(key(2,0.5))).toBeUndefined();
    for (const seed of [2,3,4]) {
      const stored=await readPlanet(key(seed));
      expect(stored!.map.sites[0].height(0,0)).toBeCloseTo(190);
      expect(stored!.terrain.baked.pyramid.cells).toBe(4);
    }
  });

  it('selects repeatable dry ground and refuses flooded sites', () => {
    const side = 33;
    const texels = new Float32Array(6*side*side).fill(150);
    const rivers = new Uint8Array(texels.length);
    const world = { side,texels,layout: { sizeM: 600000, kind: 'sphere', warp: 'equal-angle', k: 5 } } as BakedHeights;
    const site = valleySite(world,rivers,sun);
    expect(site).toBeDefined();
    expect(valleySite(world,rivers,sun)).toEqual(site);
    rivers.fill(255);
    expect(valleySite(world,rivers,sun)).toBeUndefined();
    rivers.fill(0);
    texels.fill(-1);
    expect(valleySite(world,rivers,sun)).toBeUndefined();
  });

  it('samples the river atlas on the same tangent axes as the models', () => {
    const side = 5;
    const baked = { side,layout:{kind:'sphere',sizeM:600000,warp:'equal-angle',k:2} } as BakedHeights;
    const water = new Uint8Array(6*side*side);
    const center = (4*side+2)*side+2; // +Z face
    water[center] = 255;
    water[center+1] = 51;
    const sample = localRiver(baked,water,new Vector3(0,0,600000),
      new Vector3(1,0,0),new Vector3(0,-1,0));
    expect(sample(0,0)).toBe(1);
    const halfTexel = 600000*Math.tan(Math.PI/16)/miniatureScale;
    expect(sample(halfTexel,0)).toBeCloseTo(0.6);
    expect(sample(0,halfTexel)).toBeCloseTo(0.5);
  });

  it('sizes a deck for both edges and rejects dry or unbounded crossings', () => {
    const river = (x:number,z:number) => Number(Math.abs(x-z)<3);
    const f = span(river,'ford',0,0,0)!;
    expect(f.width).toBeGreaterThan(18);
    for (const side of [-1,1]) for (let j=-4;j<=4;j++) {
      expect(river(...deckPoint(f,side*(f.width/2-3),j))).toBe(0);
    }
    expect(span(()=>0,'dry',0,0,0)).toBeUndefined();
    expect(span(()=>1,'flood',0,0,0)).toBeUndefined();
  });

  it('keeps both halls connected, roots dry and deck endpoints on the road', () => {
    const river = (x:number,z:number) =>
      Number(Math.abs(x+15)<5 || Math.abs(x-56)<2 || (z>48 && z<55));
    const district = crossings(3,river);
    const {features,roads} = district;
    expect(features).toEqual(crossings(3,river).features);
    expect(new Set(features.map(f=>f.id)).size).toBe(features.length);
    const decks = features.filter(f=>f.kind==='bridge');
    expect(decks.length).toBe(2);
    expect(decks[0].width).toBeGreaterThan(decks[1].width);
    for (const deck of decks) {
      const entry = deckPoint(deck,-deck.width/2);
      const i = roads[0].findIndex(([x,z])=>x===entry[0] && z===entry[1]);
      expect(i).toBeGreaterThan(0);
      expect(roads[0][i+1]).toEqual(deckPoint(deck,deck.width/2));
    }
    const halls = features.filter(f=>f.kind==='hall');
    expect(halls.length).toBe(2);
    expect(roads[0][0]).toEqual([halls[0].streetX!,halls[0].z]);
    expect(roads[0].at(-1)).toEqual([halls[1].streetX!,halls[1].z]);
    for (const f of features) {
      if (f.kind!=='bridge') expect(river(f.x,f.z)).withContext(f.id).toBe(0);
      expect(Math.hypot(f.x,f.z)+Math.hypot(f.width,f.depth)/2).toBeLessThan(118);
    }
  });

  it('keeps a clear street, unique identities and a bounded footprint', () => {
    const features = village(3);
    expect(features).toEqual(village(3));
    expect(new Set(features.map(f => f.id)).size).toBe(features.length);
    expect(features.filter(f => f.kind === 'hall').length).toBe(1);
    expect(features.filter(f => f.kind === 'house').length).toBeGreaterThan(8);
    expect(features.some(f => f.kind === 'pine')).toBeTrue();
    for (const f of features) {
      expect(Math.hypot(f.x,f.z)+Math.hypot(f.width,f.depth)/2).toBeLessThan(118);
      if (f.kind !== 'rock') expect(Math.abs(f.x-lane(f.z))-f.width/2).toBeGreaterThan(2.8);
    }
  });

  it('leaves a clear road, fields and sight lines around the oversized landmark', () => {
    for (const seed of [3,17,42]) {
      const features = village(seed,true);
      expect(features).toEqual(village(seed,true));
      expect(new Set(features.map(f=>f.id)).size).toBe(features.length);
      const buildings = features.filter(f=>f.modelScale);
      const hall = buildings.find(f=>f.kind==='hall')!;
      expect(hall.depth*miniatureScale).toBeGreaterThan(20000);
      expect(buildings.length).toBe(10);
      for (const f of features) {
        expect(Math.hypot(f.x,f.z)+Math.hypot(f.width,f.depth)/2).toBeLessThan(118);
        if (f.kind==='rock') continue;
        for (let dz=-f.depth/2;dz<=f.depth/2;dz++) {
          expect(Math.abs(f.x-lane(f.z+dz))-f.width/2).toBeGreaterThan(4);
        }
        for (const home of buildings) {
          if (home===f) continue;
          expect(Math.abs(home.x-f.x)>(home.width+f.width)/2 ||
            Math.abs(home.z-f.z)>(home.depth+f.depth)/2).withContext(home.id+' '+f.id).toBeTrue();
        }
      }
    }
  });

  it('matches miniature placement, surface paint and detail thresholds at globe scale', () => {
    const floor = new ValleyFloor(true);
    const site = new Valley({ direction:[0,0,1], heightM:180, radiusM:118*miniatureScale,
      shoulderM:32*miniatureScale },3,sun,floor,true);
    try {
      const camera = new PerspectiveCamera(44,1,1,6000000);
      const at = (distance:number) => {
        camera.position.copy(site.position).add(new Vector3(0,0,distance));
        site.update(camera,720,'Auto');
      };
      at(1440000);
      expect(site.scale.x).toBe(miniatureScale);
      expect(floor.origin.value.equals(site.position)).toBeTrue();
      expect(site.bands[5].opacity.value).toBe(1);
      expect(site.bands[0].group.visible).toBeFalse();
      expect(floor.marks[2].strength.value).toBe(1);
      const far = site.instances;
      at(90*miniatureScale);
      expect(site.instances).toBeGreaterThan(far);
      expect(site.bands[3].opacity.value).toBe(1);
      at(1440000);
      expect(site.instances).toBe(far);
    } finally {
      site.release();
      floor.dispose();
    }
  });

  it('retires the pebbles first and follows drawing resolution in both directions', () => {
    expect(coverage(0.22,80,1000)).toBe(0);
    expect(coverage(2,80,1000)).toBe(1);
    expect(coverage(8,1200,1000)).toBeGreaterThan(0);
    expect(coverage(8,1200,1000)).toBeLessThan(1);
    expect(coverage(8,1200,1000)).toEqual(coverage(8,2400,2000));
    expect(coverage(21,1200,1000)).toBe(1);
    expect(coverage(21,6000,1000)).toBe(0);
  });

  it('shares anchors, hands over coverage and releases the batches', () => {
    const floor = new ValleyFloor();
    const site = new Valley({ direction: [0,0,1], heightM: 150, radiusM:118, shoulderM:100 },3,sun,floor);
    try {
      const camera = new PerspectiveCamera(53.13,1,1,100000);
      camera.position.copy(site.position).add(new Vector3(0,0,1200));
      site.update(camera,1000,'Auto');
      const amount = site.bands[3].opacity.value;
      expect(amount).toBeGreaterThan(0);
      expect(amount+floor.marks[3].strength.value).toBeCloseTo(1);
      expect(floor.east.value.distanceTo(new Vector3(1,0,0).applyQuaternion(site.quaternion))).toBeLessThan(1e-6);
      const active = site.instances;
      site.update(camera,1000,'Paint');
      expect(site.instances).toBe(0);
      expect(floor.marks[3].strength.value).toBe(1);
      site.update(camera,1000,'Meshes');
      expect(site.instances).toBeGreaterThan(active);
      expect(floor.marks[3].strength.value).toBe(0);
      site.update(camera,1000,'Terrain');
      expect(site.instances).toBe(0);
      expect(floor.base.strength.value).toBe(0);
      site.update(camera,1000,'Auto');
      expect(site.bands[3].opacity.value).toBe(amount);
    } finally {
      site.release();
      floor.dispose();
    }
  });
});
