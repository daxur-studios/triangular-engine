import { CatmullRomCurve3, Vector3 } from 'three';

// The road and forest clearing share one centreline in projected metres.
function route(points: number[][], steps: number) {
  return new CatmullRomCurve3(points.map(([x,y]) => new Vector3(x,y,0))).getPoints(steps);
}

export const east = route([[13600 + 920 * (1 - Math.cos(6100 / 1480)),18500],[12800,20100],[8300,20500],[4200,19400],
  [-1300,20400],[-5100,24400],[-7100,25900],[-8500,26000]], 190);
export const westBank = route([[-16000,26000],[-18200,26000],[-21000,24800],
  [-23000,22800],[-25700,22100],[-28400,22900],[-30500,25100]], 116);
export const green = route([[-23000,22800],[-23400,21100],[-25300,19900],
  [-27600,20400],[-28400,22900]], 76);

export function inCorridor(x: number, y: number): boolean {
  if (x < -31000 || x > 15600 || y < 18100 || y > 26600) return false;
  if (x < -20500 && y > 18800 && y < 25600) return true;
  const road = x < -12500 ? westBank : east;
  return road.some(p => (p.x-x)**2 + (p.y-y)**2 < 380**2);
}
