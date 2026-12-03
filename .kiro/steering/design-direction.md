---
inclusion: fileMatch
fileMatchPattern: ["**/*.tsx", "**/*.css", "**/tokens.ts"]
---
# Design direction: "Desert Modern"

Mood: sunbaked Sonoran warmth with mid-century signage confidence. It should feel like Phoenix.
Sunblock is civic, respectful, and asset-based. Detours is playful.
This file sets visual rules. Scope still comes from `sprint-scope.md`; structure rules from `structure.md`.

## Token ownership
- `skeleton/src/ui/tokens.ts` ships the token **structure** and **generic neutral defaults** only. No app names, no app accents.
- Each app supplies its accent, palettes, and basemap tweaks through `config.theme` (a `DeepPartial<DesignTokens>` override).
- Components read themable values from `--cl-*` CSS custom properties (written by `applyTokens`) or from merged tokens. Never from `lightTokens`/`nightMapTokens` directly.
- `MapShell` takes basemap style URLs and paint overrides from the merged tokens, so app overrides reach the map.

## Color roles
| Role | Light | Night |
|---|---|---|
| `bg` (sand / desert-night plum) | `#f7efe4` | `#1b1420` |
| `surface` | `#fffaf3` | `#251c2b` |
| `text` | `#2a1f17` | `#f3e9dc` |
| `textMuted` | `#6b5a4c` | `#bcaea0` |
| `border` | low-contrast warm neutral | low-contrast plum neutral |
| `accent` (skeleton default) | neutral, AA-safe | neutral, AA-safe |
| `danger` | errors only | errors only |
| `info` / `notice` | demo-mode banner and neutral notices | same |

Per-app accents (override `color.accent`):
- Sunblock "shade teal": `#0f6c73` light, `#5fd0cf` night.
- Detours "sunset coral": `#a83506` light, `#ff9466` night.

Palettes:
- Sunblock priority: warm, color-blind-safe sequential ramp (e.g. light sand → deep terracotta). Canopy: green sequential ramp. Demographic layers (income, % people of color): `cividis` or `blues`. **Never red or warm "alarm" ramps for demographic layers.**
- Detours categories and days: Okabe-Ito categorical palette (`#E69F00`, `#56B4E9`, `#009E73`, `#F0E442`, `#0072B2`, `#D55E00`, `#CC79A7`, `#000000`). Never a sequential ramp for categorical data.

## Contrast (WCAG 2.2 AA, both themes)
- `text`, `textMuted`, `accent` against `surface` and `bg`: ≥ 4.5:1.
- Non-text graphics (focus rings, borders that carry meaning, legend swatches against the card, markers against the basemap background): ≥ 3:1.
- A property test over every token pair enforces this. If a pair fails, change the token, not the test.
- Panel text contrast never depends on the map: card surfaces are ≥ 92% opaque.

## Type
- Display / headings: **Bricolage Grotesque**. UI and body: **Inter**. Loaded with a Google Fonts `<link>` in each app's `index.html` (no npm package). System sans-serif fallback.
- Numbers (scores, minutes, counts, table cells): `font-variant-numeric: tabular-nums`.
- Scale (size / line height): `sm` 12/16, `md` 14/20, `lg` 18/26, `xl` 24/32, `display` 32/38. Root font size stays 16px browser default.
- Map labels keep OpenFreeMap glyphs (Noto). Fonts style UI only.

## Spacing, radii, elevation
- Spacing: 4 / 8 / 12 / 16 / 24 / 32 px (`xs`…`2xl`). Use tokens, not literals.
- Radii: `sm` 4px (chips, inputs), `md` 8px (buttons, rows), `lg` 16px (cards, sheet).
- Elevation tokens: `card` soft shadow (e.g. `0 8px 24px rgb(0 0 0 / 0.12)`), `raised` for tooltips and popovers. Night shadows use darker, larger blur.
- Glass: `backdrop-filter: blur(12px)` on a ≥ 92% opaque surface. Without `backdrop-filter` support, the opaque surface alone must still pass contrast.

## Layout
- Full-bleed map. Panels are floating cards over the map: 16px corners, `card` shadow, collapsible by a button with `aria-expanded`.
- Under 768px: one bottom sheet with peek / half / full heights, switched by a keyboard-operable handle button. CSS only, no gesture library.
- Camera fly-to and fit use padding so the feature is not hidden behind cards or the sheet.

