# Sprint Plan: Nov 29 – Dec 4, 2026

**Deadline: Fri Dec 4, 2:00 PM PT. Target: submit Thu Dec 3 evening.** Fri morning is buffer only.
This plan replaces the timeline in `PROJECT_CONTEXT.md` §13. Scope lives in `.kiro/steering/sprint-scope.md`, which Kiro reads every time.

## How this works
- Kiro runs on its own **between STOP points** (Autopilot + "Run all tasks").
- At each **STOP**, you test, check credits, commit, and push. Don't start the next prompt until the STOP checklist passes.
- Credit budget: 4,000. Expected use: ~3,200. Check the meter at every STOP.

| STOP | When | Cumulative credits (target) |
|---|---|---|
| 0 Setup done | Sun Nov 29 | ≤ 150 |
| 1 Skeleton done | Mon Nov 30 | ≤ 1,000 |
| 2 Sunblock done | Tue Dec 1 | ≤ 2,000 |
| 3 Detours done (live Tripadvisor + fallback) | Wed Dec 2 | ≤ 3,100 |
| 4 Polish + submit | Thu Dec 3 | ≤ 3,650 |

**Do today (free, 15 min):** sign up for Tripadvisor (Part D0) so the key is ready by Wednesday.

**If you're over target at a STOP:** switch the chat model to a cheaper one (DeepSeek 3.2 or MiniMax M2.5) for the next phase, and skip the optional items marked *(optional)*.

---

## Part A: One-time setup (Sun Nov 29, ~45 min)

### A1. Pre-approve safe commands (free)
Create the user-scope permissions file. Run each line in your terminal:

```bash
mkdir -p ~/.kiro/settings
```
```bash
printf '%s\n' 'rules:' '  - capability: shell' '    match: ["pnpm *", "npx vitest *", "npx tsc *", "node *", "git add *", "git commit *", "git status*", "git diff*", "git log*", "ls *", "cat *", "mkdir *"]' '    effect: allow' '  - capability: shell' '    match: ["rm -rf *", "sudo *", "git push*", "git reset --hard*", "npm publish*"]' '    effect: deny' '  - capability: fs_write' '    match: [".env", "**/.env", "*.pem", "*.key"]' '    effect: deny' > ~/.kiro/settings/permissions.yaml
```
```bash
cat ~/.kiro/settings/permissions.yaml
```

> Kiro matches command **prefixes** only, so `pnpm x && something-else` would still match `pnpm *`. Deny rules always win over allow rules.

### A2. Set Kiro to run without per-step approvals
1. Open the `cartolage` folder in Kiro IDE.
2. In the chat input, open the permission mode menu (the old Autopilot toggle):
   - If you see **"Approve for me"**, choose it. It approves routine actions, blocks risky ones, and asks only when unsure.
   - Otherwise choose **Autopilot** (newer versions call it **"Accept file changes"**).
3. Commands not on your allow list will still ask. Click **"always allow"** for safe ones when they come up.

### A3. Add the sprint files (free)
Unzip the sprint bundle at the repo root. It adds:
- `.kiro/steering/sprint-scope.md` (always loaded)
- `docs/kickoff/SPRINT_PLAN.md` (this file)
- `docs/kiro-journal/decisions/ADR-008-sprint-rescope.md`
- an updated `data/SOURCES.md`

Make sure `.kiro/steering/project-context.md` exists (the manual pointer to the brief).

### A4. Foundation steering (Sonnet 5.5, ~30–60 credits)
Select **Claude Sonnet 5.5** and paste:
```
Read #[[file:docs/kickoff/PROJECT_CONTEXT.md]] and #[[file:.kiro/steering/sprint-scope.md]].
sprint-scope.md overrides the brief wherever they differ.
Generate .kiro/steering/product.md, tech.md, and structure.md (each under ~80 lines, concrete rules, no prose padding).
- product.md: Cartolage skeleton + Sunblock + Detours, Phoenix demo city, users, the 5-step loop (area → fetch → score → show → act), non-goals.
- tech.md: pnpm workspace, React + Vite + TS strict, MapLibre + OpenFreeMap, fixture-only data, Vitest + fast-check, geo rules ([lng, lat], explicit units, haversine), secrets policy.
- structure.md: skeleton/, apps/sunblock, apps/detours, data/pipelines, docs/; skeleton never imports from apps.
Create no other files.
```
Skim the three files and fix anything wrong by hand (note what you changed for the write-up).

