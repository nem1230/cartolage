import { describe, expect, it } from 'vitest';
import { UNAVAILABLE, buildAboutRows } from './about-facts';

function manifest(): Record<string, unknown> {
  const src = (n: string) => ({ url: `https://example.test/${n}`, retrievedAt: '2026-01-02' });
  return {
    sources: {
      layer1: src('l1'),
      layer2: src('l2'),
      layer4: src('l4'),
      layer5: src('l5'),
      pvwatts: src('pv'),
    },
    assumptions: {
      canopyShadeFactor: 0.5,
      targetCanopyPercentage: { value: 25, source: 'Invented plan' },
      kWhPerKw: { value: 1700.4, unit: 'kWh/kW/yr' },
    },
  };
}

const byId = (rows: ReturnType<typeof buildAboutRows>, id: string) => rows.find((r) => r.id === id);

describe('buildAboutRows', () => {
  it('renders every fact from a complete manifest', () => {
    const rows = buildAboutRows(manifest());
    expect(byId(rows, 'kwh-per-kw')?.value).toBe(
      'each kW of rooftop panels produces about 1,700 kWh per year in Phoenix',
    );
    expect(byId(rows, 'canopy-shading-factor')?.value).toBe('0.5');
    expect(byId(rows, 'target-canopy')?.value).toBe('assumed target canopy: 25%');
    expect(byId(rows, 'target-canopy-source')?.value).toBe('Invented plan');
    expect(byId(rows, 'layer1-url')?.value).toBe('https://example.test/l1');
    expect(byId(rows, 'pvwatts-date')?.value).toBe('2026-01-02');
    expect(rows.some((r) => /m2|roof area|panel density|density/i.test(r.label))).toBe(false);
    expect(rows.some((r) => r.value === UNAVAILABLE)).toBe(false);
  });

  it('marks only the missing row unavailable', () => {
    const m = manifest();
    delete (m.assumptions as Record<string, unknown>).kWhPerKw;
    const rows = buildAboutRows(m);
    expect(byId(rows, 'kwh-per-kw')?.value).toBe(UNAVAILABLE);
    expect(rows.filter((r) => r.value === UNAVAILABLE)).toHaveLength(1);
    expect(byId(rows, 'canopy-shading-factor')?.value).toBe('0.5');
    expect(byId(rows, 'target-canopy')?.value).toBe('assumed target canopy: 25%');
  });

  it('returns unavailable rows for a null manifest without throwing', () => {
    const rows = buildAboutRows(null);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.value === UNAVAILABLE)).toBe(true);
  });
});
