# Kiroween 2026: Project Context & Kickoff Brief

> **What this file is:** The single source of truth for this hackathon project. It is written to be loaded into Kiro as context (see §2 for how), and to guide every decision from kickoff to submission.
>
> **Category:** Skeleton Crew
> **Deadline:** Friday, December 4, 2026 @ 2:00 PM PT. **Internal target: submit by Wednesday, December 2.**
> **Names (final, decided 2026-11-07):** The skeleton is **Cartolage** (`@cartolage/skeleton`), cartography + cartilage: the flexible tissue between your data and your map. App A is **Sunblock** (urban equity planning: sun, city blocks, and the shade that blocks the sun). App B is **Detours** (travel itinerary: the good stuff just off the main road). Repo: `cartolage`.

---

## Table of Contents

1. [The Pitch](#1-the-pitch)
2. [How to Use This File in Kiro (Day 0 Setup)](#2-how-to-use-this-file-in-kiro-day-0-setup)
3. [Hackathon Rules That Shape Everything](#3-hackathon-rules-that-shape-everything)
4. [Judging Criteria → What We Do About Each](#4-judging-criteria--what-we-do-about-each)
5. [Architecture: The Skeleton](#5-architecture-the-skeleton)
6. [App A: sunblock (Urban Equity Planning)](#6-app-a-sunblock-urban-equity-planning)
7. [App B: detours (Travel Itinerary)](#7-app-b-detours-travel-itinerary)
8. [Repo Structure](#8-repo-structure)
9. [Tech Stack](#9-tech-stack)
10. [Kiro Feature Plan (Steering, Specs, PBT, Hooks, Agents, MCP, Powers, IDE/CLI/Web/Crew)](#10-kiro-feature-plan)
11. [Capturing Work Over Time (The Evidence System)](#11-capturing-work-over-time-the-evidence-system)
12. [Planned Experiments (Judges Reward Experimentation)](#12-planned-experiments)
13. [Timeline & Milestones](#13-timeline--milestones)
14. [Design, Accessibility & Theme](#14-design-accessibility--theme)
15. [Responsible Design for App A](#15-responsible-design-for-app-a)
16. [Deployment & Keeping Apps Alive for Judging](#16-deployment--keeping-apps-alive-for-judging)
17. [Demo Video Plan](#17-demo-video-plan)
18. [Write-up Template](#18-write-up-template)
19. [README Template](#19-readme-template)
20. [Devpost Submission Text Outline](#20-devpost-submission-text-outline)
21. [Risk Register](#21-risk-register)
22. [Open Decisions (Resolve in Week 1)](#22-open-decisions-resolve-in-week-1)
23. [Final Submission Checklist](#23-final-submission-checklist)

---

## 1. The Pitch

**One-liner:** *cartolage* is a lean, typed TypeScript template for apps that pick an area, score what's in it, and let people act on the ranking. We prove it with two very different apps built on the same bones.

**The insight that makes this a strong Skeleton Crew entry:** Both apps run the *same loop*:

```
  ┌────────────┐   ┌──────────────┐   ┌────────────┐   ┌─────────────┐   ┌──────────────────┐
  │ 1. AREA    │──▶│ 2. FETCH     │──▶│ 3. SCORE   │──▶│ 4. SHOW     │──▶│ 5. ACT           │
  │ city/radius│   │ data adapters│   │ weighted,  │   │ layers +    │   │ curate an ordered│
  │ /polygon   │   │ → GeoJSON    │   │ explainable│   │ ranked list │   │ collection/export│
  └────────────┘   └──────────────┘   └────────────┘   └─────────────┘   └──────────────────┘
```

| Loop step | sunblock (App A) | detours (App B) |
|---|---|---|
| Area | A city, divided into census tracts | A city plus an *N*-mile radius |
| Fetch | Census ACS demographics, tree canopy, rooftop solar potential | Places (food, attractions, art…) with ratings and reviews |
| Score | **Priority score** = need × canopy gap × solar opportunity | **Pick score** = quality × review recency × category match |
| Show | Choropleth layers, a "why this tract" breakdown | Category markers, a "why this pick" breakdown |
| Act | Shortlist tracts, reorder by plan phase, export CSV/GeoJSON | Drag places into day-by-day time slots, reorder, export |

The **explainable weighted scoring engine** is the core of the skeleton. One engine produces a city planner's priority map in one app and a traveler's top picks in the other. **Say this sentence in the video and the write-up.**

**Why it matters (impact story):**
- **sunblock:** Low-income neighborhoods and communities of color in US cities often have much less tree canopy, which means more heat, while also having the least access to rooftop solar. Planners have to decide where to plant trees, where to put solar, and how the two interact, since trees shade roofs. sunblock shows those trade-offs at the neighborhood level and produces a shortlist they can act on.
- **detours:** Trip planning means juggling dozens of tabs. detours takes a destination and a radius, surfaces places with strong *recent* reviews (not stale ratings from years ago), and builds a schedule you can drag and rearrange.
- **cartolage itself:** Any team building a "find, score, and plan places" app (site selection, field inspections, volunteer routing, real estate scouting) can start from cartolage instead of from scratch.

---

## 2. How to Use This File in Kiro (Day 0 Setup)

### 2.1 Put this file in the repo

```
docs/kickoff/PROJECT_CONTEXT.md   ← this file
```

Commit it in the very first commit. It shows judges that AI development started from a deliberate plan, and the criteria ask whether there was "a thoughtful strategy to AI development."

### 2.2 Don't make this file an `always` steering doc

It's long. Loading it on every message wastes context and credits. Instead:

1. Have Kiro generate the three foundation steering files (`product.md`, `tech.md`, `structure.md`) **from** this document (prompt in §2.4).
2. Create a **manual** steering file that points at this document so you can pull it in on demand:

```markdown
<!-- .kiro/steering/project-context.md -->
---
inclusion: manual
---
Full project brief. Use when making architectural, scope, or prioritization decisions.
#[[file:docs/kickoff/PROJECT_CONTEXT.md]]
```

Manual steering files can be referenced as `#project-context` in chat and also show up as a slash command.

### 2.3 Day 0 checklist (in order)

- [ ] Request the **4,000 free Kiro credits** on the Devpost Resources tab (deadline Dec 1, 12:00 PM PT, but do it today).
- [ ] Create a **public GitHub repo** (must be GitHub, not GitLab or Bitbucket). Add an **MIT** or **Apache-2.0** `LICENSE`, then confirm the license appears in the repo's **About** sidebar.
- [ ] Clone it and open it in Kiro IDE.
- [ ] Add this file at `docs/kickoff/PROJECT_CONTEXT.md`.
- [ ] Create the journal scaffolding from §11 (`docs/kiro-journal/…`).
- [ ] Commit: `chore: day 0 project brief and journal scaffolding`.
- [ ] Write your first `KIRO_LOG.md` entry (template in §11.3).
- [ ] Register for the **Devpost Build Session on Nov 11, 10:00 AM PT**.
- [ ] Join `#kiroween-hackathon` on the Kiro Discord. Note the office hours schedule.
- [ ] Click "Enter a Submission" on Devpost and save an empty draft so the form isn't a surprise later.
- [x] **Read the Official Rules** (done 2026-11-08; key points in §3.1 and §3.1a). Record them in `docs/kiro-journal/decisions/ADR-000-rules-notes.md`.
- [x] **4,000 Kiro credits received** (2026-11-08). Read §10.10 before your first Kiro session.

### 2.4 First prompts to paste into Kiro

> **Before your first prompt:** read §10.10 (credit strategy). Pick the model in the chat input for each prompt. Suggested models are noted below.

**Prompt 1: Generate foundation steering** *(Sonnet 5.5)*
```
Read #[[file:docs/kickoff/PROJECT_CONTEXT.md]].
Generate the three foundation steering docs in .kiro/steering/: product.md, tech.md, structure.md.
- product.md: the pitch, both apps (Sunblock, Detours), demo city Phoenix, target users, the shared 5-step loop, and non-goals.
- tech.md: the stack from §9 (MapLibre + OpenFreeMap, Foursquare via proxy, never Google Places/Mapbox/Leaflet),
  the geo correctness rules (§10.1), testing approach (Vitest + fast-check), the secrets policy, and this rule:
  "Don't create summary, notes, or report markdown files unless asked. Don't create extra scripts or examples beyond the task."
- structure.md: the monorepo layout from §8, and the hard rule that skeleton/ must never import from apps/.
Keep each file under ~120 lines. Prefer concrete rules over prose. Don't create any other files.
```

**Prompt 2: Create the additional steering files** listed in §10.1 (one prompt per file, review each).

**Prompt 3: Create the first spec** *(Sonnet 5.5, or Opus 5.5 for the design phase only)*
```
Create a new spec named "skeleton-core" using requirements-first.
Base it on §5 of #[[file:docs/kickoff/PROJECT_CONTEXT.md]].
Write requirements in EARS notation. Include the candidate correctness properties from §5.6
so they become property-based tests. Keep the scope to: map shell, area queries, adapter
contract, layer registry, scoring engine, collection, and app config. No app-specific logic.
```

**Prompt 4: Create hooks** (§10.4) *(cheap model)*. Use Kiro's hook UI and describe each hook in plain language, then review the generated JSON in `.kiro/hooks/`. **Automatic hooks must be shell commands. Agent-prompt hooks must be manual.**

**Prompt 5: Create custom agents** (§10.5) *(cheap model)*. You can also write the agent `.md` files by hand from §10.5 for free.

> After each prompt, **write a journal entry** (§11). The most valuable evidence comes from the first week, when you're figuring out how Kiro behaves.

---

## 3. Hackathon Rules That Shape Everything

Distilled from the Kiroween 2026 page and the **Official Rules (checked 2026-11-08)**. The Official Rules take precedence.

### 3.1 Eligibility & timing
- Only **new** projects built during the Submission Period (Oct 30 to Dec 4, 2026) are eligible. The rules say: *"Projects must be newly created by the Entrant after the start of the Hackathon Submission Period."* Your **git history is your proof**, so commit early and often (§11.6).
- Teams can have up to **3 members**. Solo entries are fine.
- An eligible project can win **one Overall Prize *or* one Category Prize**, plus any number of Bonus Prizes.
- **Judging Period: Dec 16, 2026 (1:00 PM PT) to Jan 29, 2027 (1:00 PM PT).** The project must stay *"available free of charge and without any restriction... until the Judging Period ends."* **Both apps must stay live and working until Jan 29, 2027**, about 8 weeks after you submit (§16.3).

### 3.1a Kiro usage and other tools (Official Rules)
- *"Insufficient use of Kiro will result in disqualification at the Judges' sole discretion."*
- The rules **don't mention other AI tools**. Claude is allowed for **research, planning, and writing**, but **all repo code, specs, steering, hooks, agents, and tests are built in Kiro** (ADR-007). Disclose this in the write-up (§18).
- *"Participants may use standard development resources, including frameworks, libraries, starter templates, but must disclose any other pre-existing code or work incorporated into the Project."* List any templates you start from (e.g., `pnpm create vite`) in the README.
- *"If a Project integrates any third-party SDK, APIs and/or data, Entrant must be authorized to use them in accordance with any terms and conditions or licensing requirements."* This is why `data/SOURCES.md` records licenses, and why Google Places was rejected (ADR-003).

### 3.2 Must-have submission items
| Requirement | How we satisfy it |
|---|---|
| Working app built with Kiro (IDE, CLI, Web, and/or Crew) | Built primarily in the IDE, with documented use of CLI and Web (§10.8) |
| **Public GitHub** repo with all source code, assets, and instructions needed to run it | Monorepo, one-command setup, `.env.example`, prepared demo data |
| **OSI open-source license**, detectable and visible in the repo **About** section | `LICENSE` at root. Check the sidebar after the first push. |
| **`/.kiro` directory at the repo root** showing specs, hooks, and steering. **Never gitignore it or its subfolders** (that can disqualify you). | Commit `.kiro/` from day 0. Add a CI check that fails if `.kiro` is ignored (§16.4). |
| **Skeleton Crew: 2 separate folders for the 2 apps** | `apps/sunblock/` and `apps/detours/`, with the skeleton in `skeleton/` |
| URL(s) to working app(s). Login credentials go in the Devpost form only (it's private to judges). | Two deployed URLs. No login needed (better). |
| Text description of features and functionality | §20 |
| **Demo video under 3:00**, public on **YouTube**, showing the project working on its target device. **No third-party trademarks, copyrighted music, or copyrighted material** without permission. | §17 |
| **Write-up on how Kiro was used** | §18, built from the evidence system in §11 |

### 3.3 Write-up questions judges explicitly list
Every one of these must get a real, evidence-backed answer:
1. **Kiro IDE, CLI, Web, Crew:** How did they differ, if you tried multiple?
2. **Custom agents:** Did you create or use any? In which Kiro app? How did they affect the build?
3. **Agent hooks:** Which workflows did you automate? How did hooks improve your process?
4. **Spec-driven development:** How did you structure specs? How did that improve the process? How did it compare to vibe coding?
5. **Steering docs:** How did you use steering? Which strategy made the biggest difference?
6. **MCP:** What did extending Kiro enable that would have been hard or impossible otherwise?
7. **Property-based testing:** Did PBT catch issues unit tests would miss? Which requirements did you enable it for?
8. **Kiro powers:** Which powers did you use? Any third-party tooling you wouldn't otherwise have used?

### 3.4 Prizes we're targeting
- **Best Skeleton Crew** ($5,000), the primary target.
- **Overall 1st, 2nd, or 3rd** (top 3 overall are worth more, so build to that bar).
- **Best Demo** ($1,000). Every eligible submission is considered automatically, so make the video excellent.
- **Not pursuing:** Blog, Social Blitz, or Ghost of Kiroween Past (you weren't registered in 2025).
- **Only if eligible:** Best Startup Project needs a real startup with founder confirmation, a LinkedIn profile, and a website. Best Student Project needs every team member to be a student. ~~Best Kiro Crew App~~ is cut (ADR-006: credit and time budget).

---

## 4. Judging Criteria → What We Do About Each

| Criterion | What judges ask | Our concrete plan |
|---|---|---|
| **Potential Impact** | A real problem for a real audience? Does the demo show it solved? Useful, intuitive, accessible? Would someone use it? | sunblock names a specific user (a city sustainability or urban forestry planner, or a community advocate) and ends in an **exportable shortlist** they could take to a meeting. detours solves a universal pain. Both apps meet WCAG AA, work with a keyboard, and use color-blind-safe palettes. |
| **Technological Implementation** | How thoroughly and skillfully is Kiro used? A thoughtful AI strategy? A variety of tools used to real effect? Deep understanding? Experimentation? | §10 plans *every* listed feature with a real purpose. §11 captures evidence. §12 runs deliberate experiments (spec vs vibe, steering A/B, IDE vs Web). |
| **Design** | A complete, coherent product, not a proof of concept? Intuitive, polished, intentional? | One design system shared through the skeleton, plus empty, loading, and error states, onboarding hints, responsive layout, and a "why ranked?" panel. A week of polish is reserved (§13). |
| **Innovation / Idea** | Creative and novel? Different from existing concepts? Unusual public datasets combined? | sunblock combines **demographics + tree canopy + rooftop solar** into one adjustable, explainable model, then turns the trees-shade-solar tension into a planning tool. It explicitly positions itself against American Forests' *Tree Equity Score* (§6.2). detours ranks by **review recency**, not lifetime averages. |
| **Presentation** | Does the video show the project working end to end? A clear problem, audience, and why it matters? Easy to follow? Creative and memorable? | A tight 3-minute script (§17), split-screen proof that both apps share one skeleton, and a light skeleton-crew theme. |

**Rule of thumb for every feature:** if it doesn't move one of these five rows, cut it.

---

## 5. Architecture: The Skeleton

### 5.1 Design principles
1. **Lean core, rich extension points.** The skeleton knows nothing about trees, census data, restaurants, or itineraries.
2. **One-way dependency.** `apps/* → skeleton`. **Never** `skeleton → apps/*`. This is enforced by a lint rule, steering, a hook, and a custom reviewer agent (layered enforcement makes a good write-up story).
3. **Declarative apps.** An app is mostly a config object: adapters, layers, scoring model, panels, and theme tokens, plus a few app-specific components.
4. **Explainability built in.** Every score comes with its per-factor contributions.
5. **Offline-first demo.** Every adapter has a fixture or prepared data mode so the demo never depends on a live third-party API.
6. **Typed contracts and property-tested invariants.** Core contracts are TypeScript interfaces, and core behavior is covered by fast-check properties.

### 5.2 Skeleton modules

| Module | Responsibility |
|---|---|
| `map/` | MapLibre GL wrapper: basemap, camera, layer mounting, hover and select, attribution |
| `area/` | Area queries: `bbox`, `radius` (center + miles/km), `polygon`, `adminUnits` (e.g., tracts). Geocoding interface. |
| `adapters/` | The `DataAdapter` contract, registry, caching, fixture mode, and contract test kit |
| `layers/` | Layer registry: choropleth, points, clusters, heat, and outlines, plus legend generation |
| `scoring/` | Weighted, normalized, explainable scoring engine with user-adjustable weights |
| `collection/` | Ordered, user-curated collection: add, remove, reorder, group into buckets, export |
| `ui/` | Shell layout, side panel, ranked list, "why ranked?" breakdown, weight sliders, design tokens, theme |
| `config/` | `defineApp()` plus config validation |
| `testing/` | Shared fast-check generators (coordinates, polygons, feature collections), adapter contract tests |

### 5.3 Core contracts (sketch; Kiro will refine these in the spec)

```ts
// --- Geometry & areas -------------------------------------------------------
/** GeoJSON order is ALWAYS [longitude, latitude]. */
export type LngLat = [lng: number, lat: number];

export type AreaQuery =
  | { kind: 'bbox'; bbox: [minLng: number, minLat: number, maxLng: number, maxLat: number] }
  | { kind: 'radius'; center: LngLat; radius: number; unit: 'mi' | 'km' }
  | { kind: 'polygon'; polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon }
  | { kind: 'adminUnits'; unitType: string; ids: string[] };

// --- Data adapters ----------------------------------------------------------
export interface DataAdapter<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;                       // e.g. 'census-acs', 'google-places'
  label: string;
  attribution: string;              // shown on the map and in the export
  license?: string;
  fetch(area: AreaQuery, opts?: { signal?: AbortSignal }): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
  fixture?: () => Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>; // offline/demo mode
}

// --- Layers -----------------------------------------------------------------
export interface LayerDef {
  id: string;
  source: string;                   // adapter id or derived source id
  type: 'choropleth' | 'points' | 'clusters' | 'heat' | 'outline';
  property?: string;                // property to style by
  palette?: string;                 // design-token palette name (color-blind safe)
  legend: { title: string; format?: (v: number) => string };
  visibleByDefault?: boolean;
}

// --- Scoring ----------------------------------------------------------------
export interface ScoringFactor<F> {
  id: string;
  label: string;
  value: (feature: F) => number | null;     // null = missing data
  direction: 'higher-is-better' | 'lower-is-better';
  normalize: 'minmax' | 'percentile' | 'zscore-clamped' | 'none';
  defaultWeight: number;                    // >= 0
  explain?: (raw: number) => string;        // human text for the breakdown panel
}

export interface ScoringModel<F> {
  id: string;
  factors: ScoringFactor<F>[];
  missing: 'exclude-factor' | 'penalize' | 'exclude-item';
}

export interface ScoredItem<F> {
  item: F;
  score: number;                            // 0..100
  rank: number;                             // 1..n (stable tie-break)
  contributions: { factorId: string; normalized: number; weight: number; points: number }[];
}

// --- Collection (the "act" step) --------------------------------------------
export interface Collection<T> {
  buckets: { id: string; label: string; itemIds: string[] }[];  // e.g. plan phases or days
  items: Record<string, T>;
}

// --- App definition ---------------------------------------------------------
export interface AppConfig<F> {
  id: string;
  title: string;
  initialArea: AreaQuery;
  adapters: DataAdapter[];
  layers: LayerDef[];
  scoring: ScoringModel<F>;
  collection: { bucketLabel: string; defaultBuckets: string[]; exporters: ('csv' | 'geojson' | 'ics' | 'json')[] };
  panels?: Record<string, React.ComponentType<any>>; // app-specific UI slots
  theme?: Partial<ThemeTokens>;
}

export function defineApp<F>(config: AppConfig<F>): AppConfig<F>;
```

### 5.4 The "skeleton proof" metrics (track and report these)
- Skeleton lines of code vs each app's lines of code (`cloc`). Aim for apps that are mostly config plus a few components.
- Number of skeleton files each app touches: **target zero modifications** to skeleton code to make either app.
- Time to build a third mini app (§12, experiment E5).

### 5.5 Skeleton spec: candidate requirements (EARS)

- **R1 Area:** WHEN an app supplies a radius query THE SYSTEM SHALL return only features whose geodesic distance from the center is ≤ the radius in the requested unit.
- **R2 Adapter contract:** WHEN an adapter's `fetch` resolves THE SYSTEM SHALL validate that the result is a GeoJSON FeatureCollection with `[lng, lat]` coordinates in valid ranges, and IF validation fails THEN THE SYSTEM SHALL surface a typed error naming the adapter.
- **R3 Fixture mode:** WHILE `VITE_DATA_MODE=fixture` THE SYSTEM SHALL serve every adapter from its fixture without network calls.
- **R4 Scoring range:** THE SYSTEM SHALL produce scores in [0, 100] for every scored item.
- **R5 Explainability:** THE SYSTEM SHALL return per-factor contributions whose points sum to the item's score (within 0.01).
- **R6 Weights:** WHEN the user changes a factor weight THE SYSTEM SHALL re-rank items within 100 ms for up to 5,000 items.
- **R7 Collection:** WHEN the user reorders or moves an item between buckets THE SYSTEM SHALL preserve the set of items exactly (no loss, no duplication).
- **R8 Export:** WHEN the user exports a collection THE SYSTEM SHALL include source attributions for every adapter used.
- **R9 Boundary:** THE SYSTEM SHALL contain no imports from `apps/` inside `skeleton/` (enforced in CI).
- **R10 Accessibility:** THE SYSTEM SHALL make every interactive control, including list reordering, operable by keyboard alone.

### 5.6 Skeleton: candidate correctness properties (for PBT)

| # | Property | Requirement |
|---|---|---|
| P1 | For any center, radius > 0, and set of points, every point returned by the radius filter has haversine distance ≤ radius (+ε), and every excluded point has distance > radius (−ε). | R1 |
| P2 | Unit round-trip: converting miles → km → miles returns the original within 1e-9 relative error. | R1 |
| P3 | Haversine distance is symmetric, non-negative, and zero only for identical points. | R1 |
| P4 | For any feature collection with coordinates in range, contract validation passes. For any with lat ∉ [-90, 90] or lng ∉ [-180, 180], it fails. **Swapped [lat, lng] for non-trivial points should be caught where detectable.** | R2 |
| P5 | For any items and non-negative weights (not all zero), all scores are in [0, 100]. | R4 |
| P6 | Contribution points sum to the score (±0.01). | R5 |
| P7 | **Monotonicity:** increasing a "higher-is-better" factor's raw value for one item, all else equal, never lowers that item's score. | R4/R5 |
| P8 | Scaling all weights by a positive constant does not change the ranking. | R6 |
| P9 | Ranking is deterministic, with a stable tie-break by id. | R6 |
| P10 | Any sequence of reorder or move operations preserves the multiset of item ids. | R7 |
| P11 | CSV and GeoJSON exports round-trip (export → parse) with the same ids and order. | R8 |

---

## 6. App A: sunblock (Urban Equity Planning)

### 6.1 Users & core job
- **Primary user:** City sustainability office, urban forestry division, or planning department analyst.
- **Secondary user:** A community advocacy group building a case for investment in their neighborhood.
- **Core job:** *"Show me which neighborhoods most need trees and/or solar investment, explain why, and give me a shortlist I can bring to a meeting."*

### 6.2 Positioning vs existing tools (cover this in the write-up and video)
- **American Forests' Tree Equity Score** ([treeequityscore.org](https://treeequityscore.org/)) already scores neighborhood canopy against equity factors. **Acknowledge it openly.** Judges check "does the project differ from existing concepts?"
- **What sunblock adds:**
  1. **Solar opportunity** alongside canopy. The **trees-versus-rooftop-solar tension** (trees shade roofs) becomes a planning decision instead of being ignored.
  2. **Adjustable, transparent weights.** Planners can apply their own priorities and see exactly why each tract ranks where it does.
  3. **An action output.** Planners can shortlist tracts, group them into phases ("Phase 1: plant", "Phase 2: solar", "Both"), and export.
  4. **Recommendation type per tract:** *Plant trees* / *Rooftop solar* / *Both (with siting guidance)* / *Protect existing canopy*.

### 6.3 Key modeling decision: solar *potential*, not raw irradiance
Raw solar irradiance barely changes from one neighborhood to the next within a city, so mapping it would look flat and mean little. What actually varies is **rooftop solar potential**, which depends on roof area, orientation, and **shading, much of it from trees**. Model and label it honestly:

```
solar_opportunity(tract) ≈ usable_roof_area × baseline_irradiance × (1 − shading_factor)
```

Show the methodology in-app (an "About the data" drawer) and in the README. **Credibility is part of impact.**

### 6.4 Candidate data sources (verify availability, license, and coverage on Day 1–3)

> Some US federal environmental-justice tools were taken offline or changed in 2025. **Confirm every source is live and license-compatible before designing around it**, and record each in `data/SOURCES.md` (URL, license, date retrieved, transformations).

| Layer | Candidate sources | Notes |
|---|---|---|
| Tract boundaries | US Census TIGER/Line or Cartographic Boundary files | Tract GEOID is the join key |
| Demographics | **Census ACS 5-year** via the Census Data API (free key): median household income, % below poverty, race/ethnicity, % renters, % age 65+ | ACS has **margins of error**. Show them, or at least note them. |
| Tree canopy | City open-data canopy layers (many large cities publish these); NLCD/USFS Tree Canopy Cover; Meta & WRI high-resolution global canopy height map | Choose by resolution and coverage for the demo city |
| Equity benchmark (optional) | Tree Equity Score data | Use for **validation/comparison** only if the license allows. **Note (2026-11-07):** TES now also includes **shade data** (trees vs buildings at noon, 3 pm, 6 pm), so Sunblock's differentiation is solar + the trade-off + weights + shortlist, not "shade mapping." |
| Rooftop solar | NREL PVWatts API (free key) for kWh estimates; NREL NSRDB for baseline irradiance. ~~Google Solar API~~ (per-building only, no bulk download, $75 per 1,000 Data Layers calls) | Simplest credible approach: PVWatts for baseline kWh/kW plus roof area from building footprints, discounted by a canopy shading factor |

> **Research done 2026-11-07:** See `data/SOURCES.md` and ADR-002 to ADR-004. **Demo city: Phoenix, AZ.** Primary canopy: Meta/WRI CHMv2 (CC BY 4.0), validated against the City of Phoenix tract canopy layer. Solar: the ADR-004 model.
| Building footprints | Microsoft Global ML Building Footprints; OpenStreetMap | For roof area per tract |
| Heat (stretch) | Landsat land surface temperature | Strengthens the canopy story (heat islands) |
| Social vulnerability (optional) | CDC/ATSDR SVI | **Verify current availability** |

### 6.5 Data pipeline (offline, reproducible)
- Lives in `data/pipelines/sunblock/`, run via Kiro CLI or scripts (a good "why CLI" story).
- Output: a single `sunblock-<city>.pmtiles` or simplified GeoJSON, plus a `tracts.json` attribute table, committed or hosted as static assets.
- Every run writes a `manifest.json` (sources, retrieval dates, row counts, checksums).
- **PBT/contract tests on the output:** every tract has a GEOID, percentages fall in [0, 100], no NaN slips through, and the geometry is valid.

### 6.6 Priority scoring model (default weights, user adjustable)

| Factor | Direction | Default weight |
|---|---|---|
| Median household income | lower → higher priority | 0.25 |
| % below poverty | higher → higher priority | 0.15 |
| % people of color | higher → higher priority | 0.15 |
| Canopy gap (target canopy − current canopy) | higher → higher priority | 0.25 |
| Solar opportunity | higher → higher priority | 0.15 |
| Heat (stretch) | higher → higher priority | 0.05 |

**Recommendation logic** (app-specific, not in the skeleton). This is an example rule set to refine in the spec:
- High canopy gap + low roof potential → **Plant trees**
- Low canopy gap + high roof potential → **Rooftop solar**
- High gap + high potential → **Both**: plant along streets and in parks and the south and west edges of parcels, and keep roofs clear
- Already high canopy → **Protect existing canopy**

### 6.7 Features (MVP → stretch)
**MVP**
- Choropleth layers: priority score, income, % people of color, canopy %, solar opportunity
- Tract click opens a "why this tract" breakdown (factor contributions, raw values, MOE note)
- Weight sliders with live re-ranking, plus a "reset to defaults" button
- Ranked tract list. Add to shortlist, group into phases, reorder, export CSV/GeoJSON
- "About the data" drawer with sources, methodology, and limitations

**Stretch**
- Scenario mode: "If we plant X trees in tract Y, canopy rises to Z%, and the priority score drops to W"
- Heat layer
- A printable one-page PDF tract brief

### 6.8 sunblock spec: candidate requirements & properties
- WHEN the user selects a tract THE SYSTEM SHALL display each factor's raw value, normalized value, weight, and point contribution.
- WHEN data for a factor is missing for a tract THE SYSTEM SHALL label it "no data" and apply the model's missing-data policy visibly.
- THE SYSTEM SHALL assign exactly one recommendation type to every tract that has a score.
- WHEN the user exports a shortlist THE SYSTEM SHALL include GEOID, name, score, rank, recommendation, phase, and data attributions.
- **Properties:**
  - Recommendation assignment is total (every scored tract gets one) and deterministic.
  - Lowering income (all else equal) never lowers priority.
  - Raising current canopy toward the target never raises the canopy-gap contribution.
  - Pipeline outputs have percentages in [0, 100] and unique GEOIDs.

---

## 7. App B: detours (Travel Itinerary)

### 7.1 Users & core job
- **User:** A traveler planning a 1–5 day trip.
- **Core job:** *"I'm going to <city> and I'm willing to travel <N> miles out. Show me what's actually great right now (food, attractions, art, nature, nightlife), build me a schedule, and let me rearrange it."*

### 7.2 Flow
1. Enter a destination, radius (miles), dates, interests (category toggles and weights), and pace (relaxed / balanced / packed).
2. The app geocodes the destination, draws the radius, and fetches places per category.
3. The **pick score** ranks places, and the "why this pick" panel shows the factors.
4. **Auto-build itinerary:** fill day buckets by category mix, opening hours, and geographic clustering (to cut travel time).
5. **Manual control:** drag and drop to reorder within a day, move between days, pin, or remove. Swap in alternates from the ranked list.
6. Export as `.ics` calendar, JSON, or a shareable link (stretch).

### 7.3 Data sources & constraints (read the terms before designing)
| Need | Candidates | Constraints to verify |
|---|---|---|
| Geocoding | Nominatim (OSM), Photon, or the places provider's geocoder | Nominatim allows at most 1 request/second and requires a valid User-Agent. Don't bulk geocode. |
| Places + ratings + reviews | **Foursquare Places API (chosen, ADR-003)**: `rating` (0–10), `stats`, `tips[]` with `created_at` (for recency), `hours`, `price`, `popularity` | These are Premium fields, $18.75 per 1,000 calls. Generally only `fsq_place_id` may be stored. Read the Visual Crediting Policy. **Set caps in the proxy.** |
| | **FSQ OS Places** (Apache 2.0 open dataset) | Fixture/demo mode POIs, paired with **clearly labeled synthetic** ratings and tips |
| | ~~Google Places API (New)~~ | **Rejected.** Its terms forbid using Places content "in conjunction with a non-Google map," and Cartolage uses MapLibre. |
| | ~~Yelp Fusion API~~ | Rejected (paid plans) |
| | OpenStreetMap / Overpass | Free POIs, but **no ratings**. Useful as a fallback or "hidden gems" layer. |
| Travel time between stops | MVP: haversine × mode speed estimate; stretch: a routing API | Label estimates as estimates |

**Architecture rule:** API keys live **only** in a serverless proxy (e.g., Netlify Functions). The browser never sees them. The proxy also rate-limits and caches within what the provider's terms allow.

**Demo resilience:** Ship a **fixture mode** so judges can always use the app even if quotas run out. Foursquare's terms generally don't allow storing API results, so build fixtures from **FSQ OS Places** POIs (Apache 2.0) for Phoenix plus a radius, paired with **synthetic ratings and tips that are clearly labeled "demo data" in the UI**. Never save real Foursquare API responses as fixtures.

### 7.4 Pick scoring model
- **Quality:** Foursquare gives an aggregate `rating` (0–10) and `stats.total_ratings` (*n*), not per-review stars. Use a **Bayesian average** so a 10.0 from 3 ratings doesn't outrank a 9.2 from 2,000:
  `bayes = (C·m + n·r) / (C + n)`, where *r* is the place's rating, *m* is the category's prior mean, and *C* is a confidence constant.
- **Recency:** Use `tips[].created_at`. Score = sum of exponential decay weights over tip ages (e.g., a half-life of 180 days), normalized. It measures how active and current the place is. If a place has no tips, show a "limited recent reviews" badge and fall back to quality only.
- **Category match:** The user's interest weights.
- **Distance penalty:** Light, so far-but-great places still appear while near-and-great places get a bump.
- **Open during trip:** A hard filter if hours are known and none overlap the trip.

### 7.5 Itinerary scheduler (app-specific, not skeleton)
- Inputs: ranked places, number of days, day start and end times, pace, category mix, and an estimated visit duration per category.
- Algorithm (MVP): Greedily pick top-ranked places while respecting category mix. Cluster by proximity per day (k-means or a simple grid). Order within a day by nearest neighbor. Fit to time slots using opening hours.
- Manual edits always win. Re-running "auto-fill" only fills empty slots and never moves pinned items.

### 7.6 detours spec: candidate requirements & properties
- WHEN the user sets a radius THE SYSTEM SHALL only suggest places within that radius.
- WHEN the user drags an item to another day THE SYSTEM SHALL recompute that day's times and flag any conflicts (closed, overlapping, or past the end of the day).
- IF a place has fewer than *k* reviews THEN THE SYSTEM SHALL show a "limited reviews" badge.
- THE SYSTEM SHALL show provider attribution wherever provider data appears.
- **Properties (strong PBT candidates):**
  - All scheduled items fall within the radius.
  - No two items in a day overlap in time after scheduling.
  - Each day's items fit inside the day's start and end window, or the overflow is flagged.
  - Any sequence of drag operations preserves the set of places (no loss or duplication).
  - Pinned items never move when auto-fill runs.
  - The Bayesian average always falls between the prior mean and the raw mean.
  - With equal ratings, more recent reviews never produce a lower recency score.

---

## 8. Repo Structure

```
/
├── .kiro/                          ← NEVER gitignore. Judges inspect this.
│   ├── steering/
│   │   ├── product.md              (always)
│   │   ├── tech.md                 (always)
│   │   ├── structure.md            (always)
│   │   ├── skeleton-contract.md    (fileMatch: skeleton/**, apps/**)
│   │   ├── geo-correctness.md      (fileMatch: **/area/**, **/geo/**, **/scoring/**, data/**)
│   │   ├── data-sources.md         (fileMatch: data/**, **/adapters/**)
│   │   ├── design-system.md        (fileMatch: **/*.tsx, **/*.css)
│   │   ├── testing.md              (fileMatch: **/*.test.ts, **/*.property.test.ts)
│   │   ├── equity-ethics.md        (fileMatch: apps/sunblock/**)
│   │   ├── project-context.md      (manual → this file)
│   │   ├── journal.md              (manual → /journal)
│   │   └── writeup.md              (manual → /writeup)
│   ├── specs/
│   │   ├── skeleton-core/          requirements.md, design.md, tasks.md
│   │   ├── sunblock/
│   │   ├── sunblock-data-pipeline/
│   │   └── detours/
│   ├── hooks/                      *.json
│   ├── agents/                     *.md
│   └── settings/
│       └── mcp.json                ← no secrets! use env var references
├── skeleton/                       ← the cartolage package
│   ├── src/{map,area,adapters,layers,scoring,collection,ui,config,testing}/
│   ├── package.json
│   └── README.md                   ← "How to build an app on cartolage"
├── apps/
│   ├── sunblock/                  ← App A (separate folder, as the rules require)
│   │   ├── src/{config.ts,adapters/,panels/,recommendation/}
│   │   ├── netlify/functions/      (if needed)
│   │   └── README.md
│   └── detours/                ← App B
│       ├── src/{config.ts,adapters/,panels/,scheduler/}
│       ├── netlify/functions/places-proxy.ts
│       └── README.md
├── examples/
│   └── third-app/                  ← stretch: a ~50-line app proving versatility (§12, E5)
├── data/
│   ├── pipelines/sunblock/
│   ├── fixtures/{sunblock,detours}/
│   └── SOURCES.md
├── docs/
│   ├── kickoff/PROJECT_CONTEXT.md  ← this file
│   ├── kiro-journal/               ← evidence system (§11)
│   ├── architecture.md
│   └── WRITEUP.md                  ← assembled at the end (§18)
├── scripts/
│   ├── kiro-stats.mjs              ← counts evidence for the write-up (§11.7)
│   └── check-kiro-not-ignored.mjs
├── .github/workflows/ci.yml
├── .env.example
├── LICENSE
├── pnpm-workspace.yaml
└── README.md
```

---

## 9. Tech Stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) | Typed contracts are the skeleton's public API |
| Monorepo | pnpm workspaces | Apps import `@cartolage/skeleton` as a workspace package |
| Frontend | React + Vite | Fast, familiar, easy to deploy as a static site |
| Map | **MapLibre GL JS** (ADR-005) | Open source (no proprietary license or token), GPU vector rendering for live restyling of choropleths and markers, reads PMTiles directly. Trade-off: rules out Google Places (non-Google-map clause). |
| Basemap tiles | **OpenFreeMap** (no key, attribution required, no SLA), with a self-hosted **Protomaps PMTiles** extract of Phoenix as fallback | Avoid API keys and quotas. Credits: OpenFreeMap, OpenMapTiles, OpenStreetMap. |
| Static data tiles | PMTiles | Single-file hosting of sunblock layers |
| Geo math | Turf.js | Distance, buffers, point-in-polygon |
| State | Zustand | Small and simple |
| Drag & drop | dnd-kit | **Keyboard-accessible** sortable lists |
| Charts (breakdowns) | A lightweight chart lib or plain SVG | Factor contribution bars |
| Testing | Vitest + **fast-check** (PBT) + Playwright (e2e/screenshots) | PBT is a judged topic |
| Lint/format | ESLint (with `no-restricted-imports` for the boundary) + Prettier | Boundary enforcement |
| Hosting | Netlify (two sites from one monorepo) + Netlify Functions for API proxies | A Netlify **power** exists in Kiro (§10.7) |
| CI | GitHub Actions: typecheck, lint, test, the `.kiro` check, build both apps | Green badge in the README |

---

## 10. Kiro Feature Plan

> **Principle:** Use every feature for a *real* reason, and record the reason. Judges score whether a "variety of Kiro tools [was] used impactfully" and whether the project "show[s] a deep understanding of Kiro features." Checkbox usage reads as shallow.

### 10.1 Steering

**Facts (from Kiro docs):** Steering files live in `.kiro/steering/`. YAML front matter sets the inclusion mode: `always` (default), `fileMatch` (with `fileMatchPattern`), `manual` (referenced as `#name` or a slash command), or `auto` (needs `name` and `description`, and loads when the request matches). It must be the very first content in the file. Reference other files with `#[[file:path]]`. Workspace steering overrides global steering. **Custom agents do NOT load steering automatically.** Add `"resources": ["file://.kiro/steering/**/*.md"]` (or the equivalent in Markdown front matter) to each agent.

**Strategy to document:** *Layered steering.* Keep the always-on context small, add domain rules only when matching files are touched, and use manual playbooks for rituals (journal, write-up).

| File | Mode | Key content (draft) |
|---|---|---|
| `product.md` | always | Pitch, the 5-step loop, the users of each app, non-goals ("no user accounts", "no live scraping") |
| `tech.md` | always | Stack, strict TS, test commands, secrets policy ("never put keys in client code or in `.kiro/`"), offline fixture mode |
| `structure.md` | always | Folder map, package boundaries, naming conventions |
| `skeleton-contract.md` | fileMatch `skeleton/**`, `apps/**` | "The skeleton must not import from apps." "New app needs → add an extension point, never an app-specific branch in the skeleton." "Public API changes require updating `skeleton/README.md` and both apps." |
| `geo-correctness.md` | fileMatch geo/area/scoring/data | "GeoJSON is `[lng, lat]`. Never `[lat, lng]`." "Radius inputs carry explicit units." "Use haversine/Turf for distance, never Euclidean degrees." "Antimeridian and polar edge cases are out of scope but must not crash." |
| `data-sources.md` | fileMatch `data/**`, `**/adapters/**` | "Every source gets an entry in `data/SOURCES.md`." "Respect provider caching and attribution terms." "Every adapter has a fixture." |
| `design-system.md` | fileMatch `**/*.tsx`, `**/*.css` | Tokens only (no raw hex), color-blind-safe palettes, WCAG AA contrast, empty, loading, and error states required, keyboard support |
| `testing.md` | fileMatch tests | "Prefer properties for invariants; unit tests for examples." "Name property files `*.property.test.ts`." "Use shared generators from `skeleton/src/testing`." |
| `equity-ethics.md` | fileMatch `apps/sunblock/**` | Respectful, asset-based language. Show data limitations and ACS margins of error. Never imply causation from correlation. Add the green gentrification caveat (§15). |
| `journal.md` | manual (`/journal`) | Instructions for writing a journal entry (§11.3 template) |
| `writeup.md` | manual (`/writeup`) | Instructions for assembling `docs/WRITEUP.md` from the journal (§18) |

**Evidence to capture:** a before/after (experiment E2, §12) showing how a steering rule changed Kiro's output.

### 10.2 Specs (spec-driven development)

**Facts:** Specs live in `.kiro/specs/<name>/` with `requirements.md` (EARS notation), `design.md`, and `tasks.md`.

**Plan: four specs, built in order:**
1. `skeleton-core` (§5.5–5.6)
2. `sunblock-data-pipeline` (§6.5)
3. `sunblock` (§6.8)
4. `detours` (§7.6)

**How to work with specs (and capture it):**
- Start requirements-first. **Edit Kiro's generated requirements by hand** and note what you changed and why. Judges want to see you *steering* the spec, not just accepting it.
- Keep specs **alive**: when scope changes, update the spec first, then the code. Log each spec revision in the journal (`spec-rev` tag).
- Run tasks one by one at first, then in batches once you trust the output. Note when you switched and why.
- Screenshot the spec views, the task list in progress, and the requirement ↔ property ↔ task links.

### 10.3 Property-based testing (PBT)

**Facts (from Kiro docs):** Kiro extracts testable properties from EARS requirements during the design phase, links each property to its requirement and task, and generates PBT tasks (optional by default). When a property fails, Kiro shows the failing scenario, **shrinks** it to a minimal counterexample, and helps you decide whether to fix the code, the test, or the requirement.

**Plan:**
- **Turn PBT tasks on** for the skeleton (P1–P11), the sunblock pipeline and recommendation logic, and the detours scheduler and scoring.
- Use **fast-check** with shared generators in `skeleton/src/testing/generators.ts` (valid coordinates, polygons, feature collections, collections, and drag operation sequences).
- **Every PBT catch gets an entry** in `docs/kiro-journal/pbt-catches.md` (template in §11.5): the property, the shrunk counterexample, the root cause, whether a unit test would have caught it, and the fix.
- Likely catches worth hunting for: `[lat, lng]` swaps, mile/km mix-ups, division by zero in min-max normalization when all values are equal, NaN from missing data, an empty day or an item past the end of the day in the scheduler, duplicates after drag sequences, and score monotonicity breaking because of clamping.

### 10.4 Agent hooks

**Facts (from Kiro docs):** Hooks are stored as JSON in `.kiro/hooks/`. IDE triggers include **Prompt Submit, Agent Stop, Session Start, Pre Tool Use, Post Tool Use, File Create, File Save, File Delete, Pre Task Execution, and Post Task Execution**. Pre Tool Use can validate or block a tool call. Tool matchers include categories (`read`, `write`, `shell`, `web`, `spec`) and sources (`@mcp`, `@powers`, `@builtin`, `@<server>`). Actions include asking the agent (a prompt) or running a shell command. **Kiro Web sessions don't run hooks.**

**Planned hooks (create them in the IDE hook UI from these descriptions):**

| # | Name | Trigger | Action | Why (write-up angle) |
|---|---|---|---|---|
| H1 | Adapter contract check | File Save: `skeleton/src/adapters/**`, `apps/*/src/adapters/**` | Shell: `pnpm test:contracts` | Catches bad GeoJSON immediately |
| H2 | Boundary guard | File Save: `skeleton/src/**` | Shell: `pnpm lint:boundary && pnpm -r typecheck` | Keeps the skeleton generic. Both apps must still compile. |
| H3 | Secret shield | File Save: `**/*` (excluding `node_modules`, `dist`) | **Shell:** `node scripts/scan-secrets.mjs` (regex scan for API-key patterns and `.env` values in changed files; non-zero exit = warning). Back it up with a git pre-commit hook and CI secret scanning. | Security-minded AI workflow, **at zero credit cost** |
| H4 | Spec task journal | Post Task Execution | **Shell:** `node scripts/log-task.mjs` (appends timestamp, branch, and `git diff --stat` to `docs/kiro-journal/auto/task-log.md`) | **Automates evidence capture** (§11) at zero credit cost. You add the "why" in `/journal`. |
| H5 | Layer catalog sync | **Manual** (run on demand before each milestone) | Agent prompt: regenerate the "Layers & Data" tables in each app README | Docs never drift. Manual, so it doesn't bill on every save. |
| ~~H6~~ | ~~Property test reminder~~ | **Dropped** (credit cost, ADR-006) | Covered instead by spec PBT tasks and `testing.md` steering | — |
| ~~H7~~ | ~~Session start brief~~ | **Dropped** (bills every session, ADR-006) | Instead, open `KIRO_LOG.md` yourself, or ask "where did I leave off?" when needed | — |

**Cost rule (ADR-006):** Hooks that run a **shell command** don't call a model, so they're effectively free. Hooks that send an **agent prompt** bill credits every time they fire. Keep automatic hooks shell-only, and make every agent-prompt hook **manual**. Never put an agent prompt on **Agent Stop** or **File Save**. This is itself a write-up point: *"we designed hooks around a fixed credit budget."*

Have Kiro write `scripts/scan-secrets.mjs` and `scripts/log-task.mjs` on a cheap model (§10.10).

**Evidence to capture:** a screenshot or short clip of each hook firing, especially H1 or H2 catching a real problem, and H3 flagging a secret pattern. Count hook firings and catches in `metrics.md`.

### 10.5 Custom agents

**Facts (from Kiro docs):** Agents are defined in `.kiro/agents/` as Markdown (front matter config + body prompt) or JSON. Fields include `name`, `description`, `tools`, `model`, `permissions`, `resources`, and `prompt`. In the IDE, select one from the agent picker in the chat input. Agents can also run as **subagents**. Remember that steering is **not** loaded automatically, so add it under `resources`.

**Planned agents:**

```markdown
<!-- .kiro/agents/data-wrangler.md -->
---
name: data-wrangler
description: Builds and validates sunblock data pipelines. Restricted to data/ and scripts/.
tools: ["read", "write", "shell"]
resources: ["file://.kiro/steering/**/*.md", "file://data/SOURCES.md"]
permissions:
  rules:
    - capability: shell
      match: ["pnpm *", "node *", "npx tsx *"]
      effect: allow
---
You build reproducible, offline data pipelines. Work only in data/ and scripts/.
For every source: record URL, license, retrieval date, and transformations in data/SOURCES.md.
Validate outputs: unique GEOIDs, percentages in [0,100], no NaN, valid geometry, [lng,lat] order.
Never commit API keys. Prefer small, inspectable intermediate files.
```

| Agent | Purpose | Tools | Write-up angle |
|---|---|---|---|
| `data-wrangler` | ETL for sunblock. Limited to `data/` and `scripts/`. | read, write, limited shell | Scoped permissions → safer, more focused output |
| `skeleton-guardian` | **Read-only** reviewer: boundary violations, API stability, docs drift, "is this app-specific logic leaking into the skeleton?" | read | A second set of AI eyes enforcing architecture |
| `ux-critic` | Reviews components for accessibility, design tokens, empty, loading, and error states | read | Raises the Design score |
| `scheduler-prover` (optional) | Focused on detours scheduler invariants and PBT | read, write (scheduler + tests only) | Deep PBT story |

**Evidence to capture:** for each agent, one concrete case where it changed the outcome (e.g., "skeleton-guardian flagged sunblock-specific tract logic in `skeleton/scoring`. We moved it to `apps/sunblock/recommendation`."). Note **which Kiro app** you ran it in (IDE vs CLI), since the write-up asks.

### 10.6 MCP

**Goal:** Use MCP to give Kiro abilities it lacks, then explain what that made possible.

| MCP server (candidates; check availability) | Use | Write-up angle |
|---|---|---|
| GitHub | Issues and PRs, reviewing Kiro Web PRs, labels | End-to-end workflow inside Kiro |
| Playwright / browser automation | Kiro drives the running app: checks UI flows, captures screenshots for the README and video, verifies keyboard navigation | **Kiro can see and test its own UI** |
| Docs fetcher (e.g., a documentation MCP) | Pulls current docs for MapLibre, the Census API, and the Foursquare Places API | Fewer outdated-API mistakes (log examples) |
| Filesystem / data tools (optional) | Inspect large GeoJSON or CSV outputs | Faster pipeline debugging |

**Rules:**
- `.kiro/settings/mcp.json` is committed, so it must contain **no secrets**. Reference environment variables instead.
- Log each MCP server's *first meaningful win* in the journal.

### 10.7 Kiro powers

**Facts (from Kiro docs):** Powers are installable bundles (skills, MCP config, knowledge) that **activate dynamically by keywords** in your conversation. Browse them in Kiro or at kiro.dev/powers. Listed examples include Netlify, Neon, Supabase, Stripe, Figma, Postman, Datadog, and others.

**Plan:**
- **Netlify power:** deploying both apps and functions from the monorepo.
- **Browse the catalog on Day 1** for anything relevant to testing, maps, or the frontend stack. Install only what you'll actually use, and log *what each power changed*.
- **Evidence:** a note on when the power activated (which keywords), what it knew that plain Kiro didn't, and any third-party tooling you adopted because of it.

### 10.8 Kiro IDE vs CLI vs Web vs Crew

Use each where it genuinely fits, then compare them in the write-up (it's an explicit question).

| Surface | Planned use | What to observe and record |
|---|---|---|
| **IDE** (primary) | Specs, steering, hooks, interactive building, UI work, custom agents | Speed of the spec → task loop, how hooks fit the flow |
| **CLI** | sunblock data pipeline runs, bulk refactors, running `data-wrangler` from the terminal, CI-like checks | When the terminal beat the IDE, and whether steering and agents behaved the same |
| **Web** (needs a Pro plan or higher; **draws from the same 4,000 credits**) | **One or two** self-contained delegations only, enough for experiment E3: e.g., "Add CSV/GeoJSON exporters + round-trip properties." Kiro Web opens **PRs** you review. **Check that your hackathon account can use Web first** (it's listed for Pro and above). If it can't, record that in the comparison and skip it. | PR quality vs the IDE, how well steering carried over (`.kiro/steering` applies; **hooks don't run in Web**), review effort, **credits per task vs IDE** |
| **Crew** | **Cut** (ADR-006: credits and time). Mention it in the write-up as considered, with the reason. | — |

Label every Kiro Web PR `kiro-web`, and note PR numbers in the journal.

### 10.9 Vibe coding (still worth documenting)
Use chat-driven "vibe" sessions on purpose for exploratory work: map styling, animation polish, copywriting, theme tweaks. Record **why** you chose vibe over spec each time. It feeds the "how did spec compare to vibe" answer.

### 10.10 Credit strategy (4,000 credits total, ADR-006)

**What we know (as of 2026-11-08):** Kiro's FAQ says simple prompts cost under 1 credit and spec tasks usually cost more. User reports from mid-2026 put a single-file change on **Auto** at roughly 20–30 credits. One developer built 8 files (~800 lines) for ~18 credits on DeepSeek (0.25×). Cartolage plus two apps is roughly 100–140 files with tests. **All on Auto, that's about 2,500–4,000 credits, which is too tight.** With matched models, the target is **~1,500–2,500**, leaving a buffer.

**Model guide** (multipliers relative to Auto = 1×, from Kiro's models page; re-check, since they change):

| Work | Model | Multiplier |
|---|---|---|
| Writing and refining specs (requirements, design). Few calls, high impact. | Sonnet 5.5, or **Opus 5.5 only** for the `skeleton-core` design | 1.3× / 2× |
| Hard logic: scoring engine, collection invariants, scheduler, solar model, tricky PBT failures | Auto or Sonnet 5.5 | 1× / 1.3× |
| UI components, styling, tests from a clear spec, adapters, data scripts, README/docs, small scripts | **DeepSeek 3.2, MiniMax M2.5** (0.25×) or **Haiku 5.5** (0.06× under 100K tokens) | 0.06×–0.25× |
| Stuck after 2 attempts on a cheap model | Switch up to Sonnet. Don't keep retrying cheap. | — |
| One-line edits, renames, config tweaks | **By hand** | 0 |

**Rules of thumb**
1. **Steering first.** Unsteered agents create extra files (summary markdown, validation scripts) that waste credits. `tech.md` must say: *"Don't create summary, notes, or report markdown files unless asked. Don't create extra scripts or examples beyond the task."*
2. **Do boilerplate by hand:** `pnpm create vite`, installs, `tsconfig`, ESLint/Prettier config, and folder creation.
3. **Point Kiro at files** with `#File` / `#Folder` so it doesn't explore.
4. **Batch related changes** into one request. Keep each request scoped to a single spec task.
5. **Hooks:** shell-only automatic hooks; agent-prompt hooks are manual (§10.4).
6. **Kiro Web:** 1–2 delegations total (§10.8). Crew is cut.
7. **Use Claude (your subscription) for thinking and writing, not repo code** (ADR-007). That includes research, reviewing Kiro's output, explaining errors, and drafting the README, write-up, and video script.
8. **Lower reasoning effort** for routine tasks if the model picker offers it.

**Budget by phase**

| Phase | Dates | Budget | Cumulative |
|---|---|---|---|
| Steering, hooks, agents, monorepo setup | Nov 9–10 | 200 | 200 |
| Skeleton (`skeleton-core` spec + PBT) | Nov 10–15 | 850 | 1,050 |
| Sunblock + data pipeline | Nov 16–21 | 1,000 | 2,050 |
| Detours | Nov 22–28 | 850 | 2,900 |
| Polish, fixes, deploy | Nov 29–Dec 1 | 600 | 3,500 |
| **Reserve** (bugs, PBT failures, judging fixes) | — | 500 | 4,000 |

**Checkpoints:** Check the usage meter in Kiro account settings **at the end of every session**, and record it in `KIRO_LOG.md`.
- **If cumulative use is over ~1,300 by Nov 15 or ~1,600 by Nov 18:** cut stretch items in this order: E5 third app → scenario mode → heat layer → `.ics` export → shareable URLs.
- **Still over?** Upgrade to **Pro ($20/month, 1,000 credits)**, which also unlocks add-on credits at $0.04 each. Kiro's billing page says a first upgrade from Free adds 500 trial credits. Free accounts can't buy add-ons.

**Make it evidence:** Record credits **by phase and by model** in `metrics.md`. A line like *"Skeleton + 2 apps on N credits; model tiering cut cost ~X× vs Auto (experiment E7)"* is a strong answer to the judges' "thoughtful strategy to AI development."

---

## 11. Capturing Work Over Time (The Evidence System)

> **Why this matters most:** The write-up is judged on *demonstrated* understanding. Specific numbers, counterexamples, PR links, before/after diffs, and screenshots beat adjectives every time. Memory fades fast over five weeks, and evidence reconstructed on Dec 1 reads as thin. **Capture as you go, in under 5 minutes per session.**

### 11.1 Journal folder layout

```
docs/kiro-journal/
├── KIRO_LOG.md            ← human-written session log (newest at top)
├── auto/
│   └── task-log.md        ← appended automatically by hook H4
├── decisions/             ← ADRs: one short file per significant decision
│   ├── ADR-000-rules-notes.md
│   ├── ADR-001-monorepo-and-boundary.md
│   └── ...
├── prompts/               ← notable prompts saved verbatim (great or failed)
│   └── 2026-11-03-skeleton-spec-prompt.md
├── experiments/           ← one file per experiment in §12
├── pbt-catches.md         ← every property failure worth telling
├── steering-ab.md         ← before/after evidence of steering changes
├── surface-comparison.md  ← IDE vs CLI vs Web vs Crew observations
├── metrics.md             ← running numbers (updated weekly)
├── weekly/                ← weekly retros
│   └── week-1.md
└── media/                 ← screenshots and short clips (compressed, < 1 MB each)
```

### 11.2 Daily ritual (5 minutes)
1. **Start of session:** read your last `KIRO_LOG.md` entry and **note the credit meter** (start balance). Pick the model for the first task (§10.10).
2. **During the session:** when something notable happens, jot one line in a scratch note. Notable means a hook catches something, a property fails, Kiro surprises you (good or bad), a steering rule changes behavior, or you choose vibe over spec.
3. **End of session:** type `/journal` (the manual steering file) **on a cheap model** (Haiku 5.5 or DeepSeek). Kiro drafts an entry from the session, and **you edit it** (add the *why*, your honest opinion, the end credit balance, and the models used). Commit it with the code. *To save credits, you can instead write the entry yourself or draft it with Claude from your notes.*
4. **Screenshots:** take them *when the thing happens*. You can't recreate a hook firing at the right moment later. Save them to `media/` with a descriptive name (`2026-11-06-H2-boundary-guard-catch.png`).

### 11.3 `KIRO_LOG.md` entry template

```markdown
## 2026-11-03 (Mon): Session 4: Skeleton scoring engine
**Surface:** IDE (+ CLI for test runs)    **Duration:** ~2h
**Credits:** start 3,880 → end 3,760 = **120 used** (cumulative 240 / 4,000; phase budget 850)
**Models:** Sonnet 5.5 (spec design, ~70), DeepSeek 3.2 (tests + UI, ~50)
**Kiro features used:** spec, PBT, hooks(H1,H2), steering(geo-correctness), agent(skeleton-guardian)
**Commit range:** a1b2c3d..d4e5f6a    **Kiro Web PRs:** none

### What I set out to do
Implement R4–R6 of skeleton-core (scoring engine + weights).

### What happened
- Ran tasks 3.1–3.4 from the spec. Kiro generated the scoring module + 5 properties.
- P7 (monotonicity) FAILED. Shrunk counterexample: all items have the same raw value → minmax divides by zero → NaN.
  → Logged in pbt-catches.md #2. Unit tests didn't cover the all-equal case.
- H2 boundary guard fired when Kiro tried to import `sunblock/recommendation` types into the skeleton. Blocked. Moved the type behind a generic.

### Kiro behavior notes (the gold for the write-up)
- Without geo-correctness.md loaded, Kiro used Euclidean distance on degrees in an early draft (see steering-ab.md #1).
- Spec tasks were most accurate when the requirement had an explicit numeric acceptance criterion.

### Decisions
- ADR-004: scores normalized per scoring run, not globally. (Why: weights must be comparable within a city.)

### Next
Collection reorder + P10 property.

### Write-up tags
#pbt #hooks #steering #spec #agents
```

**Tag vocabulary** (used by `scripts/kiro-stats.mjs`): `#spec #spec-rev #vibe #pbt #hooks #steering #agents #mcp #powers #ide #cli #web #crew #experiment #design #a11y #data #deploy #bug #win #fail`

### 11.4 ADR template (`decisions/ADR-NNN-title.md`)

```markdown
# ADR-NNN: <Decision>
**Date:** YYYY-MM-DD   **Status:** accepted | superseded by ADR-XXX
**Context:** What forced a decision?
**Options considered:** A / B / C (one line each)
**Decision:** …
**Kiro's role:** Did Kiro propose, critique, or implement this? Link the prompt or spec.
**Consequences:** …
```

Aim for **8–15 ADRs** over the project. They show deliberate engineering judgment.

### 11.5 `pbt-catches.md` entry template

```markdown
### #N: <Short name> (YYYY-MM-DD)
- **Property:** P7 Monotonicity (skeleton-core R4/R5)
- **Shrunk counterexample:** `items=[{id:"a",v:3},{id:"b",v:3}], weights={v:1}`
- **Failure:** score = NaN (division by zero in minmax when max == min)
- **Root cause:** …
- **Would an example-based unit test have caught it?** No. Our unit tests used varied values.
- **Fix:** commit abc1234. Treat constant columns as 0.5 normalized.
- **Kiro's role:** generated the property from R4 / suggested the fix / I chose a different fix because…
```

**Target:** at least 5 well-documented catches. They give one of the most convincing write-up sections.

### 11.6 Git conventions (make the history tell the story)

- **Commit early and often.** The history is also your proof that the project is new.
- **Conventional commits** plus a `Kiro:` trailer naming the feature(s) behind the change:

```
feat(scoring): explainable weighted scoring engine

Implements skeleton-core R4–R6. Properties P5–P9 added.

Kiro: spec, pbt
Kiro-Task: skeleton-core/3.2
```

- Valid `Kiro:` values: `spec, vibe, pbt, hook, steering, agent, mcp, power, web, cli, crew, manual` (`manual` means you wrote it yourself, and honesty here builds credibility).
- **Milestone tags:** `m0-day0`, `m1-skeleton-mvp`, `m2-sunblock-mvp`, `m3-detours-mvp`, `m4-polish`, `m5-submitted`.
- **Kiro Web PRs:** label `kiro-web`, and keep Kiro's PR description. Add a review comment that summarizes your assessment.

### 11.7 Automated metrics (`scripts/kiro-stats.mjs`)

Have Kiro write this script in Phase 0 or 1 **on a cheap model**. It should output a Markdown table into `docs/kiro-journal/metrics.md`:

- **Credits by phase and by model** (parsed from the `**Credits:**` and `**Models:**` lines in `KIRO_LOG.md`)

- Commits by `Kiro:` trailer value
- Spec count, requirement count, task count (completed / total) per spec
- Property test count, plus PBT catches (count of entries in `pbt-catches.md`)
- Hook count, plus hook catches (grep `#hooks` + `#win` in the log)
- Custom agents defined and steering files by inclusion mode
- Kiro Web PRs (count, merged, changes requested), via the GitHub MCP or `gh`
- `cloc` for `skeleton/`, `apps/sunblock/`, and `apps/detours/` (the skeleton-proof ratio)
- Test count and coverage

Run it weekly and at submission. **These numbers go straight into the write-up.**

### 11.8 Weekly retro (`weekly/week-N.md`, 10 minutes every Sunday)
- What shipped (link the tags and PRs)
- Best Kiro moment, worst Kiro moment
- Which feature earned its keep and which didn't (be honest, since judges value nuance)
- Steering changes made this week, and why
- Metrics delta
- Scope changes for next week

### 11.9 Media capture checklist (grab these when they happen)
- [ ] Spec requirements view, design view, and the task list mid-execution
- [ ] Requirement ↔ property ↔ task linking (hover view)
- [ ] A PBT failure with its shrunk counterexample
- [ ] Each hook firing (especially H2 catching a boundary violation and H3 flagging a secret pattern)
- [ ] The credit usage meter at each checkpoint (Nov 15, Nov 18, submission)
- [ ] The custom agent picker with your agents, plus an agent's review output
- [ ] A Kiro Web session and the PR it opened
- [ ] The MCP Playwright run with its screenshots
- [ ] A power activating
- [ ] A steering before/after comparison
- [ ] The same feature in IDE vs CLI
- [ ] Both apps side by side

These double as **B-roll for the demo video**.

---

## 12. Planned Experiments

Judges explicitly ask "Was there experimentation?" and "How did [specs] compare to vibe coding?" Run these on purpose, and write each up in `docs/kiro-journal/experiments/`.

| ID | Experiment | Method | Record |
|---|---|---|---|
| **E1** | **Spec vs vibe** | Build two comparable small features: one via spec (e.g., CSV/GeoJSON exporters), one via vibe chat (e.g., legend component). Or build the *same* small feature both ways on throwaway branches. | Time, iterations, bugs found later, test coverage, your confidence. Include a table. |
| **E2** | **Steering A/B** | Ask Kiro for the same geo function with and without `geo-correctness.md` loaded | Paste both outputs. Note the `[lat, lng]` or Euclidean mistakes avoided. |
| **E3** | **IDE vs Web delegation** | Give the same-sized, self-contained task to Kiro Web (async PR) and to the IDE (interactive) | Wall-clock time, your active time, PR quality, review effort |
| **E4** | **Agent scoping** | Run a data task with the default agent vs `data-wrangler` | Files touched, errors, adherence to `SOURCES.md` rules |
| **E5** | **Skeleton versatility test** | Build a **third mini app** in `examples/third-app/` (e.g., a public dataset like park locations or bike-share stations) using only the skeleton, in under 1 hour with Kiro | Time taken, lines of code, **zero skeleton changes**. This is very strong evidence for the Skeleton Crew category. |
| **E6** | **PBT vs unit tests** | For one module, write example-based unit tests first, then add properties | What the properties caught that the unit tests missed |
| **E7** | **Model tiering** | Run the same small, well-specified task (e.g., one UI component or one adapter + tests) on Auto and on a 0.25× model, on throwaway branches | Credits used, iterations needed, test pass rate, code quality. This gives you the numbers behind "model tiering cut cost ~X×." |

---

## 13. Timeline & Milestones

**Re-planned 2026-11-08.** Week 1 went to planning, naming, data research, and rules (all done without Kiro credits). Coding starts **Mon Nov 9**, so the plan is about one week tighter. **Polish is built into each app phase** rather than saved for a separate week. Internal submission target: **Wed Dec 2**. Dec 3–4 is buffer only. Credit budgets per phase are in §10.10.

### Done (Nov 1–8, no credits)
- Repo, license, folder scaffolding, brief, journal, ADR-001 to ADR-007.
- Data research: Phoenix chosen, sources and licenses in `SOURCES.md`, Foursquare chosen, solar model defined.

### Phase 0 (Mon Nov 9 – Tue Nov 10): Kiro setup → `m0-kiro-setup` · budget 200
- **By hand (free):** monorepo scaffolding (`pnpm create vite` ×2, workspace, `tsconfig`, ESLint/Prettier), domain steering files (§10.1), API keys (Census, NREL, Foursquare).
- **Kiro:** generate `product.md` / `tech.md` / `structure.md` from this brief (Sonnet). Add the credit-discipline rule to `tech.md` (§10.10). Create hooks H1–H4 (all shell), agents `skeleton-guardian`, `data-wrangler`, `ux-critic`. Write `scan-secrets.mjs` and `log-task.mjs` (cheap model). CI workflow.
- Run the **E7 model tiering** test on a small task early. The result guides the rest of your model choices.

### Phase 1 (Tue Nov 10 – Sun Nov 15): Skeleton → `m1-skeleton-mvp` · budget 850
- **Nov 11, 10 AM PT:** Devpost Build Session.
- Spec `skeleton-core` (design on Opus or Sonnet, tasks on Auto or cheap models). PBT enabled.
- Map shell (MapLibre + OpenFreeMap), area queries, adapter contract + fixture mode, scoring engine, collection + exporters, design tokens and base UI. P1–P11 green.
- Experiment E2 (steering A/B).
- **Checkpoint Sun Nov 15:** cumulative credits ≤ ~1,300? First weekly retro.

### Phase 2 (Mon Nov 16 – Sat Nov 21): Sunblock → `m2-sunblock-mvp` · budget 1,000
- Spec `sunblock-data-pipeline`. Run it with `data-wrangler` via the **CLI** (experiment E4). Output PMTiles/GeoJSON for Phoenix tracts. Validate against the city canopy layer and log the correlation.
- Spec `sunblock`: layers, "why this tract" panel, weight sliders, recommendations (including built shade), shortlist with phases, export, "About the data" drawer.
- **Polish as you go:** empty, loading, and error states, plus an a11y pass with `ux-critic`.
- **Deploy Sunblock to Netlify** at the end of the phase (an early deploy surfaces problems early).
- Experiment E6 (PBT vs unit tests) on the solar model.
- **Checkpoint Wed Nov 18:** cumulative ≤ ~1,600? If not, apply the cut list (§10.10).
- **Decision Sat Nov 21:** E5 third mini app, yes or no? (Only if credits are under budget.)

### Phase 3 (Sun Nov 22 – Sat Nov 28): Detours → `m3-detours-mvp` · budget 850
- Foursquare proxy (Netlify Function) + FSQ OS Places fixture generator with labeled synthetic ratings. Use **Kiro Web** for one of these (experiment E3) if your account has Web access.
- Spec `detours`: radius search, pick score (Bayesian + recency), auto-itinerary, drag and drop across days, conflict flags, `.ics` export (cut first if tight).
- Scheduler PBT (no overlaps, preservation, pinned items). Experiment E1 (spec vs vibe).
- **Thanksgiving Thu Nov 26:** assume 1–2 lost days. Keep Detours scope at MVP.
- **Deploy Detours** by Sat Nov 28.

### Phase 4 (Sun Nov 29 – Tue Dec 1): Polish & prove → `m4-polish` · budget 600
- Cross-app polish, Playwright e2e and screenshots (MCP), basemap fallback, fixture mode as default, uptime monitor.
- README, `skeleton/README.md` ("Build an app on Cartolage in 15 minutes"), architecture diagram. **Draft these with Claude, then finalize in the repo** (ADR-007).
- E5 third mini app (only if it was a go on Nov 21).
- **Mon Nov 30:** record the video (script drafted with Claude). **Tue Dec 1:** assemble the write-up with `/writeup` plus metrics, then fill in the Devpost form.

### Ship (Wed Dec 2) → `m5-submitted`
- Final checklist (§23). **Submit.** Tag `m5-submitted`. **Freeze the deploy branch.**
- Dec 3–4: buffer for emergencies only. No new features.

### After submission (Dec 4 – Jan 29, 2027)
- Judging runs **Dec 16 to Jan 29**. Keep the apps live (§16.3). Check Foursquare usage, Netlify, and the uptime monitor on **Dec 15 and Jan 4**.

---

## 14. Design, Accessibility & Theme

### 14.1 One design system, two personalities
- The skeleton owns **design tokens** (spacing, type scale, radii, elevation, color roles) and core components.
- Each app overrides a few tokens for its personality. sunblock is calm, civic, and trustworthy, with a "dusk" palette. detours is playful and inviting, with a "lantern" palette.
- Showing **the same components re-themed** is a visual proof of the skeleton.

### 14.2 Skeleton Crew theme (light touch, memorable, never trivializing)
- Module and component names follow the anatomy theme in code and docs: *bones* (core), *joints* (extension points), *marrow* (data adapters). Keep the public API names plain and professional, and use the theme in docs, the README, and the video narration.
- A dark "night map" basemap option. Subtle skeletal line-art accents on loading and empty states (original artwork only).
- **sunblock's subject is serious.** Keep its UI respectful. The theme lives in the skeleton branding, not in the equity data.

### 14.3 Accessibility (Impact *and* Design criteria)
- WCAG 2.2 AA contrast. Color-blind-safe sequential and diverging palettes. Never use color alone (add patterns and labels in legends).
- Full keyboard support, **including drag-and-drop reordering** (dnd-kit keyboard sensors).
- Screen-reader text for the map: the ranked list is the accessible alternative to the map. Make sure everything you can do on the map, you can do from the list.
- `prefers-reduced-motion` respected.
- Document the a11y audit results in the README.

### 14.4 Product completeness checklist (both apps)
- [ ] First-run onboarding (3 hints max)
- [ ] Empty, loading, and error states for every panel
- [ ] Responsive: laptop + tablet minimum. Phone if time allows.
- [ ] Data attribution visible on the map and in exports
- [ ] "About / methodology" drawer
- [ ] Shareable state in the URL (area, weights) if time allows
- [ ] Favicons, page titles, social preview image

---

## 15. Responsible Design for App A

Judges evaluating **Impact** will notice whether you thought about consequences. Include a short section in the README and write-up:

- **Green gentrification:** New trees and amenities can raise property values and displace the residents they were meant to help. sunblock's methodology drawer should note this and point planners toward anti-displacement pairings, such as community land trusts and renter protections, at a high level without giving policy advice.
- **Data limitations:** ACS estimates have margins of error, which can be large for small tracts. Canopy data has a vintage (year). Solar figures are modeled estimates. Say so in the UI.
- **Language:** Use asset-based, respectful language ("neighborhoods with less investment in canopy"), not deficit labels.
- **Community voice:** Position sunblock as a starting point for *community engagement*, not a replacement for it. Consider a "notes from residents" field on shortlisted tracts (stretch).
- **Transparency:** Weights are visible and adjustable, the defaults are explained, and the methodology is open source.

---

## 16. Deployment & Keeping Apps Alive for Judging

### 16.1 Hosting
- Two Netlify sites from the monorepo (base directories `apps/sunblock` and `apps/detours`), using the Netlify power where it helps.
- Static assets (PMTiles, fixtures) are served from the site or a static host with CORS configured.

### 16.2 Secrets & cost control
- `.env.example` documents every variable. Real keys live only in Netlify environment settings.
- **Hard budget caps and alerts** on every paid API. Foursquare is the only paid one (about $18.75 per 1,000 Premium calls), so enforce a monthly call cap in the proxy (e.g., 1,500) and set a spending alert in the Foursquare console if available.
- The serverless proxy rate-limits per IP.

### 16.3 Resilience (judging runs Dec 16, 2026 to Jan 29, 2027)
- **Both apps must stay live, free, and unrestricted until Jan 29, 2027, 1:00 PM PT** (Official Rules). That's about 8 weeks after submission.
- **Fixture mode is the default** (`VITE_DATA_MODE=fixture`), with a visible "Demo data" badge and a toggle to live Foursquare data. Judges then never depend on a paid API.
- **Foursquare:** keep the proxy's monthly call cap on through January, and check the account balance on Dec 15 and Jan 4.
- **Basemap:** OpenFreeMap has no SLA. Ship the self-hosted Protomaps PMTiles extract of Phoenix as a **switchable fallback** before submitting.
- **Netlify:** stay within the free tier, or confirm billing through Jan 29. Don't delete or rename sites. Don't let API keys expire.
- An uptime check (any free monitor) on both URLs from Dec 4 to Jan 29, with email alerts.
- **Code freeze after submission.** Don't push breaking changes to the deployed branch during judging. If you keep working, deploy from a separate branch.

### 16.4 CI guardrails (`.github/workflows/ci.yml`)
- typecheck → lint (including the boundary rule) → unit + property tests → build both apps
- `scripts/check-kiro-not-ignored.mjs`: fails if `.kiro` or any subfolder matches `.gitignore` (`git check-ignore`)
- Fails if `LICENSE` is missing
- Optional: secret scanning

---

## 17. Demo Video Plan

**Hard limits:** under 3:00, public on YouTube, shows the apps working in a browser on their target device, no copyrighted music, trademarks, or copyrighted material. Use royalty-free or self-made audio. Map data attribution on screen is fine.

### 17.1 Script skeleton (target 2:50)

| Time | Beat | Visual |
|---|---|---|
| 0:00–0:12 | **Hook:** "Two apps. One skeleton." Then the problem in one line each. | Split screen: sunblock + detours on the same bones |
| 0:12–0:25 | **The shared loop:** area → fetch → score → show → act | Animated 5-step diagram |
| 0:25–1:15 | **sunblock end to end:** pick a city, see priority, click a tract → "why", adjust weights → re-rank, shortlist into phases → export | Real app, real data. Narrate the trees-vs-solar insight. |
| 1:15–2:00 | **detours end to end:** destination + 25-mile radius, ranked picks with "why", auto-itinerary, drag between days → conflict flagged → fixed, export `.ics` | Real app |
| 2:00–2:35 | **Proof it's a skeleton + how Kiro built it:** code side by side (two `config.ts` files), the third mini app in seconds (if E5), quick cuts of a spec, a PBT counterexample, a hook firing, Kiro Web PRs | Fast B-roll from §11.9 |
| 2:35–2:50 | **Impact close:** who it's for, why it matters, repo + live links | Title card |

### 17.2 Production tips
- Write the script first, then record each segment separately and edit. Large readable fonts, browser zoom at 125%, cursor highlighting.
- Use fixture mode while recording, so a live API can't fail mid-take.
- Add captions (accessibility, and many judges watch muted).
- Do a final timing pass. Judges aren't required to watch past 3:00, so **put the strongest material in the first 60 seconds.**

---

## 18. Write-up Template

Assemble `docs/WRITEUP.md` from the journal on Dec 1 using `/writeup`. **Every claim should link to evidence** (a file in `.kiro/`, a journal entry, a PR, a commit, or a screenshot).

```markdown
# How we built cartolage with Kiro

## TL;DR (5 bullets with numbers)
- 4 specs, N requirements, M tasks; K properties; P real bugs caught by PBT
- 7 hooks, which caught X issues before commit
- 3 custom agents; IDE + CLI + Web used (Crew: yes/no)
- Skeleton = A LOC; sunblock = B LOC; detours = C LOC; 0 skeleton edits per app
- Third app built in T minutes with zero skeleton changes (if E5)
- Built on N of 4,000 credits; model tiering cut cost ~X× vs all-Auto (E7)

## Our AI development strategy
- Plan-first (this brief) → layered steering → specs for structure → PBT for correctness → hooks for guardrails → agents for focus → Web for parallelism.
- **Working within a fixed budget (4,000 credits):** models matched to tasks, shell-only automatic hooks, credits tracked per phase and per model (table from metrics.md, ADR-006).
- Why this order. What we'd change.

## Tools besides Kiro (disclosure, ADR-007)
- Planning, data and licensing research, naming, and drafts of docs and the video script were done with Claude (a separate subscription).
- **All application code, specs, steering, hooks, agents, and tests in this repo were built in Kiro.**
- Pre-existing code and templates used: (e.g., `pnpm create vite` React-TS template); open-source libraries listed in package.json.

## Kiro IDE, CLI, Web, Crew: how they differed
Table from surface-comparison.md + experiment E3 results.

## Spec-driven development
- How we structured 4 specs and why (skeleton first, apps second)
- How we edited Kiro's generated requirements (examples)
- Spec revisions over time (#spec-rev entries)
- **Spec vs vibe comparison** (experiment E1 table)

## Property-based testing
- Which requirements got properties (table: requirement → property)
- Best catches (top 3–5 from pbt-catches.md, with shrunk counterexamples)
- What unit tests missed (experiment E6)

## Steering
- Our layered strategy (always / fileMatch / manual / auto) and why
- The rule that made the biggest difference (steering A/B, experiment E2)
- Steering that didn't work, and how we fixed it

## Agent hooks
- Table: hook → trigger → action → real catch
- Hook-automated documentation (H4), i.e., how we captured this write-up's evidence

## Custom agents
- Each agent: purpose, scope, which Kiro app, one concrete impact story
- Scoped permissions as a safety and focus technique (experiment E4)

## MCP
- Servers used and what each enabled that would otherwise be hard or impossible

## Kiro powers
- Which powers, when they activated, what they contributed, and third-party tooling adopted

## Vibe coding
- Where we deliberately chose vibe, and the most impressive generation

## What surprised us / what we'd do differently
Honest reflections. Nuance reads as expertise.

## Evidence index
Links: .kiro/ tree, journal, ADRs, PR list, metrics.md, media/
```

**Tone tips:** Be specific and honest. Include at least one place where Kiro got something wrong and how your steering, spec, or hook fixed it. Judges find that more credible than unbroken praise.

---

## 19. README Template

```markdown
# Cartolage: one skeleton, many maps
> Area → Fetch → Score → Show → Act. A lean TypeScript template for explainable, map-based decision apps.

[Live: sunblock] [Live: detours] [Demo video] [CI badge] [License badge]

![split-screen GIF of both apps]

## Two apps, one skeleton
| | sunblock | detours |
|---|---|---|
| For | city planners & advocates | travelers |
| ... | ... | ... |

## For judges: try it in 60 seconds
1. Open sunblock → click a dark-red tract → "Why this tract?" → drag the Solar weight
2. Open detours → "Chicago, 25 mi, 2 days" → Auto-plan → drag a stop to Day 2
(Both default to demo data; toggle "Live data" in settings.)

## Build your own app on cartolage
(15-minute guide → skeleton/README.md)

## Architecture
(diagram + skeleton modules + extension points)

## Data sources & methodology
(link to data/SOURCES.md, limitations, responsible design)

## How we used Kiro
(summary + link to docs/WRITEUP.md and the .kiro/ folder)

## Credits, templates & tools
- Pre-existing templates: (e.g., Vite React-TS template via `pnpm create vite`). Libraries: see package.json.
- Data and services: see data/SOURCES.md (licenses and attributions).
- AI tools: all code built with Kiro. Research and documentation drafts assisted by Claude (see ADR-007).

## Run locally
pnpm i && pnpm dev:sunblock   # or dev:detours   (fixture mode needs no keys)

## License
MIT (or Apache-2.0)
```

---

## 20. Devpost Submission Text Outline

- **Inspiration:** the equity problem + the trip-planning pain, and noticing they share one loop
- **What it does:** the skeleton + both apps (3 short paragraphs)
- **How we built it:** stack + Kiro strategy summary (link the write-up)
- **Challenges:** data availability and licensing, solar modeling honesty, scheduler invariants, keeping the skeleton generic
- **Accomplishments:** metrics (PBT catches, zero skeleton edits, third app time)
- **What we learned:** about Kiro, geo data, and responsible design
- **What's next:** more cities, scenario modeling, community input, more apps on cartolage
- **Built with:** TypeScript, React, MapLibre, Turf, fast-check, Vitest, Playwright, Netlify, Kiro (IDE/CLI/Web), and the data sources
- **Category:** Skeleton Crew. **Bonus:** (Best Demo is automatic. Add Startup or Student only if eligible.)
- **Private judge notes field:** demo instructions, which mode is on (fixture/live), any test inputs

---

## 21. Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A sunblock data source is unavailable or unlicensable | Med | High | Day 1–3 data spike. Have a backup source per layer. Fixture data. |
| Solar modeling is too complex | Med | Med | Use the simplified, honestly labeled model (§6.3). Treat Google Solar as a stretch only. |
| Places API cost, quota, or terms | Med | High | Foursquare via proxy + call cap + fixture mode (FSQ OS Places + labeled synthetic ratings). OSM fallback. **Read Foursquare's Visual Crediting Policy and Usage Guidelines before building the adapter.** |
| Scope creep (two apps is a lot) | High | High | MVP lists are fixed. Stretch work happens only after the milestone tag. Weekly scope check. |
| The skeleton leaks app logic | Med | High (category score) | Lint rule + H2 + skeleton-guardian + E5 test |
| Credits run out (4,000 total) | **Med** | High | §10.10: match models to tasks, use shell-based hooks, budget by phase, check the meter weekly. Trigger at 40% used by Nov 18: cut stretch items, or upgrade to Pro ($20) for add-on access. |
| `.kiro` accidentally ignored, or secrets committed | Low | **Disqualifying / severe** | CI check + H3 (shell secret scan) + `.env` in `.gitignore` from day 0 |
| Apps go down during judging (Dec 16 to Jan 29) | Med | High | Fixture default + basemap fallback + uptime monitor + funded hosting + frozen deploy branch (§16.3) |
| Judged as "insufficient use of Kiro" (disqualifying) | Low | **Disqualifying** | All repo code built in Kiro (ADR-007). Rich `.kiro/` folder. Evidence system (§11). Honest disclosure of Claude's role. |
| Thanksgiving week slip | High | Med | Polish is built into each phase. Detours scope stays at MVP. Both apps deploy before Nov 29. Submit Dec 2. |
| Schedule is one week tighter than planned (coding starts Nov 9) | High | Med | Re-planned timeline (§13), cut list (§10.10), early deploys |
| A thin write-up | Med | High | The §11 evidence system, starting day 0 |

---

## 22. Open Decisions (Resolve in Week 1)

Record each as an ADR.

1. **Proposed 2026-11-07 (ADR-002): Phoenix, AZ** for both apps. Original criteria kept below for reference. **Demo city for sunblock** (and ideally detours too, for narrative cohesion). Criteria: a public high-resolution canopy layer, visible income and canopy disparities, enough sun for a meaningful solar story, and a city judges recognize. Candidates to evaluate: Los Angeles, Phoenix, Houston, Atlanta, or another city with strong open data. **Pick the one with the best confirmed data, not the best story.**
2. ~~**Final names**~~ **Decided 2026-11-07:** Cartolage → Sunblock + Detours. Record as ADR-001 (rejected: Carto and Carta, which clash with existing companies; Tractwise, Pinpath, and Detourist, which were too generic or hard to say).
3. ~~**Solar data approach**~~ **Decided 2026-11-07 (ADR-004):** a tract-level model from PVWatts × building footprints × (1 − canopy shade on roofs).
4. ~~**Places provider**~~ **Proposed 2026-11-07 (ADR-003):** Foursquare Places API for live data, FSQ OS Places plus labeled synthetic ratings for fixtures. Google Places is rejected because of its non-Google-map clause.
5. **License:** MIT vs Apache-2.0.
6. **Team:** solo, or recruit up to 2 teammates via the Participants tab (e.g., someone strong in design or GIS).
7. ~~**Kiro Crew stretch**~~ **Cut 2026-11-08 (ADR-006):** credit and time budget.
8. **Bonus eligibility:** confirm you're *not* pursuing Startup or Student unless you qualify.
9. **Decided 2026-11-08 (ADR-006, ADR-007):** credit strategy and model tiering. Claude for research and writing only; all repo code built in Kiro.

---

## 23. Final Submission Checklist

### Repo
- [ ] Public **GitHub** repo. All source code, assets, and setup instructions included.
- [ ] `LICENSE` (OSI) at root and **visible in the About sidebar**
- [ ] `/.kiro/` at root with `steering/`, `specs/`, `hooks/`, `agents/`, `settings/`, and **nothing gitignored** (CI check green)
- [ ] `apps/sunblock/` and `apps/detours/` as **separate folders**, plus `skeleton/`
- [ ] No secrets anywhere (including `.kiro/settings/mcp.json` and git history)
- [ ] README with live links, video link, judge quickstart, and fixture mode instructions
- [ ] `docs/WRITEUP.md`, `docs/kiro-journal/` (complete), and `data/SOURCES.md`
- [ ] CI green. Tests and properties passing.
- [ ] Final `kiro-stats` run committed. Tag `m5-submitted`.

### Apps
- [ ] Both URLs work in a fresh incognito window, on desktop and tablet
- [ ] Fixture/demo mode works with zero keys
- [ ] Budget caps set. Uptime monitor on. Hosting funded through **Jan 29, 2027** (end of the Judging Period).
- [ ] Fixture mode is the default. The basemap fallback works. The deployed branch is frozen.
- [ ] Attribution visible for all data and map tiles

### Video
- [ ] Under 3:00, **public on YouTube**
- [ ] Shows both apps working end to end, plus the skeleton proof and Kiro highlights
- [ ] No copyrighted music, trademarks, or copyrighted material. Captions on.

### Devpost form
- [ ] Category: **Skeleton Crew**
- [ ] Bonus prizes selected only where eligible (Best Demo is automatic)
- [ ] Text description complete (§20)
- [ ] Kiro write-up answers **all eight** listed questions with evidence (§3.3)
- [ ] Write-up includes the **"Tools besides Kiro" disclosure** (ADR-007) and the **credit budget results** (§10.10)
- [ ] README lists any pre-existing code or templates used (Official Rules disclosure requirement)
- [ ] Repo URL, both app URLs, video URL
- [ ] Private judge notes: how to test, demo mode, any credentials (none ideally)
- [ ] Submitted by **Wed Dec 2**. Confirmation email received.

---

*Last updated: 2026-11-08 (rules check, judging period, credit strategy, re-planned timeline). Update this file when major decisions change, and log the change in `KIRO_LOG.md`.*
