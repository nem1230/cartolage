import { lightTokens, mergeTokens, nightMapTokens, useShellStore } from '@cartolage/skeleton';
import { CATEGORY_CODE, CATEGORY_LABEL, CATEGORY_PALETTE } from '../adapters/place-item';
import { THEME_OVERRIDE } from '../theme-override';

/** Marker color key. The text is the Category cue; the swatch is decoration only. */
export function CategoryKey() {
  const theme = useShellStore((s) => s.theme);
  const tokens = mergeTokens(theme === 'night' ? nightMapTokens : lightTokens, THEME_OVERRIDE);
  const palette = tokens.palettes[CATEGORY_PALETTE];
  const items = [
    { category: 'food', color: palette[CATEGORY_CODE.food] },
    { category: 'attractions', color: palette[CATEGORY_CODE.attractions] },
  ] as const;

  return (
    <ul aria-label="Marker colors" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map(({ category, color }) => (
        <li key={category} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: '0.75rem',
              height: '0.75rem',
              borderRadius: '50%',
              backgroundColor: color,
            }}
          />
          {CATEGORY_LABEL[category]}
        </li>
      ))}
    </ul>
  );
}
