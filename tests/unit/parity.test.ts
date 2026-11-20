/* Scoring parity: the TypeScript port must reproduce reference/trust-ledger-core.js to 1e-9. */
import { describe, expect, it } from 'vitest';
import { betaCdf, betaQuantile } from '@/core/beta';
import { scoreAnalysis } from '@/core/score-question';
import { scoreDocument } from '@/core/score-document';
import { drift } from '@/core/drift';
import { makeCheckRecord, makeDocSeal, makeSeal } from '@/core/ledger';
import { EXAMPLE } from '@/data/example';
import { exampleChecks, EXAMPLE_CHECKED_AT } from '@/data/example-checks';
import { TL } from '../helpers/reference';
import { expectClose } from '../helpers/close';
import { randomDocument, randomQuestion, rng } from '../helpers/random';
import type { QuestionAnalysis } from '@/core/types';

const clone = <T>(x: T): T => structuredClone(x);
const RANDOM_CASES = 400;

describe('Beta distribution', () => {
  it('matches the reference CDF and quantiles', () => {
    const r = rng(7);
    for (let n = 0; n < 300; n++) {
      const a = 0.5 + r.next() * 20, b = 0.5 + r.next() * 20, x = r.next(), p = r.next();
      expectClose(betaCdf(x, a, b), TL.betaCdf(x, a, b));
      expectClose(betaQuantile(p, a, b), TL.betaQuantile(p, a, b));
    }
  });
});

describe('question scoring', () => {
  it('matches the reference on the vitamin D example without checks', () => {
    expectClose(scoreAnalysis(clone(EXAMPLE)), TL.scoreAnalysis(clone(EXAMPLE)));
  });

  it('matches the reference on the example with its real PubMed checks, and the check records agree', () => {
    const mine = clone(EXAMPLE), theirs = clone(EXAMPLE);
    const checks = exampleChecks(mine);
    const recMine = makeCheckRecord(mine, clone(checks), EXAMPLE_CHECKED_AT);
    const recTheirs = TL.makeCheckRecord(theirs, clone(checks), EXAMPLE_CHECKED_AT);
    expectClose(recMine, recTheirs);
    expectClose(scoreAnalysis(mine), TL.scoreAnalysis(theirs));
    expectClose(makeSeal(mine), TL.makeSeal(theirs));
  });

  it(`matches the reference on ${RANDOM_CASES} randomised analyses`, () => {
    for (let s = 1; s <= RANDOM_CASES; s++) {
      const an = randomQuestion(s);
      expectClose(scoreAnalysis(clone(an)), TL.scoreAnalysis(clone(an)), 1e-9, `seed ${s}`);
      expectClose(makeSeal(clone(an)), TL.makeSeal(clone(an)), 1e-9, `seal seed ${s}`);
    }
  });

  it('drift matches the reference', () => {
    for (let s = 1; s <= 60; s++) {
      const a = randomQuestion(s), b = randomQuestion(s + 1000);
      expectClose(drift(clone(a), clone(b)), TL.drift(clone(a), clone(b)));
    }
    const later: QuestionAnalysis = { ...clone(EXAMPLE), id: 'later', createdAt: '2026-11-20T00:00:00.000Z' };
    expectClose(drift(clone(EXAMPLE), later), TL.drift(clone(EXAMPLE), clone(later)));
  });
});

describe('document scoring', () => {
  it(`matches the reference on ${RANDOM_CASES} randomised documents`, () => {
    for (let s = 1; s <= RANDOM_CASES; s++) {
      const an = randomDocument(s);
      expectClose(scoreDocument(clone(an)), TL.scoreDocument(clone(an)), 1e-9, `seed ${s}`);
      expectClose(makeDocSeal(clone(an)), TL.makeDocSeal(clone(an)), 1e-9, `seal seed ${s}`);
    }
  });

  it('check records on documents match, including the no-runs-yet case', () => {
    for (let s = 1; s <= 50; s++) {
      const an = randomDocument(s);
      const checks = clone(an.checks?.[0]?.checks ?? {});
      an.checks = [];
      const a = clone(an), b = clone(an);
      expectClose(makeCheckRecord(a, clone(checks), 't'), TL.makeCheckRecord(b, clone(checks), 't'));
    }
  });

  it('random generators exercise every citation verdict and tier', () => {
    const cites = new Set<string>(), tiers = new Set<string>();
    for (let s = 1; s <= RANDOM_CASES; s++) scoreDocument(randomDocument(s)).claims.forEach((c) => { cites.add(c.cite); tiers.add(c.tier); });
    expect([...cites].sort()).toEqual(['broken', 'miscited', 'not_found', 'partial', 'proper', 'unchecked', 'uncited', 'unclear']);
    expect([...tiers].sort()).toEqual(['contested', 'moderate', 'strong', 'thin']);
  });
});
