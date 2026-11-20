/* Server configuration from environment variables, validated once. Secrets never leave the server. */
import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().default('file:./dev.db'),
  ANTHROPIC_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
  /** Thinking depth for every Claude call. Sonnet 5.5 defaults to high; medium keeps runs quick and cheap. */
  CLAUDE_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
  CLAUDE_CONCURRENCY: z.coerce.number().int().min(1).max(3).default(3),
  DEMO_ACCESS_CODE: z.string().optional(),
  ADMIN_TOKEN: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  NCBI_EMAIL: z.string().optional(),
  NCBI_API_KEY: z.string().optional(),
  MAX_DAILY_ANALYSES: z.coerce.number().int().min(0).default(50),
  MAX_ANALYSES_PER_IP_PER_HOUR: z.coerce.number().int().min(0).default(5),
  /** Test/e2e only: replace Claude and PubMed with fixtures. Refused in production. */
  MOCK_EXTERNAL: z.enum(['0', '1']).default('0'),
  NODE_ENV: z.string().default('development'),
});

export type ServerEnv = z.infer<typeof Env>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = Env.safeParse(process.env);
  if (!parsed.success) {
    // Name the variables, never their values.
    throw new Error('Invalid environment: ' + parsed.error.issues.map((i) => i.path.join('.')).join(', '));
  }
  // Empty strings in .env mean "not set".
  const e = parsed.data;
  for (const k of ['ANTHROPIC_API_KEY', 'DEMO_ACCESS_CODE', 'ADMIN_TOKEN', 'SESSION_SECRET', 'NCBI_EMAIL', 'NCBI_API_KEY'] as const) {
    if (e[k] === '') e[k] = undefined;
  }
  if (e.MOCK_EXTERNAL === '1' && e.NODE_ENV === 'production' && process.env.ALLOW_MOCK_IN_PRODUCTION !== '1') {
    throw new Error('MOCK_EXTERNAL cannot be used in production.');
  }
  cached = e;
  return e;
}

/** Only for tests. */
export function resetEnvCache() {
  cached = null;
}
