# Reference: the working Trust Ledger prototype

These files come from the prototype that runs as a single page inside Claude. They are reference material for the build, not code to copy as-is.

| File | What it is | How to use it |
|---|---|---|
| `trust-ledger-core.js` | All the maths and hashing: SHA-256, canonical JSON, Merkle root, Beta quantiles, question scoring (`scoreAnalysis`), document scoring (`scoreDocument`), PubMed matching (`pubmedQueries`, `judgeCandidates`), ledger blocks (`commitAnalysis`, `commitDocument`, `verifyChain`), drift between analyses. Plain JS, runs in Node (`require('./trust-ledger-core.js')`). | Port to TypeScript. Your port must give the same numbers: use this file in tests as the oracle. |
| `prototype-app.js` | The prototype's page: every Claude prompt (`runPrompt`, `judgePrompt`, `refsPrompt`, `claimsPrompt`, `reviewPrompt`), the JSON normalisers, the PubMed checking flow, the document pipeline (`runDocument`), and all UI copy, including the "How the score works" text with its citations. | Port the prompts and normalisers word for word, then improve. Reuse the UI copy. |
| `prototype-style.css` | The prototype's design tokens and layout: forest-plot claim rows, tier colours, ledger "receipts", light and dark themes. | Match this look and feel. |
| `example-seed.js` | A worked example (vitamin D and respiratory infections, 5 runs) used as demo data. | Seed it into the database. |
| `example-pubmed-results.js` | Real PubMed records for the example's citations (PMIDs, DOIs, titles). | Use as test fixtures and to seed the example's source checks. |

Notes from building the prototype:
- **Runs must be independent.** An early version cached the model call, so all "independent" runs came back identical and agreement looked like 100%. Never cache, include the run number and a random batch id in each prompt, and add a test that fails if all runs are identical.
- `normType('peer-reviewed')` once matched "review" and became a systematic review. Order of checks matters; keep the test for it.
- Recalled citations often have the right paper but the wrong title (for example the CORONAVIT trial). That is why there is a "close match" (×0.8) as well as an exact match.
