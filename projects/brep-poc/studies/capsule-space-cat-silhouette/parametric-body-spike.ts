import { ellipse, loft, unwrap, wireLoop, withScope, type Shape3D } from 'brepjs';

/** CAD coordinates are millimetres, with -Y forward and Z up. */
export interface BodyDimensions {
  readonly length: number;
  readonly radius: number;
}

/** Positions shared by the CAD shapes and, eventually, their animation rig. */
export function bodyDatums({ length, radius }: BodyDimensions) {
  const rear = -380 + length;
  return {
    head: [0, -436, 160] as const,
    rear,
    rearAnkle: [178 * radius / 280, rear - 196, -395] as const,
    tailRoot: [0, rear - 183, 95] as const,
  };
}

/** A candidate continuous head, neck and torso made from dimensioned sections. */
export function buildParametricBody(dimensions: BodyDimensions): Shape3D {
  const { radius } = dimensions;
  const { rear } = bodyDatums(dimensions);
  const sections = [
    { y: -710, x: 106, z: 100, center: 160 },
    { y: -650, x: 218, z: 205, center: 160 },
    { y: -530, x: 300, z: 282, center: 160 },
    { y: -436, x: 318, z: 300, center: 160 },
    { y: -310, x: 300, z: 276, center: 145 },
    { y: -190, x: radius * 0.99, z: radius * 0.98, center: 65 },
    { y: -70, x: radius, z: radius, center: 15 },
    { y: (-70 + rear - radius) / 2, x: radius, z: radius, center: 0 },
    { y: rear - radius, x: radius, z: radius, center: 0 },
    { y: rear - radius * 0.5, x: radius * 0.866, z: radius * 0.866, center: 0 },
    { y: rear - radius * 0.1, x: radius * 0.436, z: radius * 0.436, center: 0 },
  ];
  return withScope(scope => {
    const wires = sections.map(section => {
      const edge = scope.register(unwrap(ellipse(section.x, section.z, {
        at: [0, section.y, section.center], axis: [0, 1, 0], xDir: [1, 0, 0],
      })));
      return scope.register(unwrap(wireLoop([edge])));
    });
    return unwrap(loft(wires, {
      ruled: false, startPoint: [0, -727, 160], endPoint: [0, rear, 0],
    }));
  });
}
