# ADR-007: Claude for research and writing; Kiro builds everything in the repo

**Date:** 2026-11-08   **Status:** accepted

## Context
I have a paid Claude subscription in addition to 4,000 Kiro credits. The Official Rules (checked 2026-11-08):
- *"Insufficient use of Kiro will result in disqualification at the Judges' sole discretion."*
- *"Entrants must build a working software application using Kiro."*
- Other AI tools are **not mentioned** (neither allowed nor forbidden).
- *"...must disclose any other pre-existing code or work incorporated into the Project."*

Claude credits can't be used inside Kiro. Kiro bills its own credits, even for Claude models selected there.

## Options considered
1. Kiro only: safest, but uses scarce Kiro credits on research and writing.
2. **Split by type of work** (chosen): Claude for thinking and writing, Kiro for everything that becomes code or Kiro configuration.
3. Use Claude Code for part of the code: saves Kiro credits, but risks "insufficient use of Kiro," splits evidence, and weakens the Technological Implementation score. Rejected.

## Decision
| Claude (subscription) | Kiro (credits) |
|---|---|
| Research, data and licensing checks, API terms | **All code committed to the repo** |
| Planning, ADR drafts, naming, brainstorming | Specs, steering, hooks, custom agents, PBT |
| Drafting the README, write-up, and video script | Data pipeline (Kiro CLI + `data-wrangler`) |
| Second opinions on Kiro output, explaining errors | Every fix that results from that advice |

**Boundary rule:** if it ends up in `skeleton/`, `apps/`, `data/pipelines/`, `scripts/`, or `.kiro/`, Kiro writes it, or I write it by hand for trivial edits.

## Consequences
- Every line of code and every `.kiro` file traces back to Kiro (commit trailers, §11.6).
- The write-up includes a short **"Tools besides Kiro"** disclosure (brief §18).
- Kiro credits go to building, which supports ADR-006.
- ADRs written before the first Kiro session note "Kiro's role: none (planning with Claude)," which is honest and consistent.
