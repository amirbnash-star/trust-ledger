/* Appending to the chain. Three guards stop concurrent saves from forking it:
 *  1. an in-process mutex (the app runs as one instance),
 *  2. a database lock inside the transaction (Postgres advisory lock; SQLite serialises writers),
 *  3. unique constraints on Block.i, Block.prev and Block.hash, with a retry if a write still collides. */
import { GENESIS, linkBlocks, type PendingBlock } from '@/core/ledger';
import type { Block, BlockKind } from '@/core/types';
import type { PrismaClient } from '@/generated/prisma/client';

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

const LOCK_KEY = 727274; // arbitrary, fixed advisory-lock id for the ledger

let tail: Promise<unknown> = Promise.resolve();
/** Run `fn` after every earlier call has finished (a simple async mutex). */
function serialise<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}

export const toBlock = (r: { i: number; t: string; kind: string; analysisId: string | null; ref: string; prev: string; payloadHash: string; hash: string }): Block => ({
  i: r.i, t: r.t, kind: r.kind as BlockKind, analysisId: r.analysisId, ref: r.ref, prev: r.prev, payloadHash: r.payloadHash, hash: r.hash,
});

async function lock(tx: Tx, postgres: boolean) {
  if (postgres) await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${LOCK_KEY})`);
}

const isUniqueViolation = (e: unknown) => !!e && typeof e === 'object' && (e as { code?: string }).code === 'P2002';

export interface AppendOptions {
  postgres: boolean;
  /** Runs inside the same transaction, before the blocks are written (e.g. to insert the Analysis row). */
  before?: (tx: Tx) => Promise<void>;
  t?: string;
}

/** Append blocks for one analysis (or a single standalone block) and return them. */
export async function appendBlocks(
  db: PrismaClient, analysisId: string | null, pending: PendingBlock[], opts: AppendOptions,
): Promise<Block[]> {
  return serialise(async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await db.$transaction(async (tx) => {
          await lock(tx, opts.postgres);
          if (opts.before) await opts.before(tx);
          const last = await tx.block.findFirst({ orderBy: { i: 'desc' } });
          const genesis = pending[0]?.kind === 'genesis';
          if (genesis && last) throw new GenesisExists();
          if (!genesis && !last) throw new Error('The ledger has no genesis block. Run the seed first.');
          const blocks = linkBlocks(last ? toBlock(last) : null, analysisId, pending, opts.t ?? new Date().toISOString());
          for (let n = 0; n < blocks.length; n++) {
            await tx.block.create({ data: blocks[n]! });
          }
          return blocks;
        });
      } catch (e) {
        if (isUniqueViolation(e) && attempt < 3) continue;
        throw e;
      }
    }
  });
}

class GenesisExists extends Error {}

/** Create the genesis block if the chain is empty. Returns true if it was created. */
export async function ensureGenesis(db: PrismaClient, postgres: boolean): Promise<boolean> {
  try {
    await appendBlocks(db, null, [{ kind: 'genesis', ref: 'genesis', payload: GENESIS }], { postgres });
    return true;
  } catch (e) {
    if (e instanceof GenesisExists || isUniqueViolation(e)) return false;
    throw e;
  }
}
