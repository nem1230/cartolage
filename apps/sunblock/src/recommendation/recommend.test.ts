import { describe, expect, it } from 'vitest';
import { canopyGapOf, TARGET_CANOPY_PERCENTAGE } from './canopy-gap';
import { classifyTract, median, reasonFor, reasonForMissing, recommendFor } from './recommend';

const medians = { canopyGap: 10, solarOpportunity: 50 };

describe('median', () => {
  it('returns the middle value for an odd count', () => {
    expect(median([5, 1, 3])).toBe(3);
  });
  it('returns the mean of the two middle values for an even count', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('canopyGapOf', () => {
  it('is never negative and is zero at or above the target', () => {
    expect(canopyGapOf(TARGET_CANOPY_PERCENTAGE)).toBe(0);
    expect(canopyGapOf(40)).toBe(0);
    expect(canopyGapOf(10)).toBe(15);
  });
});

describe('classifyTract', () => {
  it('Plant trees: high gap, low solar', () => {
    expect(classifyTract({ canopyGap: 20, solarOpportunity: 10 }, medians)).toBe('Plant trees');
  });
  it('Rooftop solar: low gap, high solar', () => {
    expect(classifyTract({ canopyGap: 5, solarOpportunity: 80 }, medians)).toBe('Rooftop solar');
  });
  it('Both: high gap, high solar', () => {
    expect(classifyTract({ canopyGap: 20, solarOpportunity: 80 }, medians)).toBe('Both');
  });
  it('Built shade: low gap, low solar', () => {
    expect(classifyTract({ canopyGap: 5, solarOpportunity: 10 }, medians)).toBe('Built shade');
  });
  it('Protect canopy when canopy gap is exactly 0, regardless of solar', () => {
    expect(classifyTract({ canopyGap: 0, solarOpportunity: 99 }, medians)).toBe('Protect canopy');
    expect(classifyTract({ canopyGap: 0, solarOpportunity: 1 }, { canopyGap: 0, solarOpportunity: 50 })).toBe(
      'Protect canopy',
    );
  });
  it('values equal to the median count as high', () => {
    expect(classifyTract({ canopyGap: 10, solarOpportunity: 50 }, medians)).toBe('Both');
    expect(classifyTract({ canopyGap: 10, solarOpportunity: 49 }, medians)).toBe('Plant trees');
    expect(classifyTract({ canopyGap: 9, solarOpportunity: 50 }, medians)).toBe('Rooftop solar');
  });
});

describe('reasonFor', () => {
  it('is at most 200 characters with no line breaks', () => {
    const r = reasonFor({ canopyGap: 12345.678, solarOpportunity: 99999.9 }, medians);
    expect(r.length).toBeLessThanOrEqual(200);
    expect(r).not.toMatch(/[\r\n]/);
  });
  it('names canopy gap, solar opportunity, and the side of the median', () => {
    const above = reasonFor({ canopyGap: 20, solarOpportunity: 10 }, medians);
    expect(above).toContain('Canopy gap');
    expect(above).toContain('solar opportunity');
    expect(above).toContain('at or above');
    expect(above).toContain('below');
    const low = reasonFor({ canopyGap: 1, solarOpportunity: 1 }, medians);
    expect(low).not.toContain('at or above');
  });
});

describe('recommendFor', () => {
  it('returns one entry per tract using medians over the whole list', () => {
    const result = recommendFor([
      { id: 'a', canopyGap: 20, solarOpportunity: 80 },
      { id: 'b', canopyGap: 0, solarOpportunity: 60 },
      { id: 'c', canopyGap: 0.5, solarOpportunity: 5 },
      { id: 'd', canopyGap: 30, solarOpportunity: 90 },
    ]);
    expect(result.size).toBe(4);
    expect(result.get('a')?.type).toBe('Both');
    expect(result.get('b')?.type).toBe('Protect canopy');
    expect(result.get('c')?.type).toBe('Built shade');
  });

  it('gives "Not enough data" and names the missing field for null inputs', () => {
    const result = recommendFor([
      { id: 'a', canopyGap: null, solarOpportunity: 50 },
      { id: 'b', canopyGap: 5, solarOpportunity: null },
      { id: 'c', canopyGap: null, solarOpportunity: null },
      { id: 'd', canopyGap: 5, solarOpportunity: 50 },
    ]);
    expect(result.size).toBe(4);
    expect(result.get('a')?.type).toBe('Not enough data');
    expect(result.get('a')?.reason).toContain('canopy_pct');
    expect(result.get('a')?.reason).not.toContain('solar_opportunity');
    expect(result.get('b')?.type).toBe('Not enough data');
    expect(result.get('b')?.reason).toContain('solar_opportunity');
    expect(result.get('b')?.reason).not.toContain('canopy_pct');
    expect(result.get('c')?.reason).toContain('canopy_pct');
    expect(result.get('c')?.reason).toContain('solar_opportunity');
    expect(result.get('d')?.type).not.toBe('Not enough data');
  });

  it('computes medians over complete tracts only', () => {
    const complete = [
      { id: 'a', canopyGap: 20, solarOpportunity: 80 },
      { id: 'b', canopyGap: 5, solarOpportunity: 10 },
      { id: 'c', canopyGap: 12, solarOpportunity: 40 },
    ];
    const incomplete = [
      { id: 'x', canopyGap: null, solarOpportunity: 1000 },
      { id: 'y', canopyGap: 1000, solarOpportunity: null },
    ];
    const withIncomplete = recommendFor([...complete, ...incomplete]);
    const without = recommendFor(complete);
    for (const t of complete) {
      expect(withIncomplete.get(t.id)).toEqual(without.get(t.id));
    }
    expect(without.get('c')?.type).toBe('Both');
  });

  it('gives "Not enough data" to every tract when none is complete', () => {
    const result = recommendFor([
      { id: 'a', canopyGap: null, solarOpportunity: 5 },
      { id: 'b', canopyGap: 3, solarOpportunity: null },
      { id: 'c', canopyGap: null, solarOpportunity: null },
    ]);
    expect(result.size).toBe(3);
    for (const v of result.values()) expect(v.type).toBe('Not enough data');
    expect(recommendFor([]).size).toBe(0);
  });

  it('keeps every reason within 200 characters and free of line breaks', () => {
    const result = recommendFor([
      { id: 'a', canopyGap: 12345.678, solarOpportunity: 99999.9 },
      { id: 'b', canopyGap: null, solarOpportunity: 1 },
      { id: 'c', canopyGap: null, solarOpportunity: null },
    ]);
    for (const v of result.values()) {
      expect(v.reason.length).toBeGreaterThan(0);
      expect(v.reason.length).toBeLessThanOrEqual(200);
      expect(v.reason).not.toMatch(/[\r\n]/);
    }
  });
});

describe('reasonForMissing', () => {
  it('names each missing field', () => {
    const r = reasonForMissing(['canopy_pct', 'solar_opportunity']);
    expect(r).toContain('canopy_pct');
    expect(r).toContain('solar_opportunity');
  });
  it('is truncated to 200 characters and strips line breaks', () => {
    const r = reasonForMissing(['a\nb'.repeat(100)]);
    expect(r.length).toBeLessThanOrEqual(200);
    expect(r).not.toMatch(/[\r\n]/);
  });
});
