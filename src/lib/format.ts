/* Formatting and safe-link helpers shared by server and client components. */
import type { SourceType, Tier } from '@/core/types';

export const TIER: Record<Tier, string> = { strong: 'Strong', moderate: 'Moderate', thin: 'Thin', contested: 'Contested' };
export const TIERS: Tier[] = ['strong', 'moderate', 'thin', 'contested'];
export const TYPE: Record<SourceType, string> = {
  'systematic-review': 'Systematic review', 'peer-reviewed': 'Peer-reviewed', government: 'Government',
  preprint: 'Preprint', book: 'Book', news: 'News', blog: 'Blog', other: 'Other',
};

export const pct = (x: number) => Math.round(x * 100);
export const short = (h?: string | null) => (h ? h.slice(0, 10) + '…' + h.slice(-4) : '');

export function fmtDate(iso: string | Date): string {
  try {
    const d = typeof iso === 'string' ? new Date(iso) : iso;
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
  } catch {
    return String(iso);
  }
}

/* Only two kinds of outbound link are ever rendered, both built from validated identifiers. */
export function pubmedUrl(pmid: unknown): string | null {
  const p = String(pmid ?? '');
  return /^\d{1,9}$/.test(p) ? `https://pubmed.ncbi.nlm.nih.gov/${p}/` : null;
}

export function doiUrl(doi: unknown): string | null {
  const d = String(doi ?? '').trim();
  if (!/^10\.\d{4,9}\/\S{1,200}$/.test(d)) return null;
  return 'https://doi.org/' + d.split('/').map(encodeURIComponent).join('/');
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
