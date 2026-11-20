import { afterEach, describe, expect, it } from 'vitest';
import { resetEnvCache } from '@/server/env';
import { checkCode, issueToken, safeEqual, verifyToken } from '@/server/security/access';
import { QuestionInput } from '@/server/schemas';

function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetEnvCache();
}

afterEach(() => setEnv({ DEMO_ACCESS_CODE: undefined, SESSION_SECRET: undefined }));

describe('access code', () => {
  it('compares in constant time and accepts only the right code', () => {
    setEnv({ DEMO_ACCESS_CODE: 'open-sesame', SESSION_SECRET: 's'.repeat(32) });
    expect(safeEqual('a', 'a')).toBe(true);
    expect(safeEqual('a', 'ab')).toBe(false);
    expect(checkCode('open-sesame')).toBe(true);
    expect(checkCode('open-sesam')).toBe(false);
  });

  it('issues tokens that expire and stop working when the code or secret rotates', () => {
    setEnv({ DEMO_ACCESS_CODE: 'one', SESSION_SECRET: 's'.repeat(32) });
    const t = issueToken().value;
    expect(verifyToken(t)).toBe(true);
    expect(verifyToken(t, Date.now() + 31 * 24 * 3600 * 1000)).toBe(false);
    expect(verifyToken(t.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')))).toBe(false);
    expect(verifyToken('garbage')).toBe(false);
    setEnv({ DEMO_ACCESS_CODE: 'two' });
    expect(verifyToken(t)).toBe(false);
    setEnv({ DEMO_ACCESS_CODE: 'one', SESSION_SECRET: 't'.repeat(32) });
    expect(verifyToken(t)).toBe(false);
  });

  it('is off when no code is configured', () => {
    setEnv({ DEMO_ACCESS_CODE: undefined });
    expect(checkCode('')).toBe(false);
    expect(verifyToken('123.abc')).toBe(false);
  });
});

describe('question input', () => {
  it('accepts 10–500 characters and 3, 5 or 7 runs only', () => {
    expect(QuestionInput.safeParse({ question: 'Does X cause Y?', runs: 5 }).success).toBe(true);
    expect(QuestionInput.safeParse({ question: 'short', runs: 5 }).success).toBe(false);
    expect(QuestionInput.safeParse({ question: 'x'.repeat(501), runs: 5 }).success).toBe(false);
    expect(QuestionInput.safeParse({ question: 'Does X cause Y?', runs: 4 }).success).toBe(false);
    expect(QuestionInput.safeParse({ question: 'Does X cause Y?', runs: '5' }).success).toBe(false);
    expect(QuestionInput.safeParse({ question: 'Does X cause Y?', runs: 5, extra: 1 }).success).toBe(false);
  });
});
