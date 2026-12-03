import { describe, expect, it } from 'vitest';
import { contrastRatio, readableTextColor } from './contrast';

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for identical colors', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 10);
  });

  it('matches the WCAG reference value for #767676 on white (4.54)', () => {
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('accepts short hex and ignores alpha', () => {
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000000ff', '#ffffff80')).toBeCloseTo(21, 5);
  });

  it('throws on non-hex input', () => {
    expect(() => contrastRatio('red', '#fff')).toThrow(RangeError);
  });
});

describe('readableTextColor', () => {
  it('picks dark text on a light background and light text on a dark one', () => {
    expect(readableTextColor('#f0e442', ['#111111', '#ffffff'])).toBe('#111111');
    expect(readableTextColor('#0072b2', ['#111111', '#ffffff'])).toBe('#ffffff');
  });

  it('keeps the first candidate on ties and throws on an empty list', () => {
    expect(readableTextColor('#808080', ['#000000', '#000000'])).toBe('#000000');
    expect(() => readableTextColor('#808080', [])).toThrow(RangeError);
  });
});
