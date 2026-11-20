/* Drift: how each claim's trust moved between two analyses of the same question. Ported from the reference. */
import { scoreAnalysis } from './score-question';
import type { QuestionAnalysis, Tier } from './types';

const STOP: Record<string, 1> = {
  this: 1, that: 1, with: 1, from: 1, have: 1, been: 1, were: 1, does: 1, into: 1, than: 1, their: 1, there: 1,
  which: 1, about: 1, more: 1, some: 1, when: 1, they: 1, also: 1, only: 1,
};

function tokens(s: unknown): Record<string, 1> {
  const out: Record<string, 1> = {};
  String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').forEach((w) => {
    if (w.length > 3 && !STOP[w]) out[w] = 1;
  });
  return out;
}

function jaccard(a: Record<string, 1>, b: Record<string, 1>): number {
  const ka = Object.keys(a), kb = Object.keys(b);
  let inter = 0;
  ka.forEach((k) => { if (b[k]) inter++; });
  const uni = ka.length + kb.length - inter;
  return uni ? inter / uni : 0;
}

export interface Drift {
  prevId: string;
  prevAt: string;
  matched: { statement: string; from: number; to: number; fromTier: Tier; toTier: Tier }[];
  added: { statement: string; to: number; toTier: Tier }[];
  dropped: { statement: string; from: number; fromTier: Tier }[];
}

export function drift(prevAn: QuestionAnalysis, an: QuestionAnalysis): Drift {
  const A = scoreAnalysis(prevAn).claims, B = scoreAnalysis(an).claims;
  const used: Record<string, true> = {};
  const matched: Drift['matched'] = [], added: Drift['added'] = [];
  B.forEach((b) => {
    const tb = tokens(b.statement);
    let best: (typeof A)[number] | null = null, bestJ = 0;
    A.forEach((a) => {
      if (used[a.id]) return;
      const j = jaccard(tokens(a.statement), tb);
      if (j > bestJ) { bestJ = j; best = a; }
    });
    const bb = best as (typeof A)[number] | null;
    if (bb && bestJ >= 0.4) {
      used[bb.id] = true;
      matched.push({ statement: b.statement, from: bb.mean, to: b.mean, fromTier: bb.tier, toTier: b.tier });
    } else added.push({ statement: b.statement, to: b.mean, toTier: b.tier });
  });
  const dropped = A.filter((a) => !used[a.id]).map((a) => ({ statement: a.statement, from: a.mean, fromTier: a.tier }));
  return { prevId: prevAn.id, prevAt: prevAn.createdAt, matched, added, dropped };
}
