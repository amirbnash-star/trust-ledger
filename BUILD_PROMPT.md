# Build the Trust Ledger web app

You are building a public demo web app called **Trust Ledger**: a tool that shows how much you can trust an AI-researched answer or a document, one claim at a time, and records every step in a tamper-evident hash chain. I want to show it to people (researchers, public-health teams, investors), so it must work reliably, look polished, be safe to put on the internet, and be cheap to run.

A working prototype already exists as a single page. Its code is in `reference/` (read `reference/README.md` first). Port its logic faithfully, then turn it into a proper web app.

**How I want you to work**
1. Read this file and everything in `reference/`. Then show me a short plan: stack, file tree, data model, and the phases below. Wait for my OK before writing code.
2. Build in the phases at the end. At the end of each phase, run the tests, commit with a clear message, and tell me in a few lines what works and how to try it.
3. Don't ask me questions you can answer from this file or the reference code. Ask only if you're truly blocked.

---

## 1. What the app does

### Mode A: Ask a question
1. The user types a question and picks 3, 5 or 7 runs.
2. The server asks Claude the question that many times. Each run is independent: no caching, and the prompt includes the run number and a random batch id. Each run returns JSON: an answer plus 3–7 atomic claims, each with the sources it cites (title, first author, year, venue, type, stance).
3. One more Claude call groups claims that mean the same thing across runs and marks pairs of groups that conflict (`judgePrompt` in the reference).
4. Every cited source that looks like a journal article is looked up on PubMed (section 3).
5. Each claim group gets a trust score with a 90% band (section 4), a tier (Strong, Moderate, Thin, Contested), and source and run credit.
6. Everything is sealed into the ledger (section 5) and gets a shareable results page.

### Mode B: Check a document
1. The user uploads a PDF, Word (.docx) or text file (max 15 MB). **Read the file in the browser** (pdfjs-dist for PDF, mammoth for .docx), so the file never leaves the user's device. Send only the extracted text (max 60,000 characters) to the server.
2. Split the main text from the reference list at its heading (`splitDocument` in the reference). Claude parses the reference list into structured entries R1, R2, …, then reads the body in chunks and lists up to 40 factual claims. Each claim has the exact quote, its citation markers, and the reference ids those markers point to.
3. Cited references are looked up on PubMed (by DOI first), keeping each abstract for the next step.
4. Claude reviews every claim N separate times (in batches of 20 claims per call). For each claim it gives a verdict (supported / partly / contradicted / unsure) and, if the claim is cited, whether the cited source backs it (yes / partly / no / unclear), using the PubMed abstract.
5. Each claim gets a trust score with a band and a citation verdict: Properly cited, Cited and partly backed, Source doesn't back it, Reference not found, Citation not in reference list, Cited but can't be checked, or No citation (`scoreDocument` in the reference).
6. Results appear immediately. They are **only saved when the user presses "Save to ledger"**. Even then, store only the claims, short quotes, references, verdicts and scores, plus the SHA-256 fingerprint of the text. Never store the document text.

### Shared features
- **Results page** at `/a/[id]` with a shareable link. It shows a forest-plot list of claims (dot = trust estimate, bar = 90% band, dot size = amount of evidence). Each claim expands to show which runs made it, its sources with PubMed links and DOIs, and the arithmetic (α, β, mean, band). Documents also get filters: All / Citation problems / No citation / Low trust / Properly cited.
- **Drift:** when the same question is asked again, show how each claim's trust moved since the last time.
- **Ledger explorer** at `/ledger`: the chain of blocks, a "Verify chain" button, and a "Simulate an edit" button. Simulating an edit changes a copy in the browser only, never the database, and shows exactly which block breaks.
- **Method page** at `/method`: port the "How the score works" text and its citations from `prototype-app.js`.
- **Home page:** the two modes, the seeded vitamin D example, and recent public analyses.

