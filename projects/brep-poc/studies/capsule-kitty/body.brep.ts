import { defineParams, ellipse, loft, unwrap, wireLoop, withScope } from 'brepjs';

export const params = defineParams({
  girth: { type: 'number', default: 1, min: .8, max: 1.4, step: .1, label: 'Girth' },
});

export const expected = ({ girth } = params.values) => {
  const width = Math.max(108, 108 * girth);
  return {
    bounds: { yMin: -252, yMax: 193, xMax: width, xMin: -width },
    tolerancePct: 2,
  };
};

// A single skin from rump to nose. Sections bend upwards along the spine.
// Z-up mm, facing -Y. Rows are forward distance, rise, radii and tilt.
export default function capsule({ girth } = params.values) {
  const w = 108 * girth;
  const h = 102 + (girth - 1) * 80;
  const sections = [
    [-187, 0, .34*w, .34*h, 0], [-168, 0, .65*w, .65*h, 0],
    [-136, 0, .89*w, .89*h, 0], [-97, 0, .986*w, .986*h, 0],
    [-58, 0, w, h, 0], [-19, 0, w, h, 0],
    [20, 3, .91*w+9.72, .91*h+9.45, .115],
    [60, 13, .62*w+41.04, .62*h+39.9, .315],
    [103, 30, .19*w+87.48, .19*h+85.05, .39],
    [147, 48, 108, 105, .34],
    [181, 60, 101.5, 98.7, .34], [211, 70.6, 82.4, 80.1, .34],
    [233, 78.4, 53.6, 52.1, .34], [243, 82, 25.9, 25.2, .34],
  ] as const;
  return withScope(scope => {
    const rings = sections.map(([forward, rise, width, height, tilt]) => {
      const edge = scope.register(unwrap(ellipse(width, height, {
        axis: [0, Math.cos(tilt), -Math.sin(tilt)], at: [0, -forward, rise], xDir: [1, 0, 0],
      })));
      return scope.register(unwrap(wireLoop([edge])));
    });
    return unwrap(loft(rings, { ruled: false, startPoint: [0, 193, 0], endPoint: [0, -246, 83] }));
  });
}
