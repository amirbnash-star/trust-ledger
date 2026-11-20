/* The ledger against a real (temporary) SQLite database: seeding, concurrent appends, tampering and redaction. */
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '@/generated/prisma/client';
import { makeCheckRecord, makeSeal } from '@/core/ledger';
import { EXAMPLE } from '@/data/example';
import { exampleChecks, EXAMPLE_CHECKED_AT } from '@/data/example-checks';
import { appendBlocks, ensureGenesis } from '@/server/ledger/append';
import { commitToLedger } from '@/server/ledger/commit';
import { verifyLedger } from '@/server/ledger/state';
import type { QuestionAnalysis } from '@/core/types';

let dir: string;
let db: PrismaClient;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'tl-ledger-'));
  const url = 'file:' + join(dir, 'test.db');
  execSync('npx prisma db push', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

function sealedExample(id: string, question = EXAMPLE.question): QuestionAnalysis {
  const an = { ...structuredClone(EXAMPLE), id, question };
  delete an.example;
  makeCheckRecord(an, exampleChecks(an), EXAMPLE_CHECKED_AT);
  an.seal = makeSeal(an);
  return an;
}

describe('ledger in the database', () => {
  it('refuses to append before genesis, then creates genesis exactly once', async () => {
    await expect(commitToLedger(db, sealedExample('early'), { postgres: false })).rejects.toThrow(/genesis/);
    expect(await db.analysis.count()).toBe(0); // the transaction rolled back the Analysis row too
    const created = await Promise.all([ensureGenesis(db, false), ensureGenesis(db, false), ensureGenesis(db, false)]);
    expect(created.filter(Boolean)).toHaveLength(1);
    expect(await db.block.count()).toBe(1);
  });

  it('concurrent saves produce one linear chain that verifies', async () => {
    const ids = ['a1', 'a2', 'a3', 'a4', 'a5'];
    await Promise.all(ids.map((id) => commitToLedger(db, sealedExample(id), { postgres: false })));
    const blocks = await db.block.findMany({ orderBy: { i: 'asc' } });
    expect(blocks.map((b) => b.i)).toEqual(Array.from({ length: 1 + 8 * ids.length }, (_, i) => i));
    blocks.slice(1).forEach((b, n) => expect(b.prev).toBe(blocks[n]!.hash));
    const v = await verifyLedger(db);
    expect(v.ok).toBe(true);
  });

  it('a second process writing a duplicate block index is rejected by the unique constraint', async () => {
    const last = (await db.block.findFirst({ orderBy: { i: 'desc' } }))!;
    await expect(db.block.create({ data: { ...last, hash: 'x'.repeat(64), prev: 'y'.repeat(64) } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('editing what the results page shows breaks the chain at that block', async () => {
    const row = (await db.analysis.findUnique({ where: { id: 'a3' } }))!;
    const data = row.data as unknown as { runs: QuestionAnalysis['runs'] };
    data.runs[1]!.claims[0]!.text = 'Vitamin D cures everything.';
    await db.analysis.update({ where: { id: 'a3' }, data: { data: JSON.parse(JSON.stringify(data)) } });
    const v = await verifyLedger(db);
    const bad = v.results.filter((r) => !r.ok);
    expect(bad).toHaveLength(1);
    const blk = v.blocks.find((b) => b.i === bad[0]!.i)!;
    expect(blk).toMatchObject({ analysisId: 'a3', ref: 'run:2' });
    expect(bad[0]).toMatchObject({ payloadOk: false, hashOk: true, linkOk: true });
  });

  it('a deleted analysis leaves redacted blocks and the chain still verifies', async () => {
    await db.analysis.update({ where: { id: 'a3' }, data: { deletedAt: new Date() } });
    await db.$executeRawUnsafe(`UPDATE "Analysis" SET "data" = NULL, "seal" = NULL WHERE "id" = 'a3'`);
    const v = await verifyLedger(db);
    expect(v.ok).toBe(true);
    expect(v.results.filter((r) => r.redacted)).toHaveLength(8);
  });

  it('a block whose payload the analysis does not hold fails verification', async () => {
    await appendBlocks(db, 'a1', [{ kind: 'check', ref: 'check:9', payload: { note: 'orphan' } }], { postgres: false });
    const v = await verifyLedger(db);
    // a check block whose payload isn't in the analysis can't be verified: the chain reports it
    expect(v.results.at(-1)).toMatchObject({ ok: false, payloadOk: false, hashOk: true, linkOk: true });
  });
});