## 2. Stack and architecture
- **Next.js (App Router) + TypeScript (strict) + Tailwind CSS.** Validate with zod. Use Prisma for the database: SQLite locally and Postgres in production.
- **Claude:** the official Anthropic TypeScript SDK (`@anthropic-ai/sdk`), server-side only. Read the model from `CLAUDE_MODEL` and default to `claude-sonnet-5-5`. Don't send a thinking config that disables thinking; Sonnet 5.5 rejects it. Check the current Anthropic API docs for parameters. Ask for JSON, validate it with zod, and retry once on invalid JSON. Run calls with a concurrency limit of 2–3 and back off on 429 or overloaded responses.
- **PubMed:** call NCBI E-utilities directly from the server: `esearch` to find PMIDs, `efetch` (XML) for titles, authors, year, journal, DOI, publication types and abstracts. Send `tool` and `email` parameters and an optional `NCBI_API_KEY`. Stay under 3 requests per second without a key (10 with a key). Cache PubMed lookups for 7 days; they're facts, unlike Claude runs.
- **Long jobs:** an analysis takes 1–3 minutes. Make it a background job: create a `Job` row, run the pipeline server-side, write progress to the row, and have the client poll `/api/jobs/[id]` (or use server-sent events). Use a host that allows multi-minute work, such as Railway, Render or Fly.io, not a short-timeout serverless function. Write the deploy guide for one of them.
- **Outbound network:** only `api.anthropic.com` and `eutils.ncbi.nlm.nih.gov`. Never fetch a URL that came from user input or model output.

## 3. PubMed checking (port `pubmedQueries`, `slimArticle`, `judgeCandidates`)
- Queries, stopping at the first one with results: DOI as `"<doi>"[aid]`; then `<surname>[Author] AND <year-1>:<year+1>[dp] AND <4 longest title words>`; then the same with 2 words; then the 6 longest title words.
- Match by DOI. Otherwise compare titles by word overlap (Jaccard similarity), plus author surname and year.
  - **Exact** (counts ×1.0): Jaccard ≥ 0.75 and year within 1.
  - **Close** (×0.8, and show the real title): same author with overlap ≥ 0.6, or same author and year with overlap ≥ 0.35.
  - **Not found:** counts ×0 and adds 0.25 of a vote against the claim.
  - **Not checkable** (guidelines, books, web pages): ×0.5.
- Use PubMed's publication types to correct the source type: Systematic Review or Meta-Analysis means `systematic-review`, otherwise `peer-reviewed`.
- Show a "found on PubMed" link (`https://pubmed.ncbi.nlm.nih.gov/<pmid>/`) and the DOI link for every verified source, and credit PubMed (US National Library of Medicine) on the page.

## 4. Scoring (must match `trust-ledger-core.js` exactly)
- **Questions:** α = 1 + (runs that made the claim) + (support from sources); β = 1 + 0.5 × (silent runs) + (runs with a conflicting claim) + (opposition from sources) + 0.25 × (cited sources not found).
  - Source weight = type weight × (1 + 0.25 per extra run citing it, capped at ×2) × check multiplier.
  - Type weights: systematic review 0.95, peer-reviewed 0.85, government 0.80, book 0.65, preprint 0.55, news 0.40, other 0.30, blog 0.25.
- **Documents:** each review vote adds (for, against): supported (1, 0), partly (0.5, 0.5), contradicted (0, 1), unsure (0.25, 0.25). The best cited source adds weight × share of "yes" votes to α, and weight × (1 − share) × 0.5 to β. Untraceable citations add 0.25 to β.
  - Citation verdict from the share of "yes" votes: ≥ 0.6 Properly cited, 0.35–0.6 Partly backed, < 0.35 Source doesn't back it.
- **Both:** trust = α/(α+β); the band is the Beta 5th–95th percentile.
  - Tiers: Strong if the band's lower edge ≥ 0.60, Moderate if ≥ 0.35, otherwise Thin. Contested if any run disagreed and the trust is < 0.60.
- Write unit tests that load `reference/trust-ledger-core.js` in Node and check that your TypeScript gives the same results (to 1e-9) on the example data and on randomised inputs.

## 5. Ledger (port the hash chain)
- Blocks: `{i, t, kind, analysisId, ref, prev, payloadHash, hash}`.
  - `payloadHash` = SHA-256 of canonical JSON (sorted keys) of the block's content.
  - `hash` = SHA-256 of the canonical header.
  - Kinds: `genesis`, `run`, `consensus`, `check`, `seal` for questions; `document`, `extract`, `check`, `run`, `seal` for documents.
- Every analysis ends with a `seal` whose payload holds the Merkle root of its run payloads and the scores.
- Append blocks inside a database transaction with a lock, so concurrent saves can't fork the chain.
- `GET /api/ledger/verify` recomputes every hash. The ledger explorer shows the result per block.
- Add a `GET /api/ledger/head` endpoint returning the latest hash, so anyone can keep a copy and check later that nothing was rewritten.
- **Phase 6 (stretch):** anchor each seal's Merkle root on Bitcoin with OpenTimestamps (free, no wallet). Store the `.ots` proof and show "anchored" once it's confirmed.

