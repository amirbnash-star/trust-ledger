/* Hashing, the chain, Merkle roots, the PubMed matcher, normalisers and splitDocument. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canon, merkleRoot, sha256 } from '@/core/hash';
import {
  GENESIS, REDACTED, ZERO, commitAnalysis, identicalRuns, makeCheckRecord, makeGenesis, makeSeal, verifyBlocks, verifyChain,
  type LedgerState,
} from '@/core/ledger';
import { cleanDoi, normStance, normSupport, normTitle, normType, normVerdict } from '@/core/normalise';
import { judgeCandidates, pubmedQueries, shouldCheck, titleSim, type SlimArticle } from '@/core/pubmed-match';
import { splitDocument } from '@/core/split-document';
import { EXAMPLE, EXAMPLE_ARTICLES, EXAMPLE_CANDIDATES } from '@/data/example';
import { exampleChecks, EXAMPLE_CHECKED_AT } from '@/data/example-checks';
import { TL, refPubmed, refSeed } from '../helpers/reference';
import { randomDocument, randomQuestion, rng } from '../helpers/random';
import type { QuestionAnalysis } from '@/core/types';

const clone = <T>(x: T): T => structuredClone(x);
const art = (pmid: string): SlimArticle => ({ ...EXAMPLE_ARTICLES[pmid]!, abstract: '' });

describe('example data', () => {
  it('is an exact copy of the reference files', () => {
    expect(EXAMPLE).toEqual(refSeed);
    expect(EXAMPLE_ARTICLES).toEqual(refPubmed.A);
    expect(Object.values(EXAMPLE_CANDIDATES).flat().sort()).toEqual(Object.values(refPubmed.CANDIDATES as Record<string, string[]>).flat().sort());
  });
});

describe('sha256 and canonical JSON', () => {
  it('matches node:crypto, including multi-block and non-ASCII input', () => {
    const r = rng(3);
    const inputs = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'α β — “quotes” 🧪'];
    for (let n = 0; n < 50; n++) inputs.push(Array.from({ length: r.int(0, 300) }, () => String.fromCharCode(r.int(32, 0x2fff))).join(''));
    for (const s of inputs) {
      expect(sha256(s)).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
      expect(sha256(s)).toBe(TL.sha256(s));
    }
  });

  it('sorts keys, drops undefined fields and matches the reference', () => {
    expect(canon({ b: 1, a: [1, { d: undefined, c: 'x' }], u: undefined })).toBe('{"a":[1,{"c":"x"}],"b":1}');
    expect(canon([undefined])).toBe('[null]');
    for (let s = 1; s <= 30; s++) expect(canon(randomQuestion(s))).toBe(TL.canon(randomQuestion(s)));
  });
});

describe('Merkle root', () => {
  it('handles empty, single, even and odd levels like the reference', () => {
    expect(merkleRoot([])).toBe(sha256(''));
    const h = ['a', 'b', 'c', 'd', 'e'].map(sha256);
    expect(merkleRoot(h.slice(0, 1))).toBe(h[0]);
    expect(merkleRoot(h.slice(0, 2))).toBe(sha256(h[0]! + h[1]!));
    expect(merkleRoot(h.slice(0, 3))).toBe(sha256(sha256(h[0]! + h[1]!) + sha256(h[2]! + h[2]!)));
    for (let n = 0; n <= 9; n++) expect(merkleRoot(h.concat(h).slice(0, n))).toBe(TL.merkleRoot(h.concat(h).slice(0, n)));
  });
});

function exampleState(): { mine: LedgerState; theirs: { genesis: unknown; ledger: unknown[]; analyses: unknown[] } } {
  const t = '2026-11-14T10:00:00.000Z';
  const mine: LedgerState = { genesis: GENESIS, ledger: [], analyses: [] };
  const theirs = { genesis: clone(GENESIS), ledger: [] as unknown[], analyses: [] as unknown[] };
  makeGenesis(mine, t);
  TL.makeGenesis(theirs, t);
  const a = clone(EXAMPLE), b = clone(EXAMPLE);
  makeCheckRecord(a, exampleChecks(a), EXAMPLE_CHECKED_AT);
  TL.makeCheckRecord(b, exampleChecks(b), EXAMPLE_CHECKED_AT);
  a.seal = makeSeal(a);
  b.seal = TL.makeSeal(b);
  commitAnalysis(mine, a, EXAMPLE.createdAt);
  TL.commitAnalysis(theirs, b, EXAMPLE.createdAt);
  const d = randomDocument(5), d2 = clone(d);
  d.runs = d.runs.length ? d.runs : [{ i: 1, verdicts: [] }];
  d2.runs = clone(d.runs);
  d.seal = TL.makeDocSeal(clone(d));
  d2.seal = clone(d.seal);
  commitAnalysis(mine, d, '2026-11-15T00:00:00.000Z');
  TL.commitDocument(theirs, d2, '2026-11-15T00:00:00.000Z');
  return { mine, theirs };
}

describe('hash chain', () => {
  it('produces the same blocks as the reference for questions and documents', () => {
    const { mine, theirs } = exampleState();
    expect(mine.ledger).toEqual(theirs.ledger);
    expect(mine.ledger[0]!.prev).toBe(ZERO);
    expect(mine.ledger.map((b) => b.kind)).toEqual([
      'genesis', 'run', 'run', 'run', 'run', 'run', 'consensus', 'check', 'seal',
      'document', 'extract', ...mine.ledger.slice(11).map((b) => b.kind),
    ]);
    expect(mine.ledger.at(-1)!.kind).toBe('seal');
    expect(verifyChain(mine).every((v) => v.ok)).toBe(true);
    expect(verifyChain(mine)).toEqual(TL.verifyChain(theirs));
  });

  it('detects an edited payload, an edited header and a broken link, at the right block', () => {
    const { mine } = exampleState();
    const an = mine.analyses[0] as QuestionAnalysis;
    an.runs[2]!.claims[0]!.text = 'Vitamin D cures everything.';
    const v = verifyChain(mine);
    const bad = v.filter((x) => !x.ok);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toMatchObject({ i: 3, payloadOk: false, hashOk: true, linkOk: true });

    const s2 = exampleState().mine;
    s2.ledger[4]!.payloadHash = sha256('forged');
    const v2 = verifyChain(s2);
    expect(v2[4]).toMatchObject({ ok: false, payloadOk: false, hashOk: false, linkOk: true });

    const s3 = exampleState().mine;
    s3.ledger[4]!.hash = sha256('forged');
    const v3 = verifyChain(s3);
    expect(v3[4]).toMatchObject({ hashOk: false });
    expect(v3[5]).toMatchObject({ linkOk: false });
    expect(v3.filter((x) => !x.ok).map((x) => x.i)).toEqual([4, 5]);
  });

  it('a redacted payload still verifies its header and link', () => {
    const { mine } = exampleState();
    const v = verifyBlocks(mine.ledger, (b) => (b.analysisId === 'example-vitd' ? REDACTED : null));
    expect(v.filter((x) => x.redacted).length).toBe(8);
    expect(v.filter((x) => x.redacted).every((x) => x.ok)).toBe(true);
  });

  it('flags identical runs', () => {
    expect(identicalRuns(EXAMPLE)).toBe(false);
    const same = clone(EXAMPLE);
    same.runs = same.runs.map((r, i) => ({ ...clone(EXAMPLE.runs[0]!), i: i + 1 }));
    expect(identicalRuns(same)).toBe(true);
    expect(identicalRuns(same)).toBe(TL.identicalRuns(same));
  });
});

describe('PubMed matcher', () => {
  const all = EXAMPLE.runs.flatMap((r) => r.claims.flatMap((c) => c.sources || []));
  const src = (prefix: string) => all.find((s) => s.title.startsWith(prefix))!;

  it('matches by DOI first, whatever the title says', () => {
    const chk = judgeCandidates({ title: 'Completely different words', doi: 'https://doi.org/10.1136/BMJ.I6583.' }, [art('28202713')]);
    expect(chk).toMatchObject({ status: 'verified', match: 'exact', pmid: '28202713', type: 'systematic-review' });
  });

  it('finds an exact title match and corrects the type from PubMed', () => {
    const chk = judgeCandidates(src('The effect of vitamin'), [art('33444565')]);
    expect(chk).toMatchObject({ status: 'verified', match: 'exact', pmid: '33444565', type: 'peer-reviewed' });
  });

  it('finds a close match for the mis-remembered CORONAVIT title and picks the right paper', () => {
    const s = src('Test and treat');
    const chk = judgeCandidates(s, [art('36145196'), art('36215226')]);
    expect(chk).toMatchObject({ status: 'verified', match: 'close', pmid: '36215226' });
    expect(chk).toEqual(TL.judgeCandidates(s, [art('36145196'), art('36215226')]));
  });

  it('reports not found when nothing matches', () => {
    const chk = judgeCandidates({ title: 'Quantum effects of homeopathy on sleep', authors: 'Nobody X', year: 2019 }, [art('28202713')]);
    expect(chk).toEqual({ status: 'not_found', candidates: 1 });
  });

  it('builds queries in order, with a quoted DOI first', () => {
    const qs = pubmedQueries({ ...src('Vitamin D supplementation to prevent acute respiratory tract'), doi: 'doi: 10.1136/bmj.i6583' });
    expect(qs[0]).toBe('"10.1136/bmj.i6583"[aid]');
    expect(qs[1]).toMatch(/^martineau\[Author\] AND 2016:2018\[dp\] AND (\w+ ){3}\w+$/);
    expect(qs[2]).toMatch(/^martineau\[Author\] AND 2016:2018\[dp\] AND \w+ \w+$/);
    expect(qs[3]!.split(' ')).toHaveLength(6);
    // Apart from the quoted DOI, identical to the reference.
    const noDoi = src('Vitamin D supplementation to prevent acute respiratory tract');
    expect(pubmedQueries(noDoi)).toEqual(TL.pubmedQueries(noDoi));
    expect(qs.slice(1)).toEqual(TL.pubmedQueries(noDoi));
  });

  it('only checks sources PubMed could index', () => {
    expect(shouldCheck(src('COVID-19 rapid'))).toBe(false);
    expect(shouldCheck(src('Vitamin D and Health'))).toBe(false);
    expect(shouldCheck({ title: 'x', type: 'other', venue: 'The Lancet' })).toBe(true);
    expect(shouldCheck({ title: 'x', type: 'government', doi: '10.1/x' })).toBe(true);
  });

  it('the example checks find 5 of 5 journal sources and skip the 2 guidelines', () => {
    const checks = Object.values(exampleChecks(EXAMPLE));
    expect(checks.filter((c) => c.status === 'verified')).toHaveLength(5);
    expect(checks.filter((c) => c.status === 'not_checked')).toHaveLength(2);
    expect(checks.filter((c) => c.status === 'verified' && c.match === 'close')).toHaveLength(1);
  });

  it('title similarity matches the reference', () => {
    expect(titleSim('Vitamin D trials', 'vitamin d trial')).toEqual({ overlap: 1, jaccard: 1 });
  });
});

describe('normalisers', () => {
  it("normType('peer-reviewed') stays peer-reviewed", () => {
    expect(normType('peer-reviewed')).toBe('peer-reviewed');
    expect(normType('Peer reviewed journal')).toBe('peer-reviewed');
    expect(normType('systematic-review')).toBe('systematic-review');
    expect(normType('meta-analysis')).toBe('systematic-review');
    expect(normType('NICE guideline')).toBe('government');
    expect(normType('medRxiv')).toBe('preprint');
    expect(normType(undefined)).toBe('other');
  });

  it('agree with the reference on a spread of inputs', () => {
    const xs = ['supports', 'contradicts', 'refutes', 'Partly supported', 'partly', 'no', 'not really', 'Yes', 'backs it', 'N/A', 'none',
      'unsure', 'True', 'incorrect', 'mixed', '', null, undefined, 'doesn\'t', 'blog post', 'news', 'press', 'book chapter', 'arXiv'];
    for (const x of xs) {
      expect(normType(x)).toBe(TL.normType(x));
      expect(normStance(x)).toBe(TL.normStance(x));
      expect(normVerdict(x)).toBe(TL.normVerdict(x));
      expect(normSupport(x)).toBe(TL.normSupport(x));
      expect(normTitle(x)).toBe(TL.normTitle(x));
      expect(cleanDoi(x)).toBe(TL.cleanDoi(x));
    }
  });
});

describe('splitDocument', () => {
  const body = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i}. ` + 'Some sentence about trials. '.repeat(20)).join('\n\n');

  it('splits the body from the reference list at the last heading', () => {
    const text = body(10) + '\n\nReferences\n1. Martineau AR et al. BMJ 2017.\n2. Someone. 2020.';
    const s = splitDocument(text);
    expect(s.hasRefs).toBe(true);
    expect(s.refs.startsWith('1. Martineau')).toBe(true);
    expect(s.chunks.join('')).not.toContain('Martineau');
    expect(s).toEqual(TL.splitDocument(text));
  });

  it('ignores a "References" heading in the first 30% of the text', () => {
    const text = 'References\n\n' + body(10);
    expect(splitDocument(text).hasRefs).toBe(false);
  });

  it('chunks long text under 9000 characters and truncates at 45000', () => {
    const text = body(200) + '\n\n' + 'x'.repeat(20000);
    const s = splitDocument(text);
    expect(s.truncated).toBe(true);
    expect(s.analysedChars).toBe(45000);
    expect(s.chunks.every((c) => c.length <= 9000)).toBe(true);
    expect(s).toEqual(TL.splitDocument(text));
  });

  it('agrees with the reference on messy line endings and headings', () => {
    const texts = [
      body(3).replace(/\n/g, '\r\n') + '\r\n\r\n2. Bibliography:\r\nA. 2001.',
      body(4) + '\n\nWORKS CITED\n\nB. 2002.',
      ' ' + body(2) + '\n\n\n\n\nLiterature cited \nC.',
      '',
    ];
    for (const t of texts) expect(splitDocument(t)).toEqual(TL.splitDocument(t));
  });
});
