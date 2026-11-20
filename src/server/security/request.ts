/* Per-request helpers: the client IP (hashed before it is stored) and rate limits. */
import { createHmac } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';
import { env } from '../env';

/** The client IP. Behind the host's proxy the first X-Forwarded-For entry is the client. */
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  return (xff?.split(',')[0] ?? headers.get('x-real-ip') ?? 'unknown').trim().slice(0, 64);
}

/** IPs are never stored in the clear: a keyed hash is enough to count requests per address. */
export function hashIp(ip: string): string {
  const salt = env().SESSION_SECRET ?? 'dev-only-session-secret';
  return createHmac('sha256', salt).update('ip:' + ip).digest('hex').slice(0, 32);
}

export type LimitResult = { ok: true } | { ok: false; message: string };

/** Per-IP hourly limit and a global daily cap, counted from the Job table so they survive restarts. */
export async function checkLimits(db: PrismaClient, ipHash: string, now = new Date()): Promise<LimitResult> {
  const e = env();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [mine, today] = await Promise.all([
    db.job.count({ where: { ipHash, createdAt: { gte: hourAgo } } }),
    db.job.count({ where: { createdAt: { gte: dayStart } } }),
  ]);
  if (today >= e.MAX_DAILY_ANALYSES)
    return { ok: false, message: 'The demo has reached its limit of new analyses for today. Browse the existing ones, or come back tomorrow.' };
  if (mine >= e.MAX_ANALYSES_PER_IP_PER_HOUR)
    return { ok: false, message: `You can run ${e.MAX_ANALYSES_PER_IP_PER_HOUR} analyses an hour. Try again a little later.` };
  return { ok: true };
}
