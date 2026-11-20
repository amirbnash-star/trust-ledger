/* The hash chain: blocks, seals, check records and verification. Ported from reference/trust-ledger-core.js.
 * Pure functions only; the database layer (src/server/ledger) stores blocks and payloads and calls these. */
import { canon, hashOf, merkleRoot, sha256 } from './hash';
import { r3 } from './normalise';
import { DOC_METHOD, METHOD } from './score-constants';
import { scoreAnalysis } from './score-question';
import { scoreDocument } from './score-document';
import type {
  Analysis, Block, BlockCheck, BlockHead, BlockKind, CheckRecord, DocumentAnalysis, QuestionAnalysis, Seal, SourceCheck,
} from './types';

export const ZERO = '0'.repeat(64);

/** Payload of the first block. Fixed, so every install of the app starts from the same genesis payload hash. */
export const GENESIS = {
  app: 'Trust Ledger',
  version: 1,
  note: 'Each analysis appends its runs, consensus, source checks and a seal. Every block commits to the one before it.',
} as const;

export function runPayload(an: { question: string }, r: unknown) {
  return { question: an.question, run: r };
}

export function headOf(b: BlockHead): BlockHead {
  return { i: b.i, t: b.t, kind: b.kind, analysisId: b.analysisId, ref: b.ref, prev: b.prev, payloadHash: b.payloadHash };
}

export function makeBlock(
  prevHash: string, i: number, kind: BlockKind, analysisId: string | null, ref: string, payloadHash: string, t: string,
): Block {
  const head: BlockHead = { i, t, kind, analysisId, ref, prev: prevHash, payloadHash };
  return { ...headOf(head), hash: sha256(canon(head)) };
}

export const blockHash = (b: BlockHead) => sha256(canon(headOf(b)));

/** Scores recorded in a check record: [mean, lo, hi] for both kinds (seals add the citation verdict for documents). */
function scoresOf(an: Analysis): Record<string, unknown[]> {
  const scores: Record<string, unknown[]> = {};
  const claims = an.kind === 'document' ? scoreDocument(an).claims : scoreAnalysis(an).claims;
  claims.forEach((c) => { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi)]; });
  return scores;
}

const runsRoot = (an: Analysis) => merkleRoot(an.runs.map((r) => hashOf(runPayload(an, r))));

export function makeSeal(an: QuestionAnalysis): Seal {
  const sc = scoreAnalysis(an);
  const scores: Record<string, unknown[]> = {};
  sc.claims.forEach((c) => { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi)]; });
  return { method: METHOD, merkleRoot: runsRoot(an), agreement: r3(sc.agreement), scores };
}

export function makeDocSeal(an: DocumentAnalysis): Seal {
  const sc = scoreDocument(an);
  const scores: Record<string, unknown[]> = {};
  sc.claims.forEach((c) => { scores[c.id] = [r3(c.mean), r3(c.lo), r3(c.hi), c.cite]; });
  return { method: DOC_METHOD, document: an.doc.file.textHash, merkleRoot: runsRoot(an), agreement: r3(sc.agreement), scores };
}

/** Add a PubMed check record to an analysis (mutates it, as the reference does) and return the record. */
export function makeCheckRecord(an: Analysis, checks: Record<string, SourceCheck>, t: string): CheckRecord {
  const rec: CheckRecord = { method: 'pubmed-v1', source: 'PubMed', checkedAt: t, checks };
  an.checks = (an.checks || []).concat([rec]);
  if (an.kind === 'document' && !(an.runs && an.runs.length)) return rec;
  rec.scores = scoresOf(an);
  return rec;
}

/** A block to append, before it is linked into the chain. */
export interface PendingBlock {
  kind: BlockKind;
  ref: string;
  payload: unknown;
}

/** The blocks an analysis adds to the chain, in order. Questions: runs, consensus, checks, seal.
 * Documents: document, extract, checks, runs, seal. */
export function blocksForAnalysis(an: Analysis): PendingBlock[] {
  if (!an.seal) throw new Error('Analysis must be sealed before it is committed.');
  const out: PendingBlock[] = [];
  if (an.kind === 'document') {
    out.push({ kind: 'document', ref: 'document', payload: an.doc.file });
    out.push({ kind: 'extract', ref: 'extract', payload: an.doc.extract });
    (an.checks || []).forEach((c, i) => out.push({ kind: 'check', ref: 'check:' + i, payload: c }));
    an.runs.forEach((r) => out.push({ kind: 'run', ref: 'run:' + r.i, payload: runPayload(an, r) }));
  } else {
    an.runs.forEach((r) => out.push({ kind: 'run', ref: 'run:' + r.i, payload: runPayload(an, r) }));
    out.push({ kind: 'consensus', ref: 'consensus', payload: an.consensus });
    (an.checks || []).forEach((c, i) => out.push({ kind: 'check', ref: 'check:' + i, payload: c }));
  }
  out.push({ kind: 'seal', ref: 'seal', payload: an.seal });
  return out;
}

