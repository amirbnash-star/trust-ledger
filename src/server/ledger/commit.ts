/* Saving a sealed analysis: the Analysis row and its blocks are written in one transaction. */
import { normQ, r3 } from '@/core/normalise';
import { blocksForAnalysis } from '@/core/ledger';
import { scoreAnalysis } from '@/core/score-question';
import { scoreDocument } from '@/core/score-document';
import type { Analysis, Block } from '@/core/types';
import type { PrismaClient } from '@/generated/prisma/client';
import { appendBlocks } from './append';

export interface CommitMeta {
  postgres: boolean;
  example?: boolean;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  /** Plain-language caveats shown on the results page (e.g. "2 of 5 runs failed"). */
  notes?: string[];
}

/** Headline numbers kept beside the analysis so listings don't need to rescore it. */
export function summarise(an: Analysis, notes: string[] = []) {
  const sc = an.kind === 'document' ? scoreDocument(an) : scoreAnalysis(an);
  return { claims: sc.claims.length, counts: sc.counts, agreement: r3(sc.agreement), runs: sc.N, notes };
}

export interface AnalysisSummary {
  claims: number;
  counts: Record<string, number>;
  agreement: number;
  runs: number;
  notes: string[];
}

/** Everything about an analysis except id, kind, title, timestamps and the seal. */
function dataOf(an: Analysis) {
  const { id: _id, kind: _kind, question: _q, createdAt: _c, seal: _s, example: _e, ...rest } = an as Analysis & { example?: boolean };
  return rest;
}

export async function commitToLedger(db: PrismaClient, an: Analysis, meta: CommitMeta): Promise<Block[]> {
  const pending = blocksForAnalysis(an);
  return appendBlocks(db, an.id, pending, {
    postgres: meta.postgres,
    before: async (tx) => {
      await tx.analysis.create({
        data: {
          id: an.id,
          kind: an.kind === 'document' ? 'document' : 'question',
          title: an.question,
          normQ: an.kind === 'document' ? '' : normQ(an.question),
          runsN: an.runs.length,
          example: !!meta.example,
          createdAt: new Date(an.createdAt),
          data: JSON.parse(JSON.stringify(dataOf(an))),
          seal: JSON.parse(JSON.stringify(an.seal)),
          summary: summarise(an, meta.notes),
          model: meta.model ?? null,
          tokensIn: meta.tokensIn ?? 0,
          tokensOut: meta.tokensOut ?? 0,
          costUsd: meta.costUsd ?? 0,
        },
      });
    },
  });
}
