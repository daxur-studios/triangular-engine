import { buildPyramid, type BakeClient, type Vec3 } from 'triangular-engine/lod-surface/core';
import { packMap, unpackMap, type SettlementMap } from './settled-world';

type Terrain = Awaited<ReturnType<BakeClient>>;
type Entry = ReturnType<typeof snapshot>;
const storeName = 'planets';

// Bump when terrain shaping, town siting, routes or forest rules change.
export function worldKey(args:Parameters<BakeClient>,seed:number,sun:Vec3,count:number,density:number) {
  return JSON.stringify(['river-network-v2',args,seed,sun,count,density]);
}

function snapshot(terrain:Terrain,rivers:Uint8Array,map:SettlementMap) {
  const {pyramid,...baked}=terrain.baked;
  return {baked,probes:terrain.probes,rivers,map:packMap(map),saved:Date.now()};
}

async function transact<T>(mode:IDBTransactionMode,action:(store:IDBObjectStore)=>()=>T):Promise<T> {
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('planet-showcase',1);
    req.onupgradeneeded=()=>req.result.createObjectStore(storeName).createIndex('saved','saved');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Planet store blocked'));
    req.onsuccess=()=>resolve(req.result);
  });
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(storeName,mode);
      tx.onabort=()=>reject(tx.error);
      const read=action(tx.objectStore(storeName));
      tx.oncomplete=()=>resolve(read());
    });
  } finally { db.close(); }
}

export async function savePlanet(key:string,terrain:Terrain,rivers:Uint8Array,map:SettlementMap) {
  try {
    const data=snapshot(terrain,rivers,map);
    await transact('readwrite',store=>{
      store.put(data,key);
      // Evict in the same transaction. A failed write preserves the previous seeds.
      const keys=store.index('saved').getAllKeys();
      keys.onsuccess=()=>{
        for (const id of keys.result.slice(0,-3)) store.delete(id);
      };
      return ()=>true;
    });
    return data.baked.texels.byteLength+rivers.byteLength+data.map.forest.byteLength;
  } catch { return 0; } // Private browsing or insufficient space. The live world is valid.
}

export async function readPlanet(key:string) {
  const start=performance.now();
  try {
    const entry=await transact('readonly',store=>{
      const req=store.get(key);
      return ()=>req.result as Entry|undefined;
    });
    if (!entry) return;
    const {baked:raw,probes,rivers}=entry;
    const {side,faces,layout,texels}=raw;
    if (faces!==6 || side!==2**layout.k+1 || !(texels instanceof Float32Array) ||
        texels.length!==side*side*faces || !(rivers instanceof Uint8Array) || rivers.length!==texels.length ||
        !(entry.map.forest instanceof Float64Array) || entry.map.forest.length%7) return;
    // Reconstruct the much larger min/max hierarchy instead of reading it from disk.
    const began=performance.now();
    const pyramid=buildPyramid(texels,layout.k,faces);
    const baked={...raw,pyramid,pyramidMs:performance.now()-began,bakeMsPerFace:Array(faces).fill(0)};
    const map=unpackMap(baked,rivers,entry.map);
    return {terrain:{baked,probes,roundTripMs:performance.now()-start},rivers,map};
  } catch { return; }
}
