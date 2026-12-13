import { chooseDemoShot, type IDemoShot } from './demo-shot';

describe('forecast demo shots', () => {
  const clear = [1, 1, 1, 1, 1, 1];
  function shot(angle: string, visibility = clear, composition = 1): IDemoShot<string> {
    return { angle, visibility: [visibility], composition };
  }

  it('holds through separate brief dips even with a prettier alternative', () => {
    const side = shot('side', [0, 0, 1, 0, 0, 1]);
    expect(chooseDemoShot([side, shot('lift', clear, 2)], 'side', 3)).toBe('side');
    expect(chooseDemoShot([side, shot('lift')], 'side', 1)).toBe('lift');
  });

  it('keeps separate brief crossings of different actors from triggering a switch', () => {
    const side = { ...shot('side'), visibility: [[0, 0, 1, 1], [1, 1, 0, 0]] };
    const lift = { ...shot('lift'), visibility: [[1, 1, 1, 1], [1, 1, 1, 1]] };
    expect(chooseDemoShot([side, lift], 'side', 3)).toBe('side');
    expect(chooseDemoShot([side, lift], 'side', 2)).toBe('lift');
  });

  it('switches ahead of sustained cover and ranks clear options by composition', () => {
    const side = shot('side', [1, 1, 1, 0.6, 0, 0], 10);
    expect(chooseDemoShot([side, shot('high'), shot('lift', clear, 2)], 'side', 3)).toBe('lift');
    expect(chooseDemoShot([side, shot('high'), shot('lift', clear, 2)], 'high', 3)).toBe('high');
  });

  it('prefers an uninterrupted view on entry and resolves ties in input order', () => {
    const dip = shot('dip', [1, 1, 0, 1, 1, 1], 10);
    expect(chooseDemoShot([dip, shot('high'), shot('lift')], undefined, 2)).toBe('high');
  });

  it('holds on complete obstruction and negligible gains between partial views', () => {
    const blocked = shot('side', [0, 0]);
    expect(chooseDemoShot([shot('lift', [0, 0]), blocked], 'side', 2)).toBe('side');
    expect(chooseDemoShot([blocked, shot('lift', [0.1, 0.1])], 'side', 2)).toBe('side');
    expect(chooseDemoShot([blocked, shot('lift', [0.5, 0.5])], 'side', 2)).toBe('lift');
  });

  it('rejects invalid windows, mismatched forecasts and bad scores', () => {
    for (const n of [0, 2.5, 7]) expect(() => chooseDemoShot([shot('a')], 'a', n)).toThrow();
    expect(() => chooseDemoShot([shot('a'), shot('b', [1])], 'a', 1)).toThrow();
    expect(() => chooseDemoShot([shot('a', [NaN])], 'a', 1)).toThrow();
    expect(() => chooseDemoShot([shot('a', clear, Infinity)], 'a', 1)).toThrow();
  });
});