/** Link pending blocks onto a chain whose last block is `prev` (null for an empty chain). */
export function linkBlocks(prev: Block | null, analysisId: string | null, pending: PendingBlock[], t: string): Block[] {
  const out: Block[] = [];
  let p = prev;
  for (const pb of pending) {
    const b = makeBlock(p ? p.hash : ZERO, p ? p.i + 1 : 0, pb.kind, analysisId, pb.ref, hashOf(pb.payload), t);
    out.push(b);
    p = b;
  }
  return out;
}

/* ---------- In-memory state, as in the prototype (used by the seed, tests and the browser tamper simulation) ---------- */
export interface LedgerState {
  genesis: unknown;
  ledger: Block[];
  analyses: Analysis[];
}

export function makeGenesis(state: LedgerState, t: string) {
  state.ledger = [makeBlock(ZERO, 0, 'genesis', null, 'genesis', hashOf(state.genesis), t)];
}

export function commitAnalysis(state: LedgerState, an: Analysis, t: string) {
  const prev = state.ledger[state.ledger.length - 1] ?? null;
  state.ledger.push(...linkBlocks(prev, an.id, blocksForAnalysis(an), t));
  state.analyses.push(an);
}

export function payloadForBlock(state: LedgerState, b: BlockHead): unknown {
  if (b.kind === 'genesis') return state.genesis;
  const an = state.analyses.filter((a) => a.id === b.analysisId)[0];
  if (!an) return null;
  if (b.kind === 'run') {
    const i = Number(b.ref.split(':')[1]);
    const r = (an.runs as { i: number }[]).filter((x) => x.i === i)[0];
    return r ? runPayload(an, r) : null;
  }
  if (b.kind === 'consensus') return an.kind === 'document' ? null : an.consensus;
  if (b.kind === 'check') return (an.checks || [])[Number(b.ref.split(':')[1])] || null;
  if (b.kind === 'document') return an.kind === 'document' ? an.doc.file : null;
  if (b.kind === 'extract') return an.kind === 'document' ? an.doc.extract : null;
  if (b.kind === 'seal') return an.seal ?? null;
  return null;
}

/** Marker a payload resolver returns for a block whose content an admin deleted. */
export const REDACTED = Symbol('redacted');

export interface BlockVerdict extends BlockCheck {
  redacted: boolean;
}

/** Recompute every block's header hash, link and (where the payload is still held) payload hash.
 * A redacted payload can't be checked, but its header and link still are, so the chain still verifies. */
export function verifyBlocks(blocks: Block[], payloadOf: (b: Block) => unknown): BlockVerdict[] {
  let prevHash = ZERO;
  return blocks.map((b) => {
    const p = payloadOf(b);
    const redacted = p === REDACTED;
    const payloadOk = redacted || (p != null && hashOf(p) === b.payloadHash);
    const hashOk = blockHash(b) === b.hash;
    const linkOk = b.prev === prevHash;
    prevHash = b.hash;
    return { i: b.i, ok: payloadOk && hashOk && linkOk, payloadOk, hashOk, linkOk, redacted };
  });
}

/** Same shape as the reference's verifyChain. */
export function verifyChain(state: LedgerState): BlockCheck[] {
  return verifyBlocks(state.ledger, (b) => payloadForBlock(state, b)).map(({ i, ok, payloadOk, hashOk, linkOk }) => ({
    i, ok, payloadOk, hashOk, linkOk,
  }));
}

/** True if every run gave the same answer and claims: a sign the runs were cached rather than independent. */
export function identicalRuns(an: Analysis): boolean {
  if (an.kind === 'document' || !an.runs || an.runs.length < 2) return false;
  const sig = (r: QuestionAnalysis['runs'][number]) =>
    canon({ a: r.answer, c: r.claims.map((c) => [c.text, (c.sources || []).map((s) => s.title)]) });
  const first = sig(an.runs[0]!);
  return an.runs.every((r) => sig(r) === first);
}
