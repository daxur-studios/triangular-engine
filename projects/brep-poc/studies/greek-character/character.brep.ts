import {
  compound, defineParams, ellipse, ellipsoid, loft, rotate, translate,
  unwrap, wireLoop, withScope, type Shape3D, type Vec3,
} from 'brepjs';

export const params = defineParams({
  headHeight: { type: 'number', default: 180, min: 150, max: 215, step: 1, unit: 'mm', label: 'Head height' },
  tunicWidth: { type: 'number', default: 1, min: 0.85, max: 1.2, step: 0.01, label: 'Tunic width' },
  legLength: { type: 'number', default: 94, min: 75, max: 132, step: 1, unit: 'mm', label: 'Leg length' },
});

type CharacterParameters = typeof params.values;
type Surface = 'skin' | 'blue' | 'gold' | 'hair' | 'rope' | 'leather' | 'white' | 'dark';
type AddPart = (name: string, surface: Surface, shape: Shape3D) => void;
type Section = [z: number, width: number, depth: number];

export const expected = () => ({ bounds: { zMin: 0 }, tolerancePct: 0.1 });

/** Z is up, the face looks towards negative Y, and dimensions are in millimetres. */
export function buildCharacterParts(
  { headHeight, tunicWidth, legLength }: CharacterParameters,
  add: AddPart,
) {
  withScope(scope => {
    const oval = (name: string, surface: Surface, radii: Vec3, at: Vec3, tilt = 0, axis: Vec3 = [0, 1, 0]) => {
      const raw = scope.register(ellipsoid(...radii));
      const oriented = tilt ? scope.register(rotate(raw, tilt, { axis })) : raw;
      add(name, surface, translate(oriented, at));
    };
    const profile = (name: string, surface: Surface, x: number, y: number, sections: Section[], top?: Vec3) => {
      const wires = sections.map(([z, rx, ry]) => {
        const edge = scope.register(unwrap(ellipse(rx, ry, { at: [x, y, z], axis: [0, 0, 1] })));
        return scope.register(unwrap(wireLoop([edge])));
      });
      add(name, surface, unwrap(loft(wires, { endPoint: top })));
    };
    const ribbon = (name: string, surface: Surface, center: Vec3, rx: number, ry: number,
      height: number, tilt = 0) => {
      const [x, y, z] = center;
      const wires = [-height / 2, 0, height / 2].map(offset => {
        const rim = Math.abs(offset) === height / 2 ? 0.965 : 1;
        const edge = scope.register(unwrap(ellipse(rx * rim, ry * rim, { at: [x, y, z + offset] })));
        return scope.register(unwrap(wireLoop([edge])));
      });
      const shape = unwrap(loft(wires));
      if (tilt) {
        scope.register(shape);
        add(name, surface, rotate(shape, tilt, { axis: [0, 1, 0], at: center }));
      } else {
        add(name, surface, shape);
      }
    };

    const hem = legLength + 23;
    const waist = hem + 92;
    const collar = waist + 99;
    const headBase = collar - 7;
    const headZ = (fraction: number) => headBase + fraction * headHeight;
    const bodySection = (z: number, width: number, depth: number): Section => [z, width * tunicWidth, depth];

    profile('skirt', 'blue', 0, 0, [bodySection(hem, 69, 43), bodySection(hem + 7, 69, 43),
      bodySection(waist - 39, 64, 40), bodySection(waist + 1, 53, 36)]);
    ribbon('hem trim', 'gold', [0, 0, hem + 11], 70 * tunicWidth, 44, 5);
    profile('bodice', 'blue', 0, 0, [bodySection(waist - 3, 53, 35), bodySection(waist + 13, 60, 41),
      bodySection(collar - 30, 62, 42), bodySection(collar - 8, 52, 37), bodySection(collar + 1, 45, 33)]);
    ribbon('collar trim', 'gold', [0, 0, collar - 1], Math.max(48 * tunicWidth, 48), 38, 7);
    ribbon('rope belt', 'rope', [0, 0, waist + 1], 55 * tunicWidth, 38, 9);
    oval('belt knot', 'rope', [8, 7, 7], [32 * tunicWidth, -33, waist]);
    oval('long belt tie', 'rope', [3.5, 3.5, 27], [34 * tunicWidth, -40, waist - 23], -5);
    oval('short belt tie', 'rope', [3.5, 3.5, 20], [43 * tunicWidth, -37, waist - 17], -8);

    for (const side of [-1, 1]) {
      const label = side === -1 ? 'left' : 'right';
      const armX = side * (56 * tunicWidth + 19);
      oval(`${label} sleeve`, 'blue', [21, 31, 38], [armX - side * 12, 0, collar - 36], -side * 26);
      oval(`${label} sleeve trim`, 'gold', [20, 29, 9], [armX, 0, collar - 63], -side * 26);
      oval(`${label} arm`, 'skin', [11.5, 12.5, 56], [armX + side * 9, 0, collar - 109], -side * 10);
      oval(`${label} hand`, 'skin', [15, 16, 24], [armX + side * 17, -1, collar - 164], side * 8);
      oval(`${label} thumb`, 'skin', [7, 9, 14], [armX + side * 7, -10, collar - 162], side * 19);

      const footX = side * 33 * tunicWidth;
      const shinHeight = hem - 18;
      oval(`${label} shin`, 'skin', [11, 12, shinHeight / 2], [footX, 5, 25 + shinHeight / 2], side * 4);
      oval(`${label} sole`, 'leather', [29, 44, 8], [footX, -14, 8]);
      oval(`${label} foot`, 'skin', [25, 39, 18], [footX, -14, 22]);
      oval(`${label} back strap`, 'leather', [25.5, 6, 18], [footX, -13, 25], side * 9);
      oval(`${label} front strap`, 'leather', [22, 5, 15], [footX, -34, 23], side * 9);
    }

    profile('head', 'skin', 0, 0, [[headZ(0), 38, 32], [headZ(0.11), 44, 37],
      [headZ(0.50), 47, 40], [headZ(0.80), 49, 42], [headZ(0.92), 39, 35]], [0, 0, headZ(1)]);
    for (const side of [-1, 1]) {
      oval(`eye ${side}`, 'white', [24, 21, 25], [side * 29, -31, headZ(0.60)], side * 12, [0, 0, 1]);
      oval(`pupil ${side}`, 'dark', [7, 5, 8], [side * 29 + 6, -50, headZ(0.61)]);
    }
    oval('smile recess', 'dark', [14, 5.5, 6.5], [3, -38.5, headZ(0.38)]);
    oval('upper lip', 'skin', [14, 5, 4], [3, -40, headZ(0.38) + 4]);

    oval('hair cap', 'hair', [53, 46, 57], [0, 8, headZ(0.82)]);
    for (let index = 0; index < 10; index++) {
      const angle = (index / 10) * Math.PI * 2;
      oval(`curl ${index + 1}`, 'hair', [17, 17, 26],
        [Math.sin(angle) * 40, 7 + Math.cos(angle) * 35, headZ(0.91) + 7 * Math.sin(3 * angle)],
        16 * Math.sin(angle));
    }
    for (const [x, z, tilt] of [[-37, 0.76, 6], [-21, 0.84, 14], [-3, 0.87, -9], [17, 0.9, -26], [34, 0.89, -34]]) {
      oval(`fringe ${x}`, 'hair', [13, 15, 24], [x, -33 + Math.abs(x) * 0.13, headZ(z)], tilt);
    }
    ribbon('headband', 'gold', [0, 4, headZ(0.98)], 52.5, 49, 10, -15);
  });
}

export default function buildCharacter(values = params.values) {
  return withScope(scope => {
    const parts: Shape3D[] = [];
    buildCharacterParts(values, (_name, _surface, shape) => parts.push(scope.register(shape)));
    return compound(parts);
  });
}
