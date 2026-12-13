import { interpolateCurve, loft, unwrap, wireLoop, withScope } from 'brepjs';

// Elevation, half width, half depth, forward offset. CAD uses Z up, -Y forward.
type Ring = [number, number, number, number?];
function shell(bottom: number, rings: Ring[], top: number) {
  return withScope((scope) => {
    const wires = rings.map(([z, w, d, f = 0]) => {
      const points = Array.from({ length: 24 }, (_, i): [number, number, number] => {
        const a = (i * Math.PI) / 12;
        return [w * Math.cos(a), d * Math.sin(a) - f, z];
      });
      const edge = scope.register(unwrap(interpolateCurve(points, { periodic: true })));
      return scope.register(unwrap(wireLoop([edge])));
    });
    return unwrap(
      loft(wires, {
        ruled: false,
        startPoint: [0, -(rings[0][3] ?? 0), bottom],
        endPoint: [0, -(rings.at(-1)![3] ?? 0), top],
      }),
    );
  });
}

const browToCrown: Ring[] = [
  [348, 62, 61],
  [373, 63, 62],
  [401, 62, 61],
  [427, 55, 54],
  [448, 38, 38],
  [458, 19, 19],
];

export const parts = {
  capsule: () =>
    shell(
      253,
      [[256, 32, 32], [264, 53, 53], [277, 59, 59], [297, 60, 60], [323, 61, 61], ...browToCrown],
      461,
    ),
  neck: () =>
    shell(
      253,
      [
        [256, 18, 18],
        [264, 26, 26],
        [279, 27, 27],
        [289, 27, 27],
        [294, 31, 32, 3],
        [300, 43, 42, 6],
        [312, 54, 53, 5],
        [329, 60, 59, 2],
        ...browToCrown,
      ],
      461,
    ),
  suit: () =>
    shell(
      149,
      [
        [151, 20, 20],
        [158, 38, 38],
        [173, 53, 53],
        [196, 60, 60],
        [222, 61, 61],
        [251, 60, 60],
        [271, 58, 58],
        [281, 52, 52],
        [286, 35, 35],
      ],
      288,
    ),
  boot: () =>
    shell(
      2,
      [
        [4, 30, 40, 13],
        [10, 38, 49, 13],
        [19, 39, 50, 13],
        [30, 37, 47, 12],
        [40, 31, 38, 8],
        [46, 25, 28, 2],
        [53, 22, 22],
        [61, 21, 21],
        [66, 18, 18],
      ],
      68,
    ),
};
