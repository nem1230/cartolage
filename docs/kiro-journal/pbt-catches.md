### #1: Legend break showed -0 as +0 (2026-11-30)
- **Property:** Property 17, legend covers every value and labels every class (Req 4.5–4.8)
- **Failure:** the first class break printed "-0" as "+0", so the label didn't match the data
- **Fix:** computeBreaks uses the min value directly
- **Would a unit test have caught it?** Unlikely. Signed zero only shows up with generated edge-case inputs.

### #2: Score exceeded 100 by floating-point rounding (2026-11-30)
- **Property:** RP2, scores always in [0, 100] (Req 5.3)
- **Failure:** a score came out as 100.00000000000001
- **Fix:** scoreItems clamps the final score to [0, 100]; RP3 (points sum to score within 0.01) still holds
- **Would a unit test have caught it?** No. Hand-picked examples rarely hit exact rounding overshoot.