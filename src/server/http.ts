/* Small helpers for route handlers: JSON responses and generic errors (no stack traces leave the server). */
import { NextResponse } from 'next/server';

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (message: string, status: number) => json({ error: message }, status);

/** Read and size-limit a JSON body. Returns undefined if it isn't JSON or is too big. */
export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) return undefined;
  const text = await req.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
