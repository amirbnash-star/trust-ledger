/* Background jobs. An analysis takes 1-3 minutes, so the API creates a Job row, runs the pipeline in this
 * process and writes progress to the row; the browser polls /api/jobs/[id]. The app runs as a single instance,
 * so a job that was running when the process stopped is marked failed on the next start. */
import { costOf } from '../claude/client';
import { db, isPostgres } from '../db/client';
import { claudeForJob, pubmedClient } from '../deps';
import { commitToLedger } from '../ledger/commit';
import { newId } from '../util/ids';
import { PipelineError, runQuestion, type QuestionProgress } from './question';

const GENERIC_FAILURE = 'Something went wrong while running this analysis. Try again in a minute.';

export interface QuestionJobInput {
  question: string;
  runs: 3 | 5 | 7;
  ipHash: string;
}

/** Write progress at most every 400 ms, plus every stage change. */
function progressWriter(jobId: string) {
  let last = 0, lastStage = '', pending: QuestionProgress | null = null, timer: NodeJS.Timeout | null = null;
  const flush = async () => {
    timer = null;
    if (!pending) return;
    const p = pending;
    pending = null;
    last = Date.now();
    await db.job.update({ where: { id: jobId }, data: { step: p.stage, progress: JSON.parse(JSON.stringify(p)) } }).catch(() => undefined);
  };
  return {
    push(p: QuestionProgress) {
      pending = p;
      if (p.stage !== lastStage || Date.now() - last > 400) {
        lastStage = p.stage;
        void flush();
      } else if (!timer) timer = setTimeout(() => void flush(), 400);
    },
    async done() {
      if (timer) clearTimeout(timer);
      await flush();
    },
  };
}

async function runQuestionJob(jobId: string, input: QuestionJobInput) {
  const claude = claudeForJob();
  const writer = progressWriter(jobId);
  try {
    await db.job.update({ where: { id: jobId }, data: { status: 'running' } });
    const { analysis, notes, model } = await runQuestion(input.question, input.runs, { claude, pubmed: pubmedClient() }, (p) => writer.push(p));
    await writer.done();
    await commitToLedger(db, analysis, {
      postgres: isPostgres(),
      model,
      notes,
      tokensIn: claude.usage.inputTokens,
      tokensOut: claude.usage.outputTokens,
      costUsd: costOf(claude.usage, model),
    });
    await db.job.update({ where: { id: jobId }, data: { status: 'done', analysisId: analysis.id, finishedAt: new Date() } });
  } catch (err) {
    await writer.done();
    const message = err instanceof PipelineError ? err.message : GENERIC_FAILURE;
    if (!(err instanceof PipelineError)) console.error(`[job ${jobId}] failed:`, err instanceof Error ? err.name + ': ' + err.message : 'unknown error');
    await db.job.update({ where: { id: jobId }, data: { status: 'failed', error: message, finishedAt: new Date() } }).catch(() => undefined);
  }
}

export async function startQuestionJob(input: QuestionJobInput): Promise<string> {
  const id = newId(16);
  const progress: QuestionProgress = { stage: 'runs', runs: new Array(input.runs).fill('wait') };
  await db.job.create({
    data: { id, kind: 'question', status: 'queued', step: 'runs', progress: JSON.parse(JSON.stringify(progress)), input: { question: input.question, runs: input.runs }, ipHash: input.ipHash },
  });
  void runQuestionJob(id, input);
  return id;
}

/** Called once at server start: jobs left running by a previous process can't finish. */
export async function recoverJobs() {
  await db.job.updateMany({
    where: { status: { in: ['queued', 'running'] } },
    data: { status: 'failed', error: 'The server restarted while this analysis was running. Try again.', finishedAt: new Date() },
  });
}
