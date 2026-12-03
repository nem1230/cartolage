import { CATEGORY_CODE, CATEGORY_LABEL } from '../adapters/place-item';
import { CategoryIcon } from './DetoursIcons';

/**
 * Marker color key. The text is the Category cue; the swatch is decoration only.
 * The swatch color comes from the `--cl-categorical-N` token through the class
 * `detours-key-swatch-N` in index.css, so it follows the Theme with no inline style.
 */
export function CategoryKey() {
  const items = [
    { category: 'food', index: CATEGORY_CODE.food },
    { category: 'attractions', index: CATEGORY_CODE.attractions },
  ] as const;

  return (
    <ul aria-label="Marker colors" className="detours-key">
      {items.map(({ category, index }) => (
        <li key={category} className="detours-key-item">
          <span aria-hidden="true" className={`detours-key-swatch detours-key-swatch-${index}`} />
          <CategoryIcon category={category} />
          {CATEGORY_LABEL[category]}
        </li>
      ))}
    </ul>
  );
}
