/* The only place the app talks to Claude. Server-side only.
 *
 * - Model from CLAUDE_MODEL (default claude-sonnet-5-5). No `thinking` field is sent: Sonnet 5.5 runs adaptive
 *   thinking by default and rejects a config that disables it. Effort comes from CLAUDE_EFFORT.
 * - JSON is requested with structured outputs (output_config.format), then validated with zod; on invalid
 *   output the call is retried once.
 * - At most CLAUDE_CONCURRENCY calls run at once across the whole process. The SDK backs off and retries
 *   429 (rate limited), 529 (overloaded) and 5xx responses, honouring retry-after.
 * - Server-side refusal fallback is on (fallbacks: "default"), so a cyber/frontier-LLM decline is retried on the
 *   fallback model inside the same call. Other declines surface as ClaudeError('refusal').
 * - No prompt caching: each run must be an independent call. */
import Anthropic from '@anthropic-ai/sdk';
import { env } from '../env';
import { semaphore } from '../util/limit';

export type ClaudeErrorCode = 'refusal' | 'invalid_output' | 'rate_limited' | 'overloaded' | 'auth' | 'unavailable' | 'other';

export class ClaudeError extends Error {
  constructor(public code: ClaudeErrorCode, message: string) {
    super(message);
  }
}

export interface ClaudeUsage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AskOptions<T> {
  /** Short name for logs and progress, e.g. "run 3". Never include user text. */
  label: string;
  system: string;
  prompt: string;
  /** JSON schema for structured outputs. */
  schema: Record<string, unknown>;
  /** Validates and normalises the parsed JSON; throw to reject it. */
  parse: (json: unknown) => T;
  maxTokens?: number;
}

export interface ClaudeCaller {
  ask<T>(o: AskOptions<T>): Promise<{ value: T; model: string }>;
  usage: ClaudeUsage;
}

/** USD per token. Sonnet 5.5: $2 per million input, $10 per million output. */
const PRICES: Record<string, { in: number; out: number }> = {
  'claude-sonnet-5-5': { in: 2e-6, out: 10e-6 },
  'claude-sonnet-5': { in: 2e-6, out: 10e-6 },
  'claude-opus-5-5': { in: 4e-6, out: 20e-6 },
  'claude-haiku-5-5': { in: 0.1e-6, out: 0.5e-6 },
};

export function costOf(usage: ClaudeUsage, model: string): number {
  const p = PRICES[model] ?? PRICES['claude-sonnet-5-5']!;
  return usage.inputTokens * p.in + usage.outputTokens * p.out;
}

let client: Anthropic | null = null;
let gate: ReturnType<typeof semaphore> | null = null;

function getClient(): Anthropic {
  const e = env();
  if (!e.ANTHROPIC_API_KEY) throw new ClaudeError('auth', 'ANTHROPIC_API_KEY is not set.');
  return (client ??= new Anthropic({ apiKey: e.ANTHROPIC_API_KEY, maxRetries: 5, timeout: 5 * 60 * 1000 }));
}

function mapError(err: unknown): ClaudeError {
  if (err instanceof ClaudeError) return err;
  if (err instanceof Anthropic.RateLimitError) return new ClaudeError('rate_limited', 'Claude rate limit reached.');
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return new ClaudeError('auth', 'Claude rejected the API key.');
  if (err instanceof Anthropic.APIError && err.status === 529) return new ClaudeError('overloaded', 'Claude is overloaded.');
  if (err instanceof Anthropic.APIConnectionError || (err instanceof Anthropic.APIError && (err.status ?? 0) >= 500))
    return new ClaudeError('unavailable', 'Claude is unavailable.');
  return new ClaudeError('other', 'The Claude request failed.');
}

/** Pull the JSON text out of a response, or throw. */
function textOf(msg: Anthropic.Beta.BetaMessage): string {
  if (msg.stop_reason === 'refusal') throw new ClaudeError('refusal', 'Claude declined this request.');
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  if (!text.trim()) throw new ClaudeError('invalid_output', 'Claude returned no text.');
  return text;
}

/** Parse JSON leniently: whole text first, then the outermost {...} (as the prototype's parseMaybe did). */
export function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new ClaudeError('invalid_output', 'Claude did not return JSON.');
    try {
      return JSON.parse(m[0]);
    } catch {
      throw new ClaudeError('invalid_output', 'Claude did not return valid JSON.');
    }
  }
}

export function createClaude(): ClaudeCaller {
  const e = env();
  gate ??= semaphore(e.CLAUDE_CONCURRENCY);
  const usage: ClaudeUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };

  async function once<T>(o: AskOptions<T>): Promise<{ value: T; model: string }> {
    const msg = await gate!(async () => {
      try {
        return await getClient().beta.messages.create({
          model: e.CLAUDE_MODEL,
          max_tokens: o.maxTokens ?? 16000,
          system: o.system,
          messages: [{ role: 'user', content: o.prompt }],
          output_config: { effort: e.CLAUDE_EFFORT, format: { type: 'json_schema', schema: o.schema } },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        });
      } catch (err) {
        throw mapError(err);
      }
    });
    usage.calls++;
    usage.inputTokens += msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0);
    usage.outputTokens += msg.usage.output_tokens;
    const json = parseJsonText(textOf(msg));
    let value: T;
    try {
      value = o.parse(json);
    } catch {
      throw new ClaudeError('invalid_output', 'Claude returned JSON in the wrong shape.');
    }
    return { value, model: msg.model };
  }

  return {
    usage,
    async ask<T>(o: AskOptions<T>) {
      try {
        return await once(o);
      } catch (err) {
        if (err instanceof ClaudeError && err.code === 'invalid_output') return once(o); // retry once
        throw err;
      }
    },
  };
}