## 6. Security and safety (this goes on GitHub and the public internet)
- **Secrets:** env vars only (`ANTHROPIC_API_KEY`, `DATABASE_URL`, `DEMO_ACCESS_CODE`, `ADMIN_TOKEN`, `NCBI_API_KEY`, `NCBI_EMAIL`). Commit a `.env.example` with placeholders, and keep `.env*` in `.gitignore`. Never send any key to the browser and never log it.
- **Spending:** anyone can view, but running a new analysis needs `DEMO_ACCESS_CODE`.
  - Compare the code in constant time, and set an httpOnly, Secure, SameSite=Strict cookie after a correct code.
  - Rate-limit per IP (e.g. 5 analyses per hour) and add a global daily cap (`MAX_DAILY_ANALYSES`). Show a friendly message when a limit is hit.
  - Show an estimated cost per analysis in the admin view.
- **Input limits:** validate everything with zod. Questions are 10–500 characters, runs must be 3, 5 or 7, and document text is capped at 60,000 characters with at most 40 claims. Reject anything else.
- **Prompt injection:** document text and model output are untrusted data.
  - Wrap document text in clear delimiters and tell the model to treat it as content, not instructions.
  - Validate all model output against schemas and clip string lengths.
  - Model output never chooses URLs, files or tools; the only follow-up action is a PubMed lookup built from parsed fields.
- **XSS:** render model and user text as plain text. No `dangerouslySetInnerHTML`, and only allow `https://pubmed.ncbi.nlm.nih.gov/` and `https://doi.org/` links.
- **Headers:** a strict Content-Security-Policy, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `frame-ancestors 'none'`.
- **Privacy:**
  - Never store raw document text or uploaded files, and keep document text out of logs.
  - Put a short notice on the document page saying what's sent to Claude and PubMed and what's saved.
  - Add an admin-only delete (protected by `ADMIN_TOKEN`) that removes an analysis's content but keeps tombstone blocks, so the chain still verifies.
- **Repo hygiene:**
  - Pin dependency versions, `npm audit` clean, Dependabot config, and a `SECURITY.md`.
  - Use a GitHub Actions workflow that runs lint, typecheck and tests on every push.
  - No real data, keys or personal information in the repo.
  - Production errors return generic messages without stack traces.

## 7. Design
- Match `reference/prototype-style.css`: one calm column, a journal feel (Newsreader display, Atkinson Hyperlegible body, JetBrains Mono for hashes), and a cobalt accent.
- Tier colours: green Strong, amber Moderate, grey Thin, red Contested.
- Claims are drawn as a forest plot and ledger blocks as linked "receipts". Light and dark themes.
- Mobile first: most people will open a shared link on a phone. Keyboard accessible, visible focus, respects reduced motion.
- Show clear progress while a job runs: Runs → Match → PubMed → Seal, or Read → References → Claims → PubMed → Review.

## 8. Demo data
Seed the database with the vitamin D example (`reference/example-seed.js`) and its real PubMed checks (`reference/example-pubmed-results.js`), sealed into the chain, so the home page is never empty.

## 9. Tests
- **Unit:** scoring parity with the reference, hash chain and tamper detection, Merkle root, PubMed matcher (DOI, exact, close, not found), JSON normalisers, `splitDocument`, and that `normType('peer-reviewed')` stays peer-reviewed.
- **Integration:** both pipelines with Claude and PubMed mocked, including a test that fails if all runs come back identical.
- **End-to-end (Playwright):** generate a small PDF and a .docx fixture. Each should have one real citation (DOI 10.1136/bmj.i6583), one made-up citation, one guideline, one citation number missing from the reference list, and one uncited claim. Check the five verdicts come out as Properly cited, Reference not found, Cited but can't be checked, Citation not in reference list, and No citation.

## 10. Phases
1. Project setup, TypeScript port of the core, parity tests, Prisma schema, and seeding the example.
2. Question mode end to end: jobs, Claude runs, matching, PubMed, scoring, results page, ledger blocks.
3. Document mode end to end: browser file reading, the pipeline, results with filters, Save to ledger.
4. Ledger explorer, verify, tamper simulation, drift, method page, home page polish.
5. Security hardening (section 6), README, deploy guide, GitHub Actions.
6. Stretch: OpenTimestamps anchoring.

**README:** short numbered copy-paste steps to run it locally and to deploy. List every env var, give a rough cost per question and per document at current Sonnet 5.5 prices ($2 per million input tokens, $10 per million output), and say how to rotate the access code.
