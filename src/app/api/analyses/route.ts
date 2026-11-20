import { cookies, headers } from 'next/headers';
import { db } from '@/server/db/client';
import { fail, json, readJson } from '@/server/http';
import { startQuestionJob } from '@/server/pipeline/jobs';
import { QuestionInput } from '@/server/schemas';
import { ACCESS_COOKIE, verifyToken } from '@/server/security/access';
import { checkLimits, clientIp, hashIp } from '@/server/security/request';


/** Start a question analysis. Needs the access cookie; rate-limited per IP and per day. */
export async function POST(req: Request) {
  const jar = await cookies();
  if (!verifyToken(jar.get(ACCESS_COOKIE)?.value)) return fail('Enter the access code to run a new analysis.', 401);
  const parsed = QuestionInput.safeParse(await readJson(req, 4_000));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid request.', 400);
  const ipHash = hashIp(clientIp(await headers()));
  const limit = await checkLimits(db, ipHash);
  if (!limit.ok) return fail(limit.message, 429);
  const jobId = await startQuestionJob({ ...parsed.data, ipHash });
  return json({ jobId }, 202);
}
