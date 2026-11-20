/* Seeds the ledger: a genesis block, then the vitamin D example with its real PubMed checks, sealed.
 * Safe to run more than once: it skips whatever is already there. */
import 'dotenv/config';
import { makeCheckRecord, makeSeal } from '../src/core/ledger';
import { EXAMPLE } from '../src/data/example';
import { exampleChecks, EXAMPLE_CHECKED_AT } from '../src/data/example-checks';
import { db, isPostgres } from '../src/server/db/client';
import { ensureGenesis } from '../src/server/ledger/append';
import { commitToLedger } from '../src/server/ledger/commit';
import { verifyLedger } from '../src/server/ledger/state';

async function main() {
  const postgres = isPostgres();
  if (await ensureGenesis(db, postgres)) console.log('Genesis block created.');

  if (await db.analysis.findUnique({ where: { id: EXAMPLE.id } })) {
    console.log('Example already seeded.');
  } else {
    const an = structuredClone(EXAMPLE);
    makeCheckRecord(an, exampleChecks(an), EXAMPLE_CHECKED_AT);
    an.seal = makeSeal(an);
    const blocks = await commitToLedger(db, an, { postgres, example: true, model: 'Claude · default tier' });
    console.log(`Example sealed into blocks ${blocks[0]!.i}–${blocks.at(-1)!.i}.`);
  }

  const v = await verifyLedger(db);
  console.log(`Chain: ${v.blocks.length} blocks, ${v.ok ? 'verifies' : 'DOES NOT VERIFY'}. Head ${v.blocks.at(-1)?.hash}`);
  if (!v.ok) process.exitCode = 1;
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
