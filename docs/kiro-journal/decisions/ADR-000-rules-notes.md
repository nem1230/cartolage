# ADR-000: Official Rules notes

**Date:** 2026-11-08   **Source:** https://kiroween.devpost.com/rules (re-check before submitting)

## Key rules that shape this project
| Rule (quoted or summarized) | Impact |
|---|---|
| "Entrants must build a working software application using Kiro" (IDE, CLI, Web, and/or Kiro Crew) | Kiro builds all repo code (ADR-007) |
| **"Insufficient use of Kiro will result in disqualification at the Judges' sole discretion."** | Rich `.kiro/` folder, evidence system, write-up covers all 8 questions |
| "Projects must be newly created by the Entrant after the start of the Hackathon Submission Period." / "built during the Submission Period" | Git history from Nov 7 onward is the proof |
| "must disclose any other pre-existing code or work incorporated into the Project" | README "Credits & templates" section, plus write-up disclosure |
| Third-party SDKs, APIs, and data: "Entrant must be authorized to use them in accordance with any terms and conditions or licensing requirements" | `data/SOURCES.md` license column. Google Places rejected (ADR-003). |
| Open-source software allowed if licenses are complied with | Attribution list in SOURCES.md, plus a LICENSE file |
| Repo must contain `/.kiro` at the root (don't gitignore it) | CI check |
| **Judging Period: Dec 16, 2026, 1:00 PM PT to Jan 29, 2027, 1:00 PM PT** | Apps must stay live until Jan 29 (brief §16.3) |
| Project must be "available free of charge and without any restriction... until the Judging Period ends" | No login walls. Fixture mode by default. Funded hosting and API through Jan 29. |
| Other AI tools: **not mentioned** | Allowed for research and writing; disclosed (ADR-007) |

## Submission deadline
**Friday, Dec 4, 2026, 2:00 PM PT.** Internal target: Wed Dec 2.

## Still to check on the Rules page
- [ ] Judging criteria weighting (if stated)
- [ ] Any limits on the number of submissions or category changes after submitting
- [ ] Winner announcement date
