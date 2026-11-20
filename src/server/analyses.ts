/* Reading analyses for pages. */
import { cache } from 'react';
import type { Analysis } from '@/core/types';
import { db } from './db/client';
import type { AnalysisSummary } from './ledger/commit';
import { analysisFromRow } from './ledger/state';

export interface LoadedAnalysis {
  id: string;
  kind: 'question' | 'document';
  title: string;
  example: boolean;
  createdAt: Date;
  model: string | null;
  deleted: boolean;
  summary: AnalysisSummary | null;
  an: Analysis | null;
}

export const getAnalysis = cache(async (id: string): Promise<LoadedAnalysis | null> => {
  if (!/^[0-9a-z-]{1,40}$/.test(id)) return null;
  const row = await db.analysis.findUnique({ where: { id } });
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind === 'document' ? 'document' : 'question',
    title: row.title,
    example: row.example,
    createdAt: row.createdAt,
    model: row.model,
    deleted: !!row.deletedAt,
    summary: (row.summary as AnalysisSummary | null) ?? null,
    an: analysisFromRow(row),
  };
});

export async function recentAnalyses(take = 12) {
  const rows = await db.analysis.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take,
    select: { id: true, kind: true, title: true, example: true, createdAt: true, runsN: true, summary: true },
  });
  return rows.map((r) => ({ ...r, summary: r.summary as AnalysisSummary | null }));
}
