/* Rebuilds the example's PubMed source checks from the recorded PubMed results, using the same matcher as live checks. */
import { judgeCandidates, shouldCheck, surnameOf, type SlimArticle } from '@/core/pubmed-match';
import { normTitle } from '@/core/normalise';
import type { QuestionAnalysis, QuotedSource, SourceCheck } from '@/core/types';
import { EXAMPLE_ARTICLES, EXAMPLE_CANDIDATES } from './example';

export const NOT_CHECKABLE_REASON = 'PubMed only indexes biomedical and life-science journal articles.';
export const EXAMPLE_CHECKED_AT = '2026-11-17T09:00:00.000Z';

/** Unique quoted sources across all runs, keyed by normalised title (first quote wins). */
export function uniqueSources(an: QuestionAnalysis): Record<string, QuotedSource> {
  const out: Record<string, QuotedSource> = {};
  an.runs.forEach((r) => r.claims.forEach((c) => (c.sources || []).forEach((s) => {
    const k = normTitle(s.title);
    if (k && !out[k]) out[k] = s;
  })));
  return out;
}

export function exampleChecks(an: QuestionAnalysis): Record<string, SourceCheck> {
  const checks: Record<string, SourceCheck> = {};
  const srcs = uniqueSources(an);
  for (const [k, s] of Object.entries(srcs)) {
    if (!shouldCheck(s)) { checks[k] = { status: 'not_checked', reason: NOT_CHECKABLE_REASON }; continue; }
    const pmids = EXAMPLE_CANDIDATES[surnameOf(s.authors) + ':' + s.year] || [];
    const arts: SlimArticle[] = pmids
      .map((p) => EXAMPLE_ARTICLES[p])
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map((a) => ({ ...a, abstract: '' }));
    checks[k] = judgeCandidates(s, arts);
  }
  return checks;
}
