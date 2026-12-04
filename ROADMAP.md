# Roadmap

The build plan from BUILD_PROMPT.md, plus improvements agreed along the way.

## Build phases

| Phase | What | Status |
|---|---|---|
| 1 | Setup, TypeScript port of the core, parity tests, Prisma schema, seed | Done |
| 2 | Question mode end to end | Done |
| 3 | Document mode: read PDF/.docx in the browser, pipeline, results with filters, Save to ledger | Next |
| 4 | Ledger explorer, verify, tamper simulation, drift, method page, home page polish | |
| 5 | Security hardening, README, Railway deploy guide, CI, Dependabot, SECURITY.md, Playwright e2e | |
| 6 | Stretch: OpenTimestamps anchoring (needs a decision on allowing calendar-server calls) | |
| 7 | Scoring improvements (below) | |

## Phase 7: scoring improvements

Rules for all of these:
- Each change ships as a new method version (`trust-v3`) alongside `trust-v2`. Analyses that are already sealed keep their method and still verify.
- `trust-v2` keeps matching the reference engine to 1e-9.
- Scores stay plain arithmetic that anyone can recompute from what the page shows. No black-box model scores.
- Outbound calls stay limited to Anthropic and NCBI.
- An option is kept only if it holds up on a hand-labelled test set: bands at least as well calibrated, at lower cost or with tighter bands.

### 7a. Down-weight runs whose citations fail on PubMed

A run that makes up sources is a less reliable witness, so its votes should count for less.
- After the PubMed step, give each run a reliability score from its own sources. This is a Beta posterior over verified versus not found, with unchecked sources counting half.
- Scale that run's votes by its reliability, with a floor so a run is never cut to zero.
- Show each run's weight and the arithmetic on the results page.
- Costs nothing extra: it uses checks we already make.

### 7b. Extra runs on a cheaper model at lower weight

More votes for less money.
- Option: N Sonnet runs plus M Haiku runs (for example 3 + 4) in place of 7 Sonnet runs.
- Each Haiku vote counts for a fixed fraction of a Sonnet vote (start at 0.5). That fraction is set from the labelled test set, not guessed, and is shown on the method page.
- Haiku runs go through the same PubMed checks, so 7a applies to them as well.
- Each run's model is already recorded in its run block, so the ledger stays verifiable.
- Measure cost per question and band width against 5 and 7 Sonnet-only runs before making it a default.

### 7c. Considered and not adopted: Jev (TypeSafe)

A hosted model that returns structured choices with confidence scores.
- It can't generate text, so it can't do the runs, which are most of the cost.
- Its confidence would be another model's opinion that no one can check, which works against the point of the score.
- Its benchmarks and calibration are self-reported only.
- It would add a third outbound host and send document text to another company.

Revisit only as an optional judge for claim matching, off by default, after phase 6. Keep it only if it matches Claude's judge on the labelled set at lower cost.
