/* Seeded random analyses for parity tests. They deliberately include messy input: odd type and stance strings,
 * dangling cluster members, one-sided conflicts, missing verdicts and references the claims can't resolve. */
import type { DocumentAnalysis, QuestionAnalysis, SourceCheck } from '@/core/types';

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  return { next, int, pick, chance: (p: number) => next() < p };
}
type R = ReturnType<typeof rng>;

const TYPES = ['systematic-review', 'peer-reviewed', 'government', 'book', 'preprint', 'news', 'blog', 'other',
  'Meta-analysis', 'RCT', 'journal article', 'NICE guideline', 'medRxiv', 'press release', '', 'website'] as const;
const STANCES = ['supports', 'contradicts', 'mentions', 'Supports strongly', 'refutes', 'neutral', '', 'confirms'] as const;
const WORDS = ['vitamin', 'respiratory', 'infection', 'trial', 'randomised', 'cohort', 'review', 'children', 'adults',
  'mortality', 'supplementation', 'effect', 'risk', 'prevention', 'outcomes', 'analysis'] as const;

function checkFor(r: R): SourceCheck {
  const s = r.next();
  if (s < 0.45) return { status: 'verified', match: r.chance(0.6) ? 'exact' : 'close', pmid: String(r.int(1e6, 4e7)), doi: '', title: 'T', journal: 'J', year: 2020,
    type: r.chance(0.5) ? 'systematic-review' : 'peer-reviewed' };
  if (s < 0.6) return { status: 'verified', match: 'exact', pmid: '1', doi: '', title: 'T', journal: 'J', year: '', type: 'peer-reviewed' };
  if (s < 0.8) return { status: 'not_found', candidates: r.int(0, 5) };
  return { status: 'not_checked', reason: 'x' };
}

export function randomQuestion(seed: number): QuestionAnalysis {
  const r = rng(seed);
  const titles = Array.from({ length: r.int(1, 9) }, (_, i) =>
    i === 0 && r.chance(0.1) ? '!!!' : Array.from({ length: r.int(2, 7) }, () => r.pick(WORDS)).join(' ') + (r.chance(0.3) ? ' ' + i : ''));
  const N = r.int(1, 7);
  const runs = Array.from({ length: N }, (_, ri) => ({
    i: ri + 1,
    model: 'm',
    answer: r.chance(0.2) ? 'same' : 'a' + r.int(0, 3),
    claims: Array.from({ length: r.int(0, 7) }, (_, ci) => ({
      id: `r${ri + 1}c${ci + 1}`,
      text: 'claim ' + r.int(0, 20),
      sources: Array.from({ length: r.int(0, 4) }, () => ({
        title: r.pick(titles), authors: r.chance(0.8) ? 'Smith J et al.' : '', year: r.chance(0.8) ? r.int(1990, 2025) : '',
        venue: 'BMJ', type: r.pick(TYPES), stance: r.pick(STANCES),
      })),
    })),
  }));
  const ids = runs.flatMap((x) => x.claims.map((c) => c.id));
  const nCl = Math.max(1, r.int(1, Math.max(1, ids.length)));
  const clusters = Array.from({ length: nCl }, (_, k) => ({ id: 'k' + (k + 1), statement: 'statement ' + k, members: [] as string[], conflictsWith: [] as string[] }));
  ids.forEach((id) => r.pick(clusters).members.push(id));
  if (r.chance(0.2)) clusters[0]!.members.push('r99c1');
  clusters.forEach((cl) => {
    if (r.chance(0.3)) cl.conflictsWith.push(r.pick(clusters).id);
    if (r.chance(0.05)) cl.conflictsWith.push('k404');
  });
  const an: QuestionAnalysis = { id: 'q' + seed, question: 'Q?', createdAt: '2026-01-01T00:00:00.000Z', runs, consensus: { summary: 's', clusters } };
  if (r.chance(0.75)) {
    const checks: Record<string, SourceCheck> = {};
    titles.forEach((t) => { if (r.chance(0.8)) checks[t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90)] = checkFor(r); });
    an.checks = [{ method: 'pubmed-v1', source: 'PubMed', checkedAt: 't', checks }];
  }
  return an;
}

const VERDICTS = ['supported', 'partly supported', 'contradicted', 'unsure', 'True', 'mixed', 'incorrect', '', 'no idea'] as const;
const SUPPORTS = ['yes', 'partly', 'no', 'unclear', null, 'null', 'N/A', 'Yes, it backs it', 'does not', 'maybe', ''] as const;

export function randomDocument(seed: number): DocumentAnalysis {
  const r = rng(seed);
  const nRefs = r.int(0, 6);
  const refs = Array.from({ length: nRefs }, (_, i) => ({
    id: 'R' + (i + 1), marker: String(i + 1), title: 't' + i, authors: 'A', year: 2020 as number | '', venue: 'v', doi: '',
    type: r.pick(['peer-reviewed', 'systematic-review', 'government', 'book', 'other', 'blog'] as const),
  }));
  const claims = Array.from({ length: r.int(0, 12) }, (_, i) => {
    const cited = r.chance(0.7);
    return {
      id: 'd' + (i + 1), text: 'claim ' + i, quote: r.chance(0.8) ? 'q' + i : undefined,
      markers: cited ? [String(r.int(1, 8))] : r.chance(0.1) ? ['[9]'] : [],
      refs: cited && nRefs && r.chance(0.8) ? Array.from(new Set([r.pick(refs).id, ...(r.chance(0.3) ? ['R40'] : [])])) : [],
    };
  });
  const N = r.int(0, 7);
  // Some documents lean towards agreement, so every tier (including Strong) gets exercised.
  const lean = r.chance(0.3);
  const runs = Array.from({ length: N }, (_, ri) => ({
    i: ri + 1, model: 'm',
    verdicts: claims.filter(() => r.chance(0.9)).map((c) => ({
      id: c.id, verdict: lean && r.chance(0.9) ? 'supported' : r.pick(VERDICTS), source: lean && r.chance(0.8) ? 'yes' : r.pick(SUPPORTS),
    })),
  }));
  const checks: Record<string, SourceCheck> = {};
  refs.forEach((ref) => { if (r.chance(0.8)) checks[ref.id] = checkFor(r); });
  return {
    id: 'doc' + seed, kind: 'document', question: 'Document: x.pdf', createdAt: '2026-01-01T00:00:00.000Z',
    doc: {
      file: { name: 'x.pdf', size: 1, type: 'application/pdf', textHash: 'f'.repeat(64), chars: 1, bodyChars: 1, analysedChars: 1, truncated: false },
      extract: { hasRefs: r.chance(0.7), refs, claims },
    },
    runs,
    checks: r.chance(0.8) ? [{ method: 'pubmed-v1', source: 'PubMed', checkedAt: 't', checks }] : [],
  };
}
