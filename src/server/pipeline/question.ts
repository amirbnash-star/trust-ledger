/* Question mode, end to end except saving: N independent runs -> judge -> PubMed -> seal.
 * Port of runAnalysis in reference/prototype-app.js. Pure apart from its injected dependencies, so tests can
 * mock Claude and PubMed. */
import { randomBytes } from 'node:crypto';
import { identicalRuns, makeCheckRecord, makeSeal } from '@/core/ledger';
import { normTitle } from '@/core/normalise';
import type { QuestionAnalysis, QuotedSource, Run } from '@/core/types';
import { ClaudeError, type ClaudeCaller } from '../claude/client';
import { JUDGE_SCHEMA, QUESTION_SYSTEM, RUN_SCHEMA, judgePrompt, normaliseConsensus, normaliseRun, runPrompt } from '../claude/question';
import { checkItems } from '../pubmed/check';
import type { PubMedClient } from '../pubmed/eutils';
import { newId } from '../util/ids';
import { mapLimit } from '../util/limit';

export type StepState = 'wait' | 'busy' | 'done' | 'fail';

export interface QuestionProgress {
  stage: 'runs' | 'match' | 'pubmed' | 'seal';
  runs: StepState[];
  checkDone?: number;
  checkTotal?: number;
}

export interface QuestionDeps {
  claude: ClaudeCaller;
  pubmed: PubMedClient;
  now?: () => Date;
  id?: () => string;
  nonce?: () => string;
}

/** A failure the user should see as-is. */
export class PipelineError extends Error {}

export interface QuestionResult {
  analysis: QuestionAnalysis;
  notes: string[];
  model: string;
}

/** Unique quoted sources across all runs, keyed by normalised title (first quote wins). */
export function uniqueSources(an: { runs: Run[] }): Record<string, QuotedSource> {
  const out: Record<string, QuotedSource> = {};
  an.runs.forEach((r) => r.claims.forEach((c) => (c.sources || []).forEach((s) => {
    const k = normTitle(s.title);
    if (k && !out[k]) out[k] = s;
  })));
  return out;
}

export async function runQuestion(
  question: string, N: number, deps: QuestionDeps, onProgress: (p: QuestionProgress) => void = () => {},
): Promise<QuestionResult> {
  const now = deps.now ?? (() => new Date());
  const nonce = (deps.nonce ?? (() => Date.now().toString(36) + randomBytes(3).toString('hex')))();
  const progress: QuestionProgress = { stage: 'runs', runs: new Array<StepState>(N).fill('wait') };
  const emit = () => onProgress(structuredClone(progress));
  const runs: Run[] = [];
  const notes: string[] = [];
  let model = '';
  let fatal: ClaudeError | null = null;

  async function doRun(i: number) {
    if (fatal) return;
    progress.runs[i - 1] = 'busy';
    emit();
    try {
      const { value, model: m } = await deps.claude.ask({
        label: `run ${i}`,
        system: QUESTION_SYSTEM,
        prompt: runPrompt(question, i, N, nonce),
        schema: RUN_SCHEMA,
        parse: (json) => normaliseRun(json, i, 'pending'),
      });
      if (!value.claims.length) throw new ClaudeError('invalid_output', 'no claims');
      model ||= m;
      runs.push({ ...value, model: m });
      progress.runs[i - 1] = 'done';
    } catch (err) {
      progress.runs[i - 1] = 'fail';
      if (err instanceof ClaudeError && err.code === 'auth') fatal = err;
    }
    emit();
  }

  emit();
  // Run 1 alone first, so a broken key or a refusal stops the batch before it spends more.
  await doRun(1);
  await mapLimit(Array.from({ length: N - 1 }, (_, k) => k + 2), 3, doRun);

  if (fatal) throw new PipelineError('Claude rejected the server’s API key, so nothing was run.');
  if (runs.length < 2) throw new PipelineError('Fewer than two runs came back with usable answers. Try again, or rephrase the question.');
  if (runs.length < N) notes.push(`${N - runs.length} of ${N} runs failed. The analysis uses the ${runs.length} that finished.`);
  runs.sort((a, b) => a.i - b.i);

  progress.stage = 'match';
  emit();
  let consensus;
  try {
    consensus = (
      await deps.claude.ask({
        label: 'judge',
        system: QUESTION_SYSTEM,
        prompt: judgePrompt(question, runs),
        schema: JUDGE_SCHEMA,
        parse: (json) => normaliseConsensus(json, runs),
      })
    ).value;
  } catch {
    throw new PipelineError('The runs finished, but matching their claims failed. Try again.');
  }

  const an: QuestionAnalysis = { id: (deps.id ?? newId)(), question, createdAt: now().toISOString(), runs, consensus };

  const srcs = uniqueSources(an);
  if (Object.keys(srcs).length) {
    progress.stage = 'pubmed';
    emit();
    const { checks } = await checkItems(srcs, deps.pubmed, (d, t) => {
      progress.checkDone = d;
      progress.checkTotal = t;
      emit();
    });
    const vals = Object.values(checks);
    if (vals.length && vals.every((c) => c.status === 'error' || c.status === 'not_checked') && vals.some((c) => c.status === 'error'))
      notes.push('PubMed didn’t answer, so sources count as unchecked (half weight).');
    makeCheckRecord(an, checks, now().toISOString());
  }

  progress.stage = 'seal';
  emit();
  an.seal = makeSeal(an);
  if (identicalRuns(an)) notes.push('All runs came back word for word the same, so agreement here means nothing.');
  return { analysis: an, notes, model };
}
