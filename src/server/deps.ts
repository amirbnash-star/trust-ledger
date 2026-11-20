/* Real or mock external services, chosen once from the environment. */
import { createClaude, type ClaudeCaller } from './claude/client';
import { db } from './db/client';
import { env } from './env';
import { createMockClaude } from './mock/claude';
import { createMockPubMed } from './mock/pubmed';
import { cachedPubMed } from './pubmed/cache';
import { createEutils, type PubMedClient } from './pubmed/eutils';

let pubmed: PubMedClient | null = null;

export function isMock() {
  return env().MOCK_EXTERNAL === '1';
}

/** A fresh Claude caller per job, so token usage is counted per analysis. */
export function claudeForJob(): ClaudeCaller {
  return isMock() ? createMockClaude() : createClaude();
}

/** One PubMed client per process, so its rate limit is shared by every job. */
export function pubmedClient(): PubMedClient {
  if (pubmed) return pubmed;
  const e = env();
  pubmed = isMock() ? createMockPubMed() : cachedPubMed(createEutils({ email: e.NCBI_EMAIL, apiKey: e.NCBI_API_KEY }), db);
  return pubmed;
}
