# ADR-008: Re-scope to a 5-day MVP with fixture-only data

**Date:** 2026-11-29   **Status:** accepted

## Context
Build work starts Nov 29, five days before the Dec 4, 2:00 PM PT deadline (the original plan assumed coding from Nov 9). The budget is still 4,000 Kiro credits. The original brief (`PROJECT_CONTEXT.md`) describes more than five days of work.

## Decision
1. **Scope fence in steering.** `.kiro/steering/sprint-scope.md` (always included) defines the MVP and an explicit "do not build" list. It overrides the brief wherever they differ.
2. **Autonomous runs between stop points.** Each phase is one spec run with Autopilot (or "Approve for me") and "Run all tasks." The user-scope `permissions.yaml` pre-approves safe commands (pnpm, node, vitest, git add/commit) and denies risky ones (rm -rf, sudo, git push, writes to `.env`). At each STOP the human tests, checks credits, commits, and pushes. See `SPRINT_PLAN.md`.
3. **Fixture-only data, no runtime keys.**
   - Sunblock: City of Phoenix Shade Study ArcGIS layers (tract canopy, SFR parcels, % BIPOC, per capita income) plus one PVWatts call. This replaces the CHMv2 raster pipeline and Census ACS pull from ADR-002, which are too heavy for five days.
   - Detours: ~~fixture-only~~ **Superseded by ADR-009 (same day):** live Tripadvisor ratings and reviews through a Netlify Function, with OpenStreetMap places plus **seeded synthetic ratings labeled "Demo ratings"** as the automatic fallback.
4. **Cut:** Foursquare live mode, geocoding, `.ics` export, scenario mode, heat layer, shareable URLs, Kiro Crew, Kiro Web, the third example app, and most experiments.
5. **Docs drafted with Claude** (ADR-007) to keep Kiro credits for code.

## Consequences
- Sunblock needs no keys. Detours uses one free-tier key (Tripadvisor) and falls back to demo data if it fails, so both apps stay usable through the Jan 29, 2027 judging period.
- **City of Phoenix layers carry no explicit open license** (and canopy values derive from Google Environmental Insights Explorer). They're used with attribution as public city data. This is noted in `data/SOURCES.md` and the About drawer. Replacing them with CC0/CC BY canopy sources (USGS enhanced TCC, Meta/WRI CHMv2) is listed as future work.
- Write-up angle: a **scope fence plus stop points** strategy for running an autonomous agent under hard time and credit limits.

## Kiro's role
Plan written with Claude before the sprint. Kiro implements every phase through specs.