## Motion
- Durations: `fast` 150ms (hover, chips), `base` 250ms (cards, sheet), `slow` 600ms (camera, signature moments). Pin stagger ≈ 80ms.
- Under `prefers-reduced-motion: reduce`: all transitions and animations are off, the camera uses `jumpTo` (zero duration), staggered reveals appear at once, shimmer is static.

## Map styling
- Basemap: OpenFreeMap Positron (light) and Dark (night). Tweaks are runtime `setPaintProperty` calls on every `style.load`, driven by a token map of layer id → paint values. No self-hosted style JSON.
  - Light: sand land, muted turquoise water, sage parks, white roads.
  - Night: background shifted toward plum.
  - Basemap stays low-chroma so data layers carry the color.
- Keep OpenFreeMap / OpenMapTiles / OpenStreetMap attribution on, plus every adapter attribution.
- **Layer order (bottom to top):** basemap below the first label, then **fill layers** (choropleth, runtime-value) inserted **below the first symbol (label) layer** so labels stay readable over fills, then basemap labels, then the **data-top tier** (point markers, icons, clusters, the area outline), then the **overlay tier** (app paths, route patterns, pins and their numbers), then hover, then selection highlights. Everything except fills draws **above all basemap layers**, roads and labels included, so markers and paths are never hidden under street lines. With fills only (no data-top or overlay layers), hover and selection stay just below the first label.
- Fills: opacity ≈ 0.7, thin outline in `border`.
- Selection: thick `accent` line over a wider halo/casing (surface-colored, soft `line-blur` glow). Selected points enlarge and get a ring.
- Hover: thinner outline or slight point enlarge, plus a pill tooltip (`raised` elevation, `md` type).
- Points: optional icons registered with `map.addImage`, optional text labels, clustering at low zoom. Marker stroke uses `surface` for separation.
- Legend: floating card with a stepped bar (one block per class, plus "No data") and layer chips.

## Icons
- Small inline SVG set in the codebase, `currentColor` fill, `aria-hidden="true"` when decorative and paired with text. No icon dependency.

## Theme characters: Boneyard (night) and Bloom (light)
Each Theme gets a playful character layered on the Desert Modern tokens. The night Theme is **Boneyard**: bones joined by cartilage (a pun on "Cartolage" and on the package being "the skeleton"), moons, cobwebs, fog, ghosts. The light Theme is **Bloom**: green and botanical, with leaves, vines, and Sonoran wildflowers. Both apps are fully themed, including map icons and Sunblock recommendation badges.

Ornaments come from a per-Theme `Ornament_Set` (role → inline SVG). Roles: `brandMark`, `themeToggleIcon`, `divider`, `loader`, `emptyState`, `errorState`, `legendSegment`, `connectorPattern`, `clusterMarker`, `tooltipCap`, `noDataHatch`. Apps may override any role; omitted roles use the skeleton default. Map ornaments are rasterized via canvas and registered with `map.addImage` on every `style.load`; if that fails, the layer falls back to its plain style with no user-facing error.

### Shared chrome (skeleton defaults)
| Role | Boneyard (night) | Bloom (light) |
|---|---|---|
| Divider | bone | vine |
| Legend segments | vertebrae joined by cartilage discs | leaves on a stem |
| Connector pattern (paths, outlines) | bone and cartilage | vine and leaf |
| Theme toggle | moon | sun and flower |
| Loader | rattling bones | sprouting seed |
| No-data hatch | cobweb | seed dots |
| Map edge (optional) | fog vignette, outer 10% only, `pointer-events: none` | none |

### Sunblock
| Element | Boneyard (night) | Bloom (light) |
|---|---|---|
| Plant trees | friendly haunted tree | blooming palo verde |
| Rooftop solar | moonlit panel with bat | sunflower panel |
| Both | haunted tree plus panel | palo verde plus panel |
| Built shade | cobwebbed ramada | vine-covered ramada |
| Protect existing canopy | tree guarded by a lantern ghost | palo verde ringed with wildflowers |
| Not enough data | ghost question mark | seed packet |
| Phase 1–3 headers | crescent, half, full moon | seed, sprout, bloom |
| Score receipt bar | bones joined by cartilage (assemble ≤ 600 ms) | stem segments with leaves (grow ≤ 600 ms) |
| City summary tiles | lantern frame | planter frame |

