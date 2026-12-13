import { drainage } from './earth-drainage';

describe('Earth river valleys', () => {
  const side = 257;
  const size = side * side;

  it('cuts a repeatable winding valley without moving sea or face boundaries', () => {
    const original = new Float32Array(size * 6);
    for (let i = 0; i < size; i++) {
      const x = i % side - 128, y = Math.floor(i / side);
      original[i] = y < 25 ? -5 : 8 * y + 12 * Math.abs(x - 22 * Math.sin(y / 26));
    }
    const texels = original.slice(), copy = original.slice();
    const mask = drainage({ side, texels });
    const again = drainage({ side, texels: copy });
    expect(mask.every((v, i) => v === again[i] && texels[i] === copy[i])).toBeTrue();
    expect(texels.some((h, i) => mask[i] > 200 && original[i] - h > 50)).toBeTrue();
    expect(texels.every((h, i) => {
      const edge = i % side === 0 || i % side === side - 1 || i < side || i >= size - side;
      return edge || original[i] <= 0 ? h === original[i] : h > 0 && h <= original[i];
    })).toBeTrue();

    // Flood at the shader's nominal waterline before local noise. Fully wet
    // samples must reach the sea without crossing a dry bank.
    const waterline = Math.round(255 * 0.49), fullyWet = Math.round(255 * 0.63);
    const stack: number[] = [];
    const seen = new Uint8Array(size);
    for (let i = 0; i < 25 * side; i++) if (mask[i] > waterline) stack.push(i);
    while (stack.length) {
      const i = stack.pop()!;
      if (seen[i] || mask[i] <= waterline) continue;
      seen[i] = 1;
      for (const dy of [-side, 0, side]) stack.push(i + dy - 1, i + dy, i + dy + 1);
    }
    expect(seen.subarray(155 * side).some(Boolean)).toBeTrue();
    expect(mask.every((value, i) => value < fullyWet || seen[i] === 1)).toBeTrue();
  });

  it('routes through the centre of +Z unless the authored bay reserves it', () => {
    const texels = new Float32Array(size * 6);
    const centre = 4 * size + 128 * side + 128;
    for (let y = -128; y <= 128; y++) {
      for (let x = -128; x <= 128; x++) {
        texels[centre + y * side + x] = y < -100 ? -5 : 1000 + 8 * y + 30 * Math.abs(x);
      }
    }
    const reserved = drainage({ side, texels: texels.slice() }, (face, u, v) => face === 4 && Math.hypot(u - 0.5, v - 0.5) < 0.19);
    const generated = drainage({ side, texels });
    const crosses = (mask: Uint8Array) => mask.subarray(centre - 12, centre + 13).some(Boolean);
    expect(crosses(reserved)).toBeFalse();
    expect(crosses(generated)).toBeTrue();
  });

  it('leaves a dry face with no outlet unchanged', () => {
    const texels = new Float32Array(size * 6).fill(500);
    expect(drainage({ side, texels }).some(Boolean)).toBeFalse();
    expect(texels.every(h => h === 500)).toBeTrue();
  });
});