### A5. Two hooks (cheap model, ~10–20 credits)
Switch to **DeepSeek 3.2** (or Haiku 5.5). In the Kiro panel → **Agent Hooks** → **+**, describe each:
1. *"After each spec task finishes (Post Task Execution), run the shell command `pnpm typecheck && pnpm test`."*
2. *"After each spec task finishes (Post Task Execution), run the shell command `mkdir -p docs/kiro-journal/auto && echo "- $(date -u +%FT%TZ) $(git diff --stat HEAD | tail -1)" >> docs/kiro-journal/auto/task-log.md`."*

Check that the generated JSON in `.kiro/hooks/` uses **shell command** actions, not agent prompts.

### A6. One custom agent (free, by hand) *(optional)*
```bash
mkdir -p .kiro/agents
```
```bash
printf '%s\n' '---' 'name: skeleton-guardian' 'description: Read-only reviewer that checks skeleton/ stays generic' 'tools: ["read"]' 'resources: ["file://.kiro/steering/**/*.md"]' '---' 'Review skeleton/ for: imports from apps/, app-specific names or logic (tracts, canopy, itinerary, restaurants), public API changes without docs. Report findings as a short list with file paths. Do not edit files.' > .kiro/agents/skeleton-guardian.md
```

### ⛔ STOP 0: Setup check
- [ ] `.kiro/steering/` has product, tech, structure, sprint-scope, project-context
- [ ] `.kiro/hooks/` has 2 hook files
- [ ] Credit meter noted: ______
- [ ] Commit and push:
```bash
git add -A
```
```bash
git commit -m "chore: sprint setup, steering, hooks" -m "Kiro: steering, hook"
```
```bash
git push
```
- [ ] Add a 3-line entry to `docs/kiro-journal/KIRO_LOG.md` (date, credits start→end, what happened)

---

## Part B: Skeleton (Mon Nov 30) · budget ~850

### B1. Create the spec (Sonnet 5.5)
Start a new **Spec** session (Kiro panel → Specs → **+**) and paste:
```
Spec name: skeleton-core. Requirements-first.
Build only the skeleton/ scope in #[[file:.kiro/steering/sprint-scope.md]], using §5 of #[[file:docs/kickoff/PROJECT_CONTEXT.md]] for contracts.
EARS requirements. Keep it to ~10 requirements and ~12 tasks.
Make these property-based tests REQUIRED tasks (fast-check): radius filter correctness, scores always in [0,100],
per-factor contributions sum to the score, monotonicity of a higher-is-better factor, collection reorder/move preserves item set.
Mark any other tests optional.
Include a minimal smoke screen in apps/sunblock that renders the skeleton map shell centered on Phoenix (33.4484, -112.0740).
```
Review **requirements.md** for 2 minutes and edit anything off-scope (screenshot before/after for the write-up). Approve → design → approve → tasks → approve.

### B2. Run it (Auto)
Switch the model to **Auto**. Open `tasks.md` → **Run all tasks**. Let it work. If it stalls on the same error twice, stop it, switch to Sonnet 5.5, and ask it to fix that one error.

### ⛔ STOP 1: Skeleton check
Run each:
```bash
pnpm install
```
```bash
pnpm typecheck
```
```bash
pnpm test
```
```bash
pnpm dev:sunblock
```
- [ ] Typecheck and tests pass (including the 5 property tests)
- [ ] Browser shows a map of Phoenix with OpenFreeMap attribution
- [ ] *(optional)* Switch to the `skeleton-guardian` agent and ask: "Review skeleton/." Fix anything real.
- [ ] If a property test failed during the run, write it up in `docs/kiro-journal/pbt-catches.md` (property, counterexample, fix)
- [ ] Credits ≤ ~1,000? Commit and push:
```bash
git add -A
```
```bash
git commit -m "feat(skeleton): map shell, area utils, adapters, scoring, collection, UI shell" -m "Kiro: spec, pbt, hook"
```
```bash
git push
```

---

