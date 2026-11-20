import { db } from '@/server/db/client';
import { fail, json } from '@/server/http';

/** Poll a job's progress. Job ids are random and the response holds no user content beyond progress. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-z]{8,32}$/.test(id)) return fail('Not found.', 404);
  const job = await db.job.findUnique({ where: { id }, select: { status: true, step: true, progress: true, error: true, analysisId: true, kind: true } });
  if (!job) return fail('Not found.', 404);
  return json(job);
}
