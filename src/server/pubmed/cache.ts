/* PubMed lookups are facts, so cache them for 7 days (Claude runs are never cached). */
import type { SlimArticle } from '@/core/pubmed-match';
import type { PrismaClient } from '@/generated/prisma/client';
import type { PubMedClient } from './eutils';

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function cachedPubMed(inner: PubMedClient, db: PrismaClient, now: () => number = Date.now): PubMedClient {
  async function read<T>(key: string): Promise<T | undefined> {
    const row = await db.pubmedCache.findUnique({ where: { key } });
    if (!row || now() - row.fetchedAt.getTime() > TTL_MS) return undefined;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return undefined;
    }
  }
  async function write(key: string, value: unknown) {
    const data = { value: JSON.stringify(value), fetchedAt: new Date(now()) };
    await db.pubmedCache.upsert({ where: { key }, create: { key, ...data }, update: data }).catch(() => undefined);
  }

  return {
    async search(term) {
      const key = 'search:' + term;
      const hit = await read<string[]>(key);
      if (hit) return hit;
      const ids = await inner.search(term);
      await write(key, ids);
      return ids;
    },
    async fetch(pmids) {
      const out = new Map<string, SlimArticle>();
      const missing: string[] = [];
      for (const p of pmids) {
        const hit = await read<SlimArticle>('pmid:' + p);
        if (hit) out.set(p, hit);
        else missing.push(p);
      }
      if (missing.length) {
        for (const a of await inner.fetch(missing)) {
          out.set(a.pmid, a);
          await write('pmid:' + a.pmid, a);
        }
      }
      return pmids.flatMap((p) => (out.has(p) ? [out.get(p)!] : []));
    },
  };
}

/** Drop expired rows. */
export async function prunePubMedCache(db: PrismaClient, now: () => number = Date.now) {
  await db.pubmedCache.deleteMany({ where: { fetchedAt: { lt: new Date(now() - TTL_MS) } } });
}
