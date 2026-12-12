import type { TownFloor } from './town-floor';
import { east, green, inCorridor, westBank } from './corridor';
import { BoxGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { BakedHeights } from 'triangular-engine/lod-surface/core';
import { height } from './forest';
import { RADIUS } from './inlet';

const west = 8000, spacing = 1400, quay = 5660;
const streets = Array.from({ length: 8 }, (_, i) => west + spacing * i);
const rows = [0, 1040, 2180, 3320, 4460, 5600, 6740];
const bend = (x: number) => 190 * Math.sin((x - west) / 2100) + 0.000018 * (x - 12000) ** 2;
const lane = (y: number) => streets[4] + 920 * (1 - Math.cos((y - 12400) / 1480));
const blocks = (i: number) => [3, 4, 5, 6, 6, 5, 4][i];

export function inTown(x: number, y: number): boolean {
  if (inCorridor(x,y)) return true;
  if (y > 12000 && y < 18700 && (Math.abs(x - lane(y)) < 320 || (y > 14100 && x > 10900 && x < 17900))) return true;
  const i = Math.max(0, Math.min(6, Math.floor((x - west) / spacing)));
  const top = Math.max(blocks(i), blocks(Math.max(0, i - 1)), blocks(Math.min(6, i + 1)));
  return x > west - 330 && x < streets[7] + 330 && y > quay - 380 && y < quay + bend(x) + rows[top] + 320;
}

type Part = { matrix: Matrix4; colour: Color };

/** An authored waterfront with repeatable parcels in the bay's projected metre coordinates. */
export class Harbour extends Group {
  private readonly material = new MeshStandardMaterial({ roughness: 0.86 });
  private readonly detail: InstancedMesh;
  private readonly centre: Vector3;

  constructor(baked: BakedHeights, floor: TownFloor) {
    super();
    floor.data.fill(0);
    const main: Part[] = [], trim: Part[] = [], round: Part[] = [];
    const pose = new Object3D();
    const z = new Vector3(0, 0, 1);
    const surface = (x: number, y: number) => {
      const up = new Vector3(x, y, Math.sqrt(RADIUS ** 2 - x*x - y*y)).normalize();
      return up.multiplyScalar(RADIUS + height(baked, up));
    };
    const part = (list: Part[], base: Vector3, w: number, d: number, h: number, lift: number, colour: number, angle = 0) => {
      const up = base.clone().normalize();
      // Only foundations touch land. Skip elevated trim, bridge hardware and piers.
      if (lift <= h/2 && lift >= -40 && w >= 200 && base.length() > RADIUS + 1) {
        floor.stamp(base, w, d, angle, base.x < 0 ? 175 : 235, 175, true, list === round);
      }
      pose.position.copy(base).addScaledVector(up, lift);
      pose.quaternion.setFromUnitVectors(z, up);
      pose.rotateZ(angle);
      if (list === round) {
        pose.rotateX(Math.PI / 2);
        pose.scale.set(w, h, d);
      } else pose.scale.set(w, d, h);
      pose.updateMatrix();
      list.push({ matrix: pose.matrix.clone(), colour: new Color(colour) });
    };
    const plot = (x: number, offset: number) => surface(x, quay + bend(x) + offset);
    this.centre = plot(13000, 2300);
    // Fit short road sections to the slope, with overlapping ends at intersections.
    const road = (a: Vector3, b: Vector3, width: number, tint = 0x555451, target = main, shoulder = 242) => {
      const axis = b.clone().sub(a).normalize();
      const side = a.clone().cross(axis).normalize();
      const normal = axis.clone().cross(side);
      const centre = a.clone().lerp(b, 0.5);
      if (shoulder > 0) {
        floor.stamp(centre, a.distanceTo(b), width + 70, Math.atan2(axis.y, axis.x), shoulder, 80);
      }
      const matrix = new Matrix4().makeBasis(axis, side, normal)
        .scale(new Vector3(a.distanceTo(b) + 15, width, 28)).setPosition(centre.addScaledVector(normal, -4));
      target.push({ matrix, colour: new Color(tint) });
    };
    const start = quay + bend(streets[4]) + rows[6];
    for (let y = start; y < 18500; y += 150) {
      road(surface(lane(y), y), surface(lane(Math.min(18500,y+150)), Math.min(18500,y+150)), 83);
    }
    // Narrow planted strips follow the grade on either side of the winding lane.
    for (const [x, y, tint] of [[11300,14500,0xaca149],[11300,16200,0x819047],[13200,16100,0xba873b],[15900,14800,0xb7a54e]]) {
      for (let i = 0; i < 13; i++) for (let j = 0; j < 8; j++) {
        const u = x+i*113, v = y+j*178;
        road(surface(u,v), surface(u,v+178), 103, tint, main, 0);
      }
      const barn = surface(x+420,y-200);
      part(main,barn,520,250,190,45,0xe1c698);
      part(main,barn,550,280,48,153,0x963c27);
    }
    // Keep planting independent of the parcel seed so new trees never reshuffle houses.
    const crowns: Part[] = [];
    let gardenSeed = 43;
    const garden = () => (gardenSeed = (Math.imul(gardenSeed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const plant = (base: Vector3) => {
      const size = 105 + garden()*85;
      const tint = [0x427437, 0x78963f, 0x226445, 0xa6b94a, 0x558332][Math.floor(garden()*5)];
      part(trim, base, 28, 28, 130, 24, 0x654833);
      part(crowns, base, size, size, size*(1+garden()*0.55), size*0.78, tint, garden()*Math.PI);
      floor.stamp(base, size*0.64, size*0.64, 0, 0, 95, true, true);
    };
    let seed = 97;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    streets.forEach((x, i) => {
      const end = rows[Math.max(blocks(i) || 0, blocks(i - 1) || 0)];
      for (let t = 0; t < end; t += 180) road(plot(x,t), plot(x, Math.min(end,t+180)), 88);
      if (i === 7) return;
      for (let j = 0; j <= blocks(i); j++) {
        const y = rows[j];
        for (let k = 0; k < spacing; k += 175) road(plot(x+k,y), plot(x+k+175,y), j ? 90 : 145);
        if (j === blocks(i)) break;
        // A promenade with a cross path and two smaller neighbourhood greens.
        if ((i === 3 && j === 0) || (i === 1 && j === 2) || (i === 5 && j === 3)) {
          const mid = (rows[j+1]-y)/2;
          for (let t = 0; t < spacing; t += 175) {
            road(plot(x+t,y+mid), plot(x+t+175,y+mid), 53, 0xc9b890, main, 95);
          }
          road(plot(x+700,y), plot(x+700,rows[j+1]), 62, 0xc9b890, main, 95);
          for (const dx of [190,390,535,865,1010,1210]) for (const side of [-1,1]) {
            plant(plot(x+dx, y+mid+side*(180+garden()*140)));
          }
          continue;
        }
        const slope = Math.atan2(bend(x+spacing)-bend(x), spacing);
        floor.stamp(plot(x+spacing/2, (y+rows[j+1])/2), spacing-60, rows[j+1]-y-60, slope,
          j === 0 ? 225 + (i%3)*15 : Math.max(12, 175 - j*37 + (i%3)*12), 80);
        if (!j) {
          const length = [1050, 1840, 0, 1220, 0, 1730, 1370][i];
          if (length) {
            const pier = surface(x+700, quay + bend(x+700) - length/2 + 50).setLength(RADIUS);
            part(main, pier, 320, length, 145, -23, 0x95795e);
            if (i === 1 || i === 5) {
              part(main, pier, 105, 105, 575, 320, 0xd88329);
              part(main, pier, 840, 77, 69, 594, 0xffac37);
              part(trim, pier, 158, 150, 120, 480, 0x314456);
            }
          }
          if (i === 0 || i === 5) {
            for (const dx of [315,700,1085]) for (const dy of [316,716]) {
              const tank = plot(x+dx,dy);
              part(round,tank,350,350,340,130,0xc7cbc3);
              part(round,tank,365,365,48,288,0x507078);
            }
            continue;
          }

          for (let k = 0; k < 3; k++) {
            const base = plot(x+290+410*k, 515);
            part(main, base, 350, 710, 225, 39, 0xc5bda6);
            part(main, base, 370, 730, 41, 169, k === 1 ? 0xa84f33 : 0x346976);
            for (const dx of [-70,70]) part(trim, plot(x+290+410*k+dx,515), 36, 590, 20, 195, 0xabc4c8);
          }
          continue;
        }
        if (i === 3 && j === 2) {
          const plaza = plot(x+700,y+550);
          part(round, plaza, 990, 990, 215, 10, 0xdac6a1);
          for (let level = 0; level < 5; level++) {
            const diameter = 715 - level * 87;
            part(round, plaza, diameter, diameter, 185, 205 + level*185, 0x255766);
            part(round, plaza, diameter+65, diameter+65, 55, 295 + level*185, 0xffe5ba);
          }
          part(round, plaza, 84, 84, 335, 1200, 0xce8038);
          continue;
        }
        for (let k = 0; k < 8; k++) {
          const lotX = x + 224 + k%4*319;
          const lotY = y + (k < 4 ? 292 : 837);
          if (random() < (j === blocks(i)-1 ? 0.46 : 0.16)) {
            plant(plot(lotX, lotY-98));
            if (garden() > 0.3) plant(plot(lotX+garden()*90-45, lotY+103));
            continue;
          }
          const width = 165 + random()*95, depth = 190 + random()*210;
          const base = plot(lotX + garden()*32-16, lotY + (garden()-0.5)*(405-depth));
          const density = Math.exp(-((i-3.4)**2 + (j-2.6)**2)/4);
          const h = 91 + random() * (115 + density * 520);
          const roof = h > 290 ? 0x396576 : random() < 0.6 ? 0xb45139 : 0x496166;
          part(main, base, width, depth, h+65, (h-65)/2, random() < 0.5 ? 0xe2c597 : 0xdbcfc3);
          part(main, base, width+14, depth+14, 34, h+15, roof);
          for (let l = 74; l < h-28; l += 88) part(trim, base, width+5, depth+5, 25, l, 0x506068);
          part(trim, base, 93, 132, 40, h+49, 0xa3a396);
        }
      }
    });
    const regional: Part[] = [];
    const lots: Vector3[] = [];
    const along = (line: Vector3[], village: boolean) => {
      for (let i = 1; i < line.length; i++) {
        const a = line[i-1], b = line[i];
        road(surface(a.x,a.y), surface(b.x,b.y), 135, 0xbca98a, regional, 164);
        if (!village || a.x > -21500 || i % 3 !== 1) continue;
        const angle = Math.atan2(b.y-a.y,b.x-a.x);
        for (const side of [-1,1]) {
          if (random() < 0.26) continue;
          const offset = side*(275+random()*96);
          const base = surface(a.x-offset*Math.sin(angle),a.y+offset*Math.cos(angle));
          const lot = new Vector3(a.x-offset*Math.sin(angle),a.y+offset*Math.cos(angle),0);
          const crossStreet = line === green ? westBank : green;
          if (crossStreet.some(p => p.distanceToSquared(lot) < 320**2) ||
              lots.some(p => p.distanceToSquared(lot) < 370**2)) continue;
          lots.push(lot);
          const h = 100+random()*98;
          part(regional,base,225,240,h+65,(h-65)/2,0xffdfaa,angle);
          const roof = random() < 0.72 ? 0xb24b32 : 0x425c60;
          part(regional,base,255,270,42,h+18,roof,angle);
          part(regional,base,225,158,38,h+55,roof,angle);
        }
      }
    };
    along(east,false);
    along(westBank,true);
    along(green,true);
    // Fill the gaps along the village loop, keeping crowns clear of roofs and junctions.
    const planted: Vector3[] = [];
    for (const p of green) {
      if (p.distanceToSquared(new Vector3(-25400,21100,0)) < 550**2 ||
          westBank.some(q => q.distanceToSquared(p) < 500**2) ||
          planted.some(q => q.distanceToSquared(p) < 400**2)) continue;
      const site = p.clone();
      site.y += garden() > 0.5 ? 285 : -285;
      if ([green,westBank].some(line => line.some(q => q.distanceToSquared(site) < 210**2)) ||
          lots.some(q => q.distanceToSquared(site) < 310**2)) continue;
      plant(surface(site.x,site.y));
      planted.push(site);
    }
    // A stepped clock tower marks the village green.
    const square = surface(-25400,21100);
    part(regional,square,720,630,155,-32,0xcfaf81);
    part(regional,square,285,285,540,295,0xffebc6);
    part(regional,square,335,335,103,555,0x315966);
    part(regional,square,204,204,124,653,0x347476);
    part(regional,square,73,73,185,785,0xf8ac44);
    // Interpolate the deck between solid abutments, independent of the river bed.
    const left = surface(-16000,26000), right = surface(-8500,26000);
    const deck = (t: number) => left.clone().lerp(right,t);
    road(left,right,215,0xd9c29d,regional,0);
    for (let i = 1; i < 10; i++) {
      const base = deck(i/10);
      part(regional,base,128,310,560,-298,0x89786b);
      part(regional,base,175,350,60,-44,0xe3cb9a);
      if (i !== 3 && i !== 7) continue;
      for (const side of [-1,1]) {
        const foot = base.clone().add(new Vector3(0,side*115,0));
        part(regional,foot,94,65,745,343,0xd86c35);
        const top = foot.clone().addScaledVector(foot.clone().normalize(),676);
        for (const step of [-2,-1,1,2]) {
          const anchor = deck((i+step)/10).add(new Vector3(0,side*102,0));
          road(top,anchor,22,0xffefc8,regional,0);
        }
      }
    }
    const batch = (parts: Part[], geometry: BoxGeometry | IcosahedronGeometry | CylinderGeometry = new BoxGeometry()) => {
      const mesh = new InstancedMesh(geometry, this.material, parts.length);
      parts.forEach(({matrix, colour}, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, colour);
      });
      this.add(mesh);
      return mesh;
    };
    floor.map.needsUpdate = true;
    batch(main);
    batch(crowns, new IcosahedronGeometry(0.5, 0));
    batch(regional).name = 'regional';
    batch(round, new CylinderGeometry(0.5, 0.5, 1, 20));
    this.detail = batch(trim);
  }

  updateDistance(camera: Vector3): void {
    this.detail.visible = camera.distanceToSquared(this.centre) < 55000 ** 2;
  }

  release(): void {
    this.removeFromParent();
    for (const mesh of this.children) if (mesh instanceof InstancedMesh) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
  }
}
