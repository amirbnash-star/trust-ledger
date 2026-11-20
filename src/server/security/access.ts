/* The demo access code. Anyone can view; running a new analysis (which spends money) needs the code.
 * A correct code sets an httpOnly, Secure, SameSite=Strict cookie holding an expiry and an HMAC. The HMAC key
 * mixes SESSION_SECRET with the access code itself, so rotating either one logs everybody out. */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

export const ACCESS_COOKIE = 'tl_access';
const MAX_AGE_S = 30 * 24 * 60 * 60;

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Constant-time comparison (hashing first makes lengths equal). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha(a), sha(b));
}

function key(): Buffer | null {
  const e = env();
  if (!e.DEMO_ACCESS_CODE) return null;
  const secret = e.SESSION_SECRET ?? (e.NODE_ENV === 'production' ? null : 'dev-only-session-secret');
  if (!secret) return null;
  return createHmac('sha256', secret).update('access:' + e.DEMO_ACCESS_CODE).digest();
}

const sign = (k: Buffer, exp: number) => createHmac('sha256', k).update('tl-access-v1:' + exp).digest('base64url');

/** Whether running analyses is possible at all (a code and, in production, a session secret are configured). */
export function accessConfigured(): boolean {
  return key() !== null;
}

export function checkCode(code: string): boolean {
  const e = env();
  return !!e.DEMO_ACCESS_CODE && accessConfigured() && safeEqual(code, e.DEMO_ACCESS_CODE);
}

export function issueToken(now = Date.now()): { value: string; maxAge: number } {
  const k = key();
  if (!k) throw new Error('Access is not configured.');
  const exp = Math.floor(now / 1000) + MAX_AGE_S;
  return { value: exp + '.' + sign(k, exp), maxAge: MAX_AGE_S };
}

export function verifyToken(value: string | undefined, now = Date.now()): boolean {
  const k = key();
  if (!k || !value) return false;
  const [expS, mac] = value.split('.');
  const exp = Number(expS);
  if (!Number.isInteger(exp) || !mac || exp < now / 1000) return false;
  return safeEqual(mac, sign(k, exp));
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: env().NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge,
});
