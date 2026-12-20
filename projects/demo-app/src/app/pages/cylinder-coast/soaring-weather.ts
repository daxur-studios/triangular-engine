import type { CommandBatch, FrameMotion, World } from '@daxur-studios/ribcage';

/** Physical metres at runway height. The lap's column is a quarter turn ahead. */
export const thermalRadius = 360;
export const thermalZ = 1190;

export function flightWeather(batch: CommandBatch, lap: boolean, pivot: number) {
  batch.setWeather({ east: 1.2, north: lap ? -0.35 : -5, gust: 0.1, seed: 17 });
  batch.setThermal({
    base: lap ? [-pivot * Math.PI / 2, 0, 0] : [0, 0, thermalZ],
    radius: thermalRadius,
    rise: lap ? 5 : 7,
  });
}

/** Local +Z runs along the axis on the long runway and along spin on the lap.
 * Ribcage bearings are right-handed about the positive cylinder axis. */
export function flightFrame(pivot: number, angle: number, omega: number, lap: boolean, weather: boolean): FrameMotion {
  return {
    pivot: [0, pivot, 0],
    omega: lap ? [-omega, 0, 0] : [0, 0, -omega],
    alpha: [0, 0, 0],
    residual: [0, 0, 0],
    cylinder: weather ? { axis: lap ? 'x' : 'z', radius: pivot, bearing: lap ? -angle : angle } : undefined,
  };
}

/** Instruments only. Ribcage samples the same field at every aerodynamic element. */
export function readAir(world: World, frame: FrameMotion, x: number, y: number, z: number) {
  const wall = frame.cylinder!;
  const lap = wall.axis === 'x';
  const wind = world.windAt(x, y, z, frame);
  const down = wall.radius - y;
  const tangent = lap ? -z : x;
  const angle = wall.bearing + Math.atan2(tangent, down) + (lap ? Math.PI / 2 : 0);
  const arc = (angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))) * wall.radius;
  return {
    wind,
    rise: (down * wind[1] - (lap ? z * wind[2] : x * wind[0])) / Math.hypot(down, tangent),
    distance: Math.hypot(arc, lap ? x : z - thermalZ),
    axial: lap ? wind[0] : wind[2],
  };
}