## Part C: Sunblock (Mon Nov 30 – Tue Dec 1) · budget ~1,000

### C1. API key (free, 2 min)
Get a free key at developer.nrel.gov and put it in `.env` as `NREL_API_KEY=...`. (Or skip; the script falls back to `DEMO_KEY`.) **No other keys are needed.**

### C2. Create the spec (Sonnet 5.5)
```
Spec name: sunblock. Requirements-first. Use the Sunblock scope and data plan in #[[file:.kiro/steering/sprint-scope.md]],
plus §6 of #[[file:docs/kickoff/PROJECT_CONTEXT.md]] and #[[file:docs/kiro-journal/decisions/ADR-004-solar-approach.md]].
Task 1 is the data script data/pipelines/sunblock/build.mjs:
- Query layers 1 (tree canopy), 2 (SFR parcels), 4 (% BIPOC), 5 (per capita income) of
  https://maps.phoenix.gov/pub/rest/services/Public/Shade_Study_Data_CMO_OHR/MapServer/<id>/query?where=1%3D1&outFields=*&outSR=4326&f=geojson
  First fetch each layer's ?f=pjson to learn field names. Join by a shared ID if one exists, otherwise by tract centroid-in-polygon (Turf).
- One PVWatts v8 call for Phoenix (1 kW, tilt 20, azimuth 180, losses 14, array_type 1, module_type 0) using NREL_API_KEY or DEMO_KEY.
- solar_opportunity = SFR parcel count × usable roof m² (assume 90) × 0.2 kW/m² × kWh_per_kW × (1 − 0.5 × canopy fraction). Document assumptions in manifest.json.
- Write apps/sunblock/public/data/tracts.geojson and manifest.json. Validate: [lng, lat], percentages in [0,100], no NaN.
Then the app: layers, why-panel, weight sliders, recommendations (incl. Built shade), shortlist with phases + CSV export, About-the-data drawer.
Use only skeleton extension points; do not modify skeleton/ unless a generic extension point is missing (then add it generically).
Required property tests: solar_opportunity >= 0, more canopy never increases solar_opportunity, every scored tract gets exactly one recommendation.
Keep it to ~12 tasks.
```
Review requirements, then approve through to tasks.

### C3. Run it (Auto)
**Run all tasks.** Then run the data script once yourself so you see the output:
```bash
node --env-file=.env data/pipelines/sunblock/build.mjs
```

