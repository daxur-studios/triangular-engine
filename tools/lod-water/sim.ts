// Optional adapter for a compatible local simulation checkout, resolved when the page is built. See build.mjs.
import { Core } from '@sim/core.ts';
import { World } from '@sim/world.ts';
import { CommandBatch, NO_SEGMENT, SEG_NEVER_LIVE } from '@sim/commands.ts';
import { FLOW_CELLS as N, FLOW_HZ, FlowObstacles, FlowWater, type FlowObstacle } from '@sim/flow-water.ts';
import type { RiverSim, RiverSimFactory } from './river';

const HALF = 0.45;
const NODE_KG = 32;
const DT = 1 / 60;

export async function connect(core: Uint8Array<ArrayBuffer>, flowing: Uint8Array<ArrayBuffer>): Promise<RiverSimFactory> {
  const engine = await Core.load(core);
  const module = await WebAssembly.compile(flowing);
  return (bed, spring, rate): RiverSim => {
    const river = new FlowWater(module, bed, { seaLevel: 0 });
    // The sea starts full. Hollows inland start dry.
    for (let c = 0; c < N * N; c++) if (bed[c] < 0 && c % N > 80) river.depth[c] = -bed[c];
    river.addSource(spring, rate);
    const obstacles = new FlowObstacles(river);
    let posts: FlowObstacle[] = [];
    const velocityX = new Float32Array(N * N);
    const velocityZ = new Float32Array(N * N);
    const currents = () => {
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const s = river.sample(i, j);
          velocityX[i + j * N] = s.vx;
          velocityZ[i + j * N] = s.vz;
        }
      }
    };

    const world = new World(engine);
    const batch = new CommandBatch();
    const apply = () => {
      if (world.apply(batch).rejected) throw Error('The simulation rejected a command');
      batch.clear();
    };
    let count = 0;
    let steps = 0;
    let flowed = false;
    let p = new Float64Array(0);
    let last = p;
    let levels: number[] = [];
    const rested: number[] = [];
    const splashes: [number, number, number, number][] = [];
    const ground = (x: number, z: number) => {
      const i = Math.min(N - 2, Math.max(0, x - 0.5));
      const j = Math.min(N - 2, Math.max(0, z - 0.5));
      const [a, b] = [Math.floor(i), Math.floor(j)];
      const [fx, fz] = [i - a, j - b];
      const c = a + b * N;
      const low = bed[c] + (bed[c + 1] - bed[c]) * fx;
      const high = bed[c + N] + (bed[c + N + 1] - bed[c + N]) * fx;
      return low + (high - low) * fz;
    };

    return {
      bed: river.bed, depth: river.depth, velocityX, velocityZ, splashes,
      get flowed() { return flowed; },
      crates: () => p,
      balance: () => ({ supplied: river.supplied, toSea: -river.fromSea, volume: river.volume() }),
      block(list) { posts = list.map(([x, z, radius, top]) => ({ x, z, radius, top })); },
      settle(seconds, onTick) {
        const ticks = seconds * FLOW_HZ;
        for (let t = 0; t < ticks; t++) {
          river.tick();
          if (t < ticks - 40 * FLOW_HZ) continue;
          currents();
          onTick();
        }
      },
      drop(x, y, z) {
        batch.addSegment(NO_SEGMENT, SEG_NEVER_LIVE, 0, 0);
        // A turn about the vertical and a lean, so it lands on an edge.
        const [c, s] = [Math.cos(count * 1.7), Math.sin(count * 1.7)];
        for (let k = 0; k < 8; k++) {
          const [a, b, d] = [k & 1 ? HALF : -HALF, k & 2 ? HALF : -HALF, k & 4 ? HALF : -HALF];
          const [lean, up] = [a * 0.94 - b * 0.34, a * 0.34 + b * 0.94];
          batch.addNode(x + lean * c - d * s, y + up, z + lean * s + d * c, 1 / NODE_KG, 0.08);
          batch.setNodeSegment(count * 8 + k, count);
        }
        batch.makeRigid(count);
        apply();
        count++;
        rested.push(0);
        p = Float64Array.from(world.positions());
        last = Float64Array.from([...last, ...p.subarray(last.length)]);
        levels = [];
      },
      step(at) {
        splashes.length = 0;
        flowed = ++steps % 2 === 0;
        const next: number[] = [];
        for (let i = 0; i < count * 8; i++) {
          const k = 3 * i;
          const [x, y, z] = [p[k], p[k + 1], p[k + 2]];
          const [vx, vy, vz] = [(x - last[k]) / DT, (y - last[k + 1]) / DT, (z - last[k + 2]) / DT];
          const water = at(x, z);
          next.push(water.height);
          const rise = levels.length > i ? (water.height - levels[i]) / DT : 0;
          // Each corner stands for an eighth of the crate.
          const under = Math.min(1, Math.max(0, (water.height - y) / HALF + 0.5));
          let [fx, fy, fz] = [0, 1025 * 9.81 * HALF ** 3 * under, 0];
          if (under > 0) {
            const [rx, ry, rz] = [vx - water.vx, vy - Math.max(-3, Math.min(3, rise)), vz - water.vz];
            const drag = under * (45 + 70 * Math.min(8, Math.hypot(rx, ry, rz)));
            fx -= drag * rx;
            fy -= drag * ry;
            fz -= drag * rz;
          }
          const floor = ground(x, z);
          if (y < floor + 0.06) {
            const [gx, gz] = [ground(x + 0.3, z) - ground(x - 0.3, z), ground(x, z + 0.3) - ground(x, z - 0.3)].map((g) => -g / 0.6);
            const size = Math.hypot(gx, 1, gz);
            const into = (vx * gx + vy + vz * gz) / size;
            const push = Math.max(0, Math.min(6000, (5200 * (floor + 0.06 - y)) / size - 210 * into));
            const slide = Math.hypot(vx, vy, vz) + 0.05;
            fx += push * (gx / size - (0.3 * vx) / slide);
            fy += push / size;
            fz += push * (gz / size - (0.3 * vz) / slide);
          }
          batch.addForce(i, fx, fy, fz);
          const c = i >> 3;
          const before = last[k + 1] - (levels.length > i ? levels[i] : water.height);
          const speed = Math.hypot(vx - water.vx, vy - rise, vz - water.vz);
          if (before > 0 && y <= water.height && vy - rise < -1.6 && steps > rested[c]) {
            rested[c] = steps + 24;
            splashes.push([x, water.height, z, speed]);
            // The crate pushes water aside: the same volume, moved from the middle to a ring.
            const [ci, cj] = [Math.floor(x), Math.floor(z)];
            if (ci > 3 && cj > 3 && ci < N - 4 && cj < N - 4) {
              const middle = ci + cj * N;
              const taken = Math.min(0.5 * river.depth[middle], 0.05 * speed);
              river.depth[middle] -= taken;
              for (const o of [-1, 1, -N, N]) river.depth[middle + o] += taken / 4;
            }
          }
        }
        levels = next;
        if (count) {
          apply();
          last = Float64Array.from(p);
          world.step();
          p = Float64Array.from(world.positions());
        }
        if (flowed) {
          obstacles.update(posts);
          river.tick();
          currents();
        }
      },
    };
  };
}
