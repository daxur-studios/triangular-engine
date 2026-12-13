/** Local positions in millimetres, Y up and +Z towards the nose. */
export type Point = [number, number, number];

export function layout(girth: number, running: boolean) {
  const width = 108 * girth;
  const height = 102 + 80 * (girth - 1);
  const middle = height + 54;
  const faceOrigin: Point = [0, middle + 48, 147];
  const legs = [1, -1].flatMap(side => [true, false].map(front => {
    const x = side * (front ? 56 + .24*(width-108) : width*.53);
    const root: Point = [x, middle - .36 * height, front ? (running ? 44 : 57) : -119];
    const stride = running ? (front ? (side === 1 ? -49 : 41) : (side === 1 ? 106 : 15)) : 0;
    const lift = running ? (side === 1 ? (front ? 19 : 39) : 0) : 0;
    const paw: Point = [x * 1.12, 29 + lift, root[2] + (front ? 14 + stride : -stride)];
    const bend: Point = [x * 1.09, (root[1] + paw[1]) / 2, (root[2] + paw[2]) / 2 - (front ? 0 : 10)];
    return { root, bend, paw, front, side };
  }));
  return { width, height, middle, faceOrigin, legs };
}