### ⛔ STOP 2: Sunblock check
```bash
pnpm typecheck
```
```bash
pnpm test
```
```bash
pnpm dev:sunblock
```
Test in the browser:
- [ ] Tracts are colored. Switching layers works. The legend makes sense.
- [ ] Clicking a tract shows the breakdown (values, weights, points) and a recommendation
- [ ] Moving a weight slider re-ranks instantly
- [ ] You can add tracts to the shortlist, move them between phases, and export a CSV that opens correctly
- [ ] The "About the data" drawer lists sources and assumptions, and attribution is visible
- [ ] Keyboard: you can tab to the sliders and the shortlist
- [ ] `git diff --stat HEAD~1 -- skeleton/` shows few or no skeleton changes (that's your Skeleton Crew evidence; note the number)
- [ ] Credits ≤ ~2,000? Commit and push:
```bash
git add -A
```
```bash
git commit -m "feat(sunblock): Phoenix tract data pipeline and equity planning app" -m "Kiro: spec, pbt, hook"
```
```bash
git push
```

### C4. Deploy Sunblock (Netlify, free) *(do now, not later)*
In Netlify: **Add new site → Import from GitHub → cartolage**, then set:
- Base directory: *(leave empty)*
- Build command: `pnpm --filter sunblock build`
- Publish directory: `apps/sunblock/dist`

Open the deployed URL and repeat the browser checks. *(optional: install the Netlify **power** in Kiro and ask Kiro to set up `netlify.toml` instead. That gives you a "powers" answer for the write-up.)*

---

## Part D: Detours (Wed Dec 2) · budget ~1,100

### D0. Tripadvisor key (do this TODAY, Sun Nov 29; free, ~15 min)
1. **Pick the Detours site name first.** In Netlify, create an empty site named e.g. `cartolage-detours` (Add new site → Deploy manually → drag any empty folder, then rename it under Site configuration). Its domain will be `cartolage-detours.netlify.app`.
2. Sign up for the **Tripadvisor Content API** (tripadvisor.com/developers). A credit card is required. The first 5,000 calls each month are free.
3. **Set a small max daily budget** when asked. Calls past it return 429, and Detours falls back to demo data.
4. **Key restriction:** choose **Domain names** and enter `cartolage-detours.netlify.app` (no `https://`, no wildcards).
5. Add these lines to your local `.env` (never commit it):
```bash
printf '%s\n' 'TRIPADVISOR_API_KEY=paste-your-key-here' 'TRIPADVISOR_REFERER=https://cartolage-detours.netlify.app' >> .env
```
Then open `.env` in an editor and replace `paste-your-key-here`.
6. Add the same two **names** (no values) to `.env.example`:
```bash
printf '%s\n' 'TRIPADVISOR_API_KEY=' 'TRIPADVISOR_REFERER=' >> .env.example
```
7. **Read Tripadvisor's Display Requirements page** (5 min) and note anything the prompt below misses.

### D1. Create the spec (Sonnet 5.5)
```
Spec name: detours. Requirements-first. Use the Detours scope and data plan in #[[file:.kiro/steering/sprint-scope.md]]
and §7 of #[[file:docs/kickoff/PROJECT_CONTEXT.md]]. Ignore Foursquare in the brief (ADR-009: Tripadvisor replaces it).
Tasks, in order:
1. Fallback data: data/pipelines/detours/build.mjs. ONE Overpass query (https://overpass-api.de/api/interpreter) for named POIs
   within 60 mi of Phoenix (33.4484, -112.0740): food (restaurant, cafe) and attractions (museum, gallery, attraction, viewpoint, park).
   Cap ~100 per category. Add seeded deterministic synthetic rating (1-5), rating_count, and 0-5 review dates in the last 2 years.
   Mark demo_data: true. Write apps/detours/public/data/places.geojson. Descriptive User-Agent.
2. Live adapter: Netlify Function apps/detours/netlify/functions/places.ts, plus netlify.toml for the detours site.
   GET /api/places?lat&lng&radiusMi&days. Server-side only, key from TRIPADVISOR_API_KEY, header Referer: TRIPADVISOR_REFERER.
   Nearby Search (category restaurants and attractions) at the center plus a ring of 6 points at 0.6 x radius, dedupe by location_id,
   then Location Details for up to 40 candidates within the radius, then Location Reviews for the top 15 by Bayesian rating.
   Hard cap 80 calls per request, concurrency <= 5, 8 s timeout. Return { mode: "live", places } or an error code.
   Never cache or persist Tripadvisor content (only location_id may be cached).
3. Client data source: try the live function first; on error, 429, timeout, or missing key, load places.geojson and set mode "demo".
   Show a banner in demo mode. Use the skeleton adapter contract (live adapter + fallback); add a generic extension point to
   skeleton only if missing.
4. App UI: radius slider (5-60 mi) with circle on map, days 1-3, interest weights (food, attractions), ranked list with why-panel,
   auto-itinerary, drag and drop within/between days (dnd-kit, keyboard accessible), conflict flags, JSON export.
   Tripadvisor attribution + rating_image_url bubbles + link to web_url for live data; "Demo ratings" label for demo data;
   <meta name="robots" content="noindex"> on the page.
Pick score = Bayesian average rating (by num_reviews) + recency from review published dates (exponential decay, 180-day half-life)
+ category weight - light distance penalty.
Tests use mocked responses with invented sample data only. Required property tests: every suggested place is within the radius,
drag/move sequences never lose or duplicate items, scheduled items in a day never overlap, Bayesian average lies between the prior
mean and the raw mean, the function never exceeds 80 upstream calls. Keep it to ~12 tasks.
```

### D2. Run it (Auto)
**Run all tasks.** Then build the fallback data yourself:
```bash
node data/pipelines/detours/build.mjs
```

### ⛔ STOP 3: Detours check
```bash
pnpm typecheck
```
```bash
pnpm test
```
Run locally with the Netlify function (this loads `.env` for the function):
```bash
pnpm dlx netlify-cli dev --cwd apps/detours
```
**Live mode:**
- [ ] No demo banner. Places show Tripadvisor bubble ratings, review counts, and links to Tripadvisor
- [ ] Changing the radius changes which places appear (and the circle on the map)
- [ ] The "why this pick" panel shows rating, recency from recent reviews, category weight, and distance
- [ ] Auto-plan fills 1–3 days. Drag a stop within a day and to another day (mouse **and** keyboard). An overflowing day shows a conflict
- [ ] JSON export works
- [ ] In Tripadvisor's dashboard, one plan request used ≤ 80 calls

**Fallback mode** (rename `TRIPADVISOR_API_KEY` in `.env` to `X_TRIPADVISOR_API_KEY`, restart, then change it back):
- [ ] Demo banner appears, "Demo ratings" labels show, and everything else still works

- [ ] Skeleton changes during this phase were few or none (note the number)
- [ ] Credits ≤ ~3,100? Commit and push:
```bash
git add -A
```
```bash
git commit -m "feat(detours): live Tripadvisor ratings with OSM demo fallback, itinerary planner" -m "Kiro: spec, pbt, hook"
```
```bash
git push
```
- [ ] **Deploy to the `cartolage-detours` site** you created in D0: link it to the GitHub repo. Leave the base directory empty (repo root), set the **package directory** to `apps/detours` (Netlify's monorepo setting; it finds `netlify.toml` and the function there), build command `pnpm --filter detours build`, publish directory `apps/detours/dist`, and add `TRIPADVISOR_API_KEY` and `TRIPADVISOR_REFERER` under **Site configuration → Environment variables**. Redeploy, then test live mode on the real URL.

---

## Part E: Polish, docs, video, submit (Thu Dec 3) · budget ~600

### E1. Polish pass (Auto, or a cheap model for small fixes)
```
Polish pass for both apps per #[[file:.kiro/steering/sprint-scope.md]]: empty/loading/error states, first-run hint (max 3 tips),
consistent design tokens, night-map toggle, visible attribution, responsive at tablet width. Don't add features.
```
Redeploy both sites and re-test.

### E2. Docs (draft with Claude, commit by hand. Saves Kiro credits; see ADR-007)
- `README.md` from §19 of the brief: live links, judge quickstart, "Credits, templates & tools", how to run locally
- `docs/WRITEUP.md` from §18 of the brief. Cover all 8 judge questions. Strong, real material from this sprint:
  - Specs: 3 specs, run with "Run all tasks"; what you edited in the requirements
  - PBT: list the required properties and any failures they caught
  - Steering: sprint-scope.md as an always-on "scope fence" that kept an autonomous agent inside the MVP and the budget
  - Hooks: typecheck + tests after every task; the auto task log
  - Autonomy: Autopilot/Approve for me + permissions.yaml allow/deny rules
  - Credits: budget vs actual at each STOP, models used
  - Skeleton proof: skeleton lines changed per app (from the `git diff --stat` notes)
  - Data and terms: why Tripadvisor (ADR-009) over Google (non-Google-map clause), Yelp (paid after trial), Foursquare (paid fields); how the function respects Tripadvisor's no-caching rule and call caps
  - Resilience: live data with automatic fallback to labeled demo data, so judges always get a working app through Jan 29
- Disclosure paragraph (ADR-007)

### E3. Video (under 3 minutes, YouTube public)
Script from §17 of the brief (draft with Claude). Record both apps working end to end, a quick look at `.kiro/` (specs, steering, hooks), and a property test run. No copyrighted music.

### ⛔ STOP 4: Submit (Thu evening)
- [ ] Repo public, MIT in the About box, `/.kiro` committed
- [ ] Both Netlify URLs work in a private window
- [ ] Video public on YouTube
- [ ] Devpost: category **Skeleton Crew**, repo URL, both app URLs, video URL, description, write-up
- [ ] **Submit.** Then commit and tag:
```bash
git add -A
```
```bash
git commit -m "docs: README, write-up, final metrics" -m "Kiro: manual"
```
```bash
git tag m5-submitted
```
```bash
git push --follow-tags
```
- [ ] Don't push breaking changes until judging ends (Jan 29, 2027). Keep both sites live.
