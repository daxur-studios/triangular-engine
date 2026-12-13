import { ellipse, interpolateCurve, loft, sphere, unwrap, wireLoop, withScope, type Vec3 } from 'brepjs';

// Stack horizontal rings from the bottom pole to the top. Each row specifies
// height, half-width, half-depth and optional offsets toward the tip or nose.
type Ring = [number, number, number, number?, number?];
function sculpt(bottom: Vec3, rows: Ring[], top: Vec3, cup = false) {
  return withScope(scope => {
    const wires = rows.map(([z, w, d, x = 0, forward = 0]) => {
      const edge = scope.register(cup
        ? unwrap(interpolateCurve(Array.from({ length: 20 }, (_, i): Vec3 => {
          const a = i * Math.PI / 10;
          const front = -Math.sin(a);
          // Roll the lip over a hollow on the forward side of the ear.
          const depth = front - .83 * Math.pow(Math.max(0, front), 5);
          return [x + w * Math.cos(a), -forward - d * depth, z];
        }), { periodic: true }))
        : unwrap(ellipse(w, d, { at: [x, -forward, z], axis: [0, 0, 1], xDir: [1, 0, 0] })));
      return scope.register(unwrap(wireLoop([edge])));
    });
    return unwrap(loft(wires, { startPoint: bottom, endPoint: top, ruled: false }));
  });
}

/** Shared parts in local Z-up millimetres, centred for posing after tessellation. */
export const parts = {
  ear: () => sculpt([-12, 0, -12], [
    [0, 38, 30, -10], [19, 47, 34, -7], [45, 40, 30, 0],
    [68, 28, 23, 9], [85, 16, 15, 15], [93, 9, 9, 18],
  ], [19, 0, 96], true),
  paw: () => sculpt([0, 0, -29], [
    [-28, 19, 18], [-25, 30, 29], [-18, 36, 35], [-6, 38, 37],
    [11, 36, 35], [23, 31, 30], [28, 21, 20],
  ], [0, 0, 30]),
  // The tank's local vertical axis becomes the cat's fore-aft axis.
  tank: () => sculpt([0, 0, -81], [
    [-80, 23, 23], [-76, 34, 34], [-63, 42, 42], [-34, 43, 43],
    [34, 43, 43], [63, 42, 42], [76, 34, 34], [80, 23, 23],
  ], [0, 0, 81]),
  visor: () => sphere(166),
};
