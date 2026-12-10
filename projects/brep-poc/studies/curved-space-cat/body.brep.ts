import { defineParams, ellipse, loft, unwrap, wireLoop, withScope, type Vec3 } from 'brepjs';

export const params = defineParams({
  length: { type: 'number', default: 440, min: 370, max: 550, step: 5, unit: 'mm', label: 'Body length' },
  girth: { type: 'number', default: 1, min: 0.85, max: 1.25, step: 0.05, label: 'Body girth' },
  faceRise: { type: 'number', default: 48, min: 25, max: 70, step: 1, unit: 'mm', label: 'Face rise' },
});

// From rump to muzzle: position along the body, horizontal and vertical radius
// fractions, and fraction of the centreline rise. All slices stay parallel.
const sections = [
  [0.025, 0.34, 0.33, 0],
  [0.10, 0.65, 0.63, 0],
  [0.25, 0.90, 0.94, 0.02],
  [0.44, 1, 1, 0.10],
  [0.62, 0.98, 1.04, 0.39],
  [0.80, 0.92, 1.02, 0.90],
  [0.93, 0.64, 0.71, 1],
  [0.98, 0.36, 0.38, 1],
] as const;

export const expected = (values = params.values) => ({
  bounds: { xMin: 0, xMax: values.length },
  tolerancePct: 0.5,
});

/** A single smooth solid in Z-up millimetres. X runs from rump to muzzle. */
export default function buildBody({ length, girth, faceRise } = params.values) {
  const halfWidth = 125 * girth;
  const halfHeight = 108 * girth;
  const bellyCenter = 62 + halfHeight;
  const startPoint: Vec3 = [0, 0, bellyCenter];
  const endPoint: Vec3 = [length, 0, bellyCenter + faceRise];
  return withScope(scope => {
    const profiles = sections.map(([position, width, height, rise]) => {
      const edge = scope.register(unwrap(ellipse(halfWidth * width, halfHeight * height, {
        at: [position * length, 0, bellyCenter + rise * faceRise],
        axis: [1, 0, 0],
        xDir: [0, 1, 0],
      })));
      return scope.register(unwrap(wireLoop([edge])));
    });
    return unwrap(loft(profiles, { ruled: false, startPoint, endPoint }));
  });
}
