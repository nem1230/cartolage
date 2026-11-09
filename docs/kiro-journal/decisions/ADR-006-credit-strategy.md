# ADR-006: Build within 4,000 Kiro credits by matching models to tasks

**Date:** 2026-11-08   **Status:** accepted

## Context
The project has **4,000 Kiro credits** (hackathon allocation) to build Cartolage, Sunblock, and Detours. Kiro doesn't publish per-task costs. Data points as of 2026-11-08:
- Kiro FAQ: simple prompts cost under 1 credit. Spec tasks usually cost more than 1.
- User reports (mid-2026): a single-file change on **Auto** costs roughly 20–30 credits (up from ~10 earlier in the year; not confirmed by Kiro).
- A DEV write-up: 8 files / ~800 lines for ~18 credits on DeepSeek 3.2 (0.25×).
- Kiro models page multipliers (vs Auto = 1×): Haiku 5.5 0.06× (under 100K tokens), DeepSeek 3.2 and MiniMax M2.5 0.25×, Sonnet 5.5 1.3×, Opus 5.5 2×.

Estimated project size is ~100–140 files with tests, which is **~2,500–4,000 credits if everything runs on Auto**. That's too tight.

## Options considered
1. Run everything on Auto: simplest, but likely to run out during Detours.
2. **Match models to tasks + shell-only automatic hooks + phase budgets** (chosen).
3. Buy more credits up front: requires a paid plan (free accounts can't buy add-ons). Kept as a fallback.

## Decision
- **Model tiering:** premium models (Sonnet, or Opus for the skeleton design) for specs and hard logic. 0.06–0.25× models for UI, tests, adapters, scripts, and docs. Hand edits for trivial changes. Full guide in brief §10.10.
- **Hooks:** automatic hooks run **shell commands only** (H1–H4). Agent-prompt hooks are manual (H5). H6 and H7 are dropped.
- **Kiro Web:** 1–2 delegations (enough for experiment E3). **Kiro Crew: cut.**
- **Steering rule against wasted output:** no summary or report markdown files and no extra scripts unless asked.
- **Phase budgets:** setup 200 · skeleton 850 · Sunblock 1,000 · Detours 850 · polish 600 · reserve 500.
- **Checkpoints:** ≤ ~1,300 cumulative by Nov 15, ≤ ~1,600 by Nov 18. If over, cut stretch items (E5 → scenario mode → heat layer → `.ics` → shareable URLs), then consider Pro ($20, 1,000 credits/month, add-ons at $0.04 per credit).

## Consequences
- Every journal entry records start and end credits and the models used, so the write-up can report credits by phase and by model.
- **Experiment E7** measures the same task on Auto vs a 0.25× model, giving real numbers for the tiering claim.
- Write-up angle: *"A skeleton and two apps on a fixed budget"* answers "Was there a thoughtful strategy to AI development?"
- Risk: cheap models may need more iterations. Rule: after two failed attempts, switch up a tier instead of retrying.

## Kiro's role
Strategy set before the first Kiro session (with Claude), based on Kiro's published model multipliers and community reports. Results will be measured in Kiro and logged in `metrics.md`.