### Detours
| Element | Boneyard (night) | Bloom (light) |
|---|---|---|
| Food icon | cauldron | prickly-pear plate |
| Attractions icon | lantern ghost | saguaro blossom |
| Stop pins | bone tags | flowers with Day_Color petals |
| Route lines | Day_Color bone segments, cartilage disc at each stop | Day_Color vine with leaves |
| Travel chips | small bone | leaf |
| Day 1–3 headers | crescent, half, full moon | morning, midday, evening blooms |
| Conflict flag | cobwebbed hourglass | wilting flower |
| Pin drop | pin rises with a ≤ 10° rattle, ≤ 400 ms per pin, inside the 80 ms stagger | pin blooms open, same timing |

### Skeleton vs app motifs
- Skeleton default ornaments use only generic words: bone, cartilage, vertebra, moon, cobweb, fog, leaf, vine, stem, seed, flower, petal.
- App-specific motifs (haunted tree, palo verde, cauldron, saguaro, prickly pear, ramada, lantern ghost) live in `apps/`, supplied through `Ornament_Set` overrides or app components.

### Respect rule
- Spooky decorates the tool, never residents or neighborhoods.
- No skull or bone icon inside or next to any demographic value (income, % people of color).
- No themed copy in tract, recommendation, or demographic text (no "dead", "haunted", "dying", "cursed", "graveyard").

### Ornament accessibility
- Every ornament is `aria-hidden="true"`, outside the tab order, and never changes existing visible text or accessible names.
- Ornaments never change data colors, data order, segment counts, or labels. The legend ornament changes segment shape only.
- Text drawn on ornaments (cluster counts, stop numbers): ≥ 4.5:1 against the ornament fill. Use dark text on light Day_Colors such as Okabe-Ito yellow.
- Icon and frame strokes that carry meaning: ≥ 3:1 against the adjacent background. Stop pin outlines: ≥ 3:1 against the basemap background.
- Icons in one set have distinct silhouettes, so meaning survives grayscale. A text label always sits next to the icon.
- Reduced motion: loader, toggle morph, pattern growth, receipt assembly, and pin drop show their end state with no animation.
- Budget: the fog vignette, theme-toggle morph, and pattern growth animation are built and independent of each other. Each can be dropped on its own if a later budget calls for it.

## Do
- Put every themable value in tokens; style with classes and `--cl-*` variables.
- Pair color with a text label, icon, number, or pattern. Color is never the only carrier of meaning.
- Give every interactive element a visible `:focus-visible` ring (`accent`, 2px, offset 2px) and a target ≥ 24×24 CSS px.
- Offer a non-drag alternative (buttons or select) for every drag interaction.
- Keep Tripadvisor attribution, bubble images, listing links, and "Demo ratings" labels visible wherever that data appears.
- Use respectful, asset-based wording in Sunblock. No causal claims.
- Supply ornaments as inline SVG through the per-Theme `Ornament_Set`; mark them `aria-hidden="true"` and keep the text label next to every themed icon.
- Give each icon in a set a distinct silhouette, and check ornament text (≥ 4.5:1) and meaningful strokes (≥ 3:1) in both Themes.
- Provide a plain fallback (solid line, plain circle, flat fill) for every map ornament.
- Show the end state immediately under `prefers-reduced-motion: reduce`.

## Don't
- No app names or app-domain words in `skeleton/` (see `structure.md`).
- No inline `style={{...}}` for themable values (colors, spacing, radii, fonts, shadows). Inline styles are allowed only for computed geometry (e.g. dnd-kit transforms).
- No styling via `aria-label` attribute selectors. Use classes.
- No red or alarm palettes for demographic layers. No `danger` color for the demo-mode banner.
- No fill layers above labels. No point markers, icons, clusters, paths, pins, outlines or highlights below any basemap layer.
- No new UI framework, CSS framework, icon, animation, or gesture npm dependency.
- No animation that ignores `prefers-reduced-motion`.
- No app-specific motifs (haunted tree, palo verde, cauldron, saguaro) in `skeleton/`; skeleton ornaments use generic words only.
- No spooky or floral motif describing residents or neighborhoods: no skull or bone next to demographic values, and no themed words in tract, recommendation, or demographic text.
- No ornament that changes data colors, order, labels, visible text, or accessible names, or that enters the tab order.
- No icon that is the only carrier of meaning.
