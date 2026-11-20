/* Rebuilding analyses from database rows, and verifying the chain against them. */
import { GENESIS, REDACTED, payloadForBlock, verifyBlocks, type BlockVerdict, type LedgerState } from '@/core/ledger';
import type { Analysis, Block } from '@/core/types';
import type { PrismaClient } from '@/generated/prisma/client';
import { toBlock } from './append';

export interface AnalysisRow {
  id: string;
  kind: string;
  title: string;
  example: boolean;
  createdAt: Date;
  data: unknown;
  seal: unknown;
  deletedAt: Date | null;
}

/** The analysis object exactly as it was hashed, or null if its content was deleted. */
export function analysisFromRow(row: AnalysisRow): Analysis | null {
  if (row.deletedAt || !row.data) return null;
  const base = {
    ...(row.data as object),
    id: row.id,
    question: row.title,
    createdAt: row.createdAt.toISOString(),
    seal: row.seal ?? undefined,
  };
  if (row.kind === 'document') return { ...base, kind: 'document' } as Analysis;
  return { ...base, ...(row.example ? { example: true } : {}) } as Analysis;
}

export async function loadChain(db: PrismaClient): Promise<{ blocks: Block[]; state: LedgerState; deleted: Set<string> }> {
  const [blockRows, rows] = await Promise.all([
    db.block.findMany({ orderBy: { i: 'asc' } }),
    db.analysis.findMany(),
  ]);
  const analyses: Analysis[] = [];
  const deleted = new Set<string>();
  for (const r of rows) {
    const an = analysisFromRow(r);
    if (an) analyses.push(an);
    else deleted.add(r.id);
  }
  const blocks = blockRows.map(toBlock);
  return { blocks, state: { genesis: GENESIS, ledger: blocks, analyses }, deleted };
}

export async function verifyLedger(db: PrismaClient): Promise<{ ok: boolean; blocks: Block[]; results: BlockVerdict[] }> {
  const { blocks, state, deleted } = await loadChain(db);
  const results = verifyBlocks(blocks, (b) => (b.analysisId && deleted.has(b.analysisId) ? REDACTED : payloadForBlock(state, b)));
  return { ok: results.every((r) => r.ok), blocks, results };
}
