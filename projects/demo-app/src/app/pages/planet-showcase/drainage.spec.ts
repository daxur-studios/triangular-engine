import { drainage } from './drainage';

describe('showcase river valleys', () => {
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

  it('leaves a dry face with no outlet unchanged', () => {
    const texels = new Float32Array(size * 6).fill(500);
    expect(drainage({ side, texels }).some(Boolean)).toBeFalse();
    expect(texels.every(h => h === 500)).toBeTrue();
  });
});
