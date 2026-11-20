/* Question mode end to end with Claude and PubMed mocked: runs -> judge -> PubMed -> seal -> ledger. */
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '@/generated/prisma/client';
import { identicalRuns, makeSeal } from '@/core/ledger';
import { scoreAnalysis } from '@/core/score-question';
import { ClaudeError, type AskOptions, type ClaudeCaller } from '@/server/claude/client';
import { createMockClaude } from '@/server/mock/claude';
import { createMockPubMed } from '@/server/mock/pubmed';
import { ensureGenesis } from '@/server/ledger/append';
import { commitToLedger } from '@/server/ledger/commit';
import { verifyLedger } from '@/server/ledger/state';
import { PipelineError, runQuestion, type QuestionProgress } from '@/server/pipeline/question';

const Q = 'Does vitamin D supplementation prevent respiratory infections?';

/** Wraps a caller and records every prompt it was sent. */
function recording(inner: ClaudeCaller) {
  const prompts: string[] = [];
  const caller: ClaudeCaller = {
    usage: inner.usage,
    ask<T>(o: AskOptions<T>) { prompts.push(o.prompt); return inner.ask(o); },
  };
  return { caller, prompts };
}

/** A broken Claude that ignores the prompt and replays one stored answer, like the prototype's early caching bug. */
function cachingClaude(): ClaudeCaller {
  const real = createMockClaude();
  let first: unknown = null;
  return {
    usage: real.usage,
    async ask<T>(o: AskOptions<T>) {
      if (o.label === 'judge') return real.ask(o);
      if (!first) first = (await real.ask({ ...o, parse: (j) => j })).value;
      return { value: o.parse(first), model: 'mock' };
    },
  };
}

describe('question pipeline', () => {
  it('runs N independent runs, matches claims, checks PubMed and seals', async () => {
    const { caller, prompts } = recording(createMockClaude());
    const progress: QuestionProgress[] = [];
    const { analysis: an, notes } = await runQuestion(Q, 5, { claude: caller, pubmed: createMockPubMed(), nonce: () => 'batch42' }, (p) => progress.push(p));

    // Each run is its own call, with its run number and the batch id: never cached or reused.
    const runPrompts = prompts.filter((p) => p.startsWith('You are run'));
    expect(runPrompts).toHaveLength(5);
    expect(new Set(runPrompts).size).toBe(5);
    runPrompts.forEach((p) => expect(p).toContain('(batch batch42)'));
    expect(runPrompts.map((p) => Number(p.match(/^You are run (\d+) of 5/)![1])).sort()).toEqual([1, 2, 3, 4, 5]);

    // THE INDEPENDENCE CHECK: this fails if all runs come back identical.
    expect(identicalRuns(an)).toBe(false);

    expect(an.runs.map((r) => r.i)).toEqual([1, 2, 3, 4, 5]);
    expect(an.consensus.clusters.length).toBeGreaterThan(2);
    expect(an.checks).toHaveLength(1);
    const checks = Object.values(an.checks![0]!.checks);
    expect(checks.some((c) => c.status === 'verified')).toBe(true);
    expect(checks.some((c) => c.status === 'not_found')).toBe(true);
    expect(checks.some((c) => c.status === 'not_checked')).toBe(true);
    expect(an.seal).toEqual(makeSeal(an));
    expect(notes).toEqual([]);
    expect(progress.map((p) => p.stage).filter((s, i, a) => a[i - 1] !== s)).toEqual(['runs', 'match', 'pubmed', 'seal']);

    const sc = scoreAnalysis(an);
    const covid = sc.claims.find((c) => /COVID/.test(c.statement))!;
    expect(covid.tier).toBe('contested');
    expect(covid.pen).toBeGreaterThan(0); // its made-up source wasn't found on PubMed
  });

  it('flags runs that came back identical (the bug the independence test guards against)', async () => {
    const { analysis, notes } = await runQuestion(Q, 3, { claude: cachingClaude(), pubmed: createMockPubMed() });
    expect(identicalRuns(analysis)).toBe(true);
    expect(notes.join(' ')).toMatch(/word for word the same/);
  });

  it('keeps going when some runs fail, and stops when fewer than two succeed', async () => {
    const real = createMockClaude();
    const flaky: ClaudeCaller = {
      usage: real.usage,
      async ask<T>(o: AskOptions<T>) {
        if (/^You are run [24] of/.test(o.prompt)) throw new ClaudeError('refusal', 'declined');
        return real.ask(o);
      },
    };
    const { analysis, notes } = await runQuestion(Q, 5, { claude: flaky, pubmed: createMockPubMed() });
    expect(analysis.runs.map((r) => r.i)).toEqual([1, 3, 5]);
    expect(notes[0]).toMatch(/2 of 5 runs failed/);

    const dead: ClaudeCaller = { usage: real.usage, ask: async () => { throw new ClaudeError('invalid_output', 'x'); } };
    await expect(runQuestion(Q, 3, { claude: dead, pubmed: createMockPubMed() })).rejects.toBeInstanceOf(PipelineError);
  });

  it('stops after run 1 when the API key is rejected', async () => {
    const real = createMockClaude();
    let calls = 0;
    const noKey: ClaudeCaller = { usage: real.usage, ask: async () => { calls++; throw new ClaudeError('auth', 'bad key'); } };
    await expect(runQuestion(Q, 7, { claude: noKey, pubmed: createMockPubMed() })).rejects.toThrow(/API key/);
    expect(calls).toBe(1);
  });

  it('still seals when PubMed is down, counting sources as unchecked', async () => {
    const down = { search: async () => { throw new Error('down'); }, fetch: async () => [] };
    const { analysis, notes } = await runQuestion(Q, 3, { claude: createMockClaude(), pubmed: down });
    expect(notes.join(' ')).toMatch(/PubMed didn’t answer/);
    expect(analysis.seal).toBeDefined();
  });
});

describe('question pipeline into the ledger', () => {
  let dir: string;
  let db: PrismaClient;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'tl-q-'));
    const url = 'file:' + join(dir, 'test.db');
    execSync('npx prisma db push', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
    db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  }, 60_000);
  afterAll(async () => {
    await db?.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });

  it('commits the analysis with run, consensus, check and seal blocks, and the chain verifies', async () => {
    await ensureGenesis(db, false);
    const { analysis } = await runQuestion(Q, 3, { claude: createMockClaude(), pubmed: createMockPubMed() });
    const blocks = await commitToLedger(db, analysis, { postgres: false, model: 'mock', notes: [] });
    expect(blocks.map((b) => b.kind)).toEqual(['run', 'run', 'run', 'consensus', 'check', 'seal']);
    expect((await verifyLedger(db)).ok).toBe(true);
    const row = await db.analysis.findUnique({ where: { id: analysis.id } });
    expect(row?.summary).toMatchObject({ runs: 3, notes: [] });
  });
});
