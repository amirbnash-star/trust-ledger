# Trust Ledger

Shows how much you can trust an AI-researched answer or a document, one claim at a time, and records every step in a tamper-evident hash chain.

> Work in progress. Full setup, deploy and cost notes arrive in phase 5.

## Run locally

1. `npm ci`
2. `cp .env.example .env`
3. `npm run db:setup`: creates the SQLite database, the genesis block and the sealed vitamin D example
4. `npm run dev`, then open http://localhost:3000

## Checks

- `npm test`: unit and integration tests. They include parity tests that score against `reference/trust-ledger-core.js` and must agree to 1e-9.
- `npm run lint`
- `npm run typecheck`
