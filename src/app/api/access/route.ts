import { cookies } from 'next/headers';
import { z } from 'zod';
import { fail, json, readJson } from '@/server/http';
import { ACCESS_COOKIE, accessConfigured, checkCode, cookieOptions, issueToken, verifyToken } from '@/server/security/access';

const Body = z.object({ code: z.string().min(1).max(200) });

/** Whether this browser may run analyses. */
export async function GET() {
  const jar = await cookies();
  return json({ configured: accessConfigured(), unlocked: verifyToken(jar.get(ACCESS_COOKIE)?.value) });
}

/** Exchange the access code for a cookie. */
export async function POST(req: Request) {
  if (!accessConfigured()) return fail('Running new analyses is turned off on this server.', 403);
  const body = Body.safeParse(await readJson(req, 2_000));
  if (!body.success) return fail('Enter the access code.', 400);
  if (!checkCode(body.data.code)) {
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return fail('That code isn’t right.', 401);
  }
  const t = issueToken();
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, t.value, cookieOptions(t.maxAge));
  return json({ unlocked: true });
}
