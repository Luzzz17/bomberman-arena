import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { effectFrames } from '../src/arena/textures';

describe('Planche carrée des effets', () => {
  it('découpe les quatre cases selon les dimensions réelles', () => {
    expect(effectFrames(800, 800)).toEqual({
      explosion: { x: 0, y: 0, width: 400, height: 400 },
      bonusBomb: { x: 400, y: 0, width: 400, height: 400 },
      bonusFire: { x: 0, y: 400, width: 400, height: 400 },
      bonusSpeed: { x: 400, y: 400, width: 400, height: 400 },
    });
  });
  it.each([[0, 0], [800, 400], [801, 801], [NaN, 800], [Infinity, Infinity], [2.5, 2.5]])(
    'refuse des dimensions non découpables (%s, %s)', (width, height) => {
      expect(() => effectFrames(width, height)).toThrow('Dimensions');
    },
  );
  it('livre une planche PNG avec canal alpha et quatre cases dans ses limites', () => {
    const png = readFileSync('src/assets/arena-effects.png');
    const width = png.readUInt32BE(16); const height = png.readUInt32BE(20);
    expect(png[25]).toBe(6);
    for (const frame of Object.values(effectFrames(width, height))) {
      expect(frame.x + frame.width).toBeLessThanOrEqual(width);
      expect(frame.y + frame.height).toBeLessThanOrEqual(height);
    }
  });
});
