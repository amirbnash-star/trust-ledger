/* PubMed: XML parsing on a real efetch response, the E-utilities client, caching-free checking flow. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { judgeCandidates } from '@/core/pubmed-match';
import { EXAMPLE, EXAMPLE_ARTICLES } from '@/data/example';
import { checkItems } from '@/server/pubmed/check';
import { createEutils } from '@/server/pubmed/eutils';
import { parseEfetchXml, plain } from '@/server/pubmed/parse-xml';
import { createMockPubMed } from '@/server/mock/pubmed';
import { uniqueSources } from '@/server/pipeline/question';

const xml = readFileSync(new URL('../fixtures/pubmed/efetch-example.xml', import.meta.url), 'utf8');

describe('parseEfetchXml', () => {
  const arts = parseEfetchXml(xml);

  it('reads PMIDs, DOIs, titles, journals, years, authors and publication types', () => {
    expect(arts.map((a) => a.pmid)).toEqual(['28202713', '36215226', '33444565']);
    for (const a of arts) {
      const ref = EXAMPLE_ARTICLES[a.pmid]!;
      expect(a.doi).toBe(ref.doi);
      expect(a.title).toBe(ref.title);
      expect(a.journal).toBe(ref.journal);
      expect(a.year).toBe(ref.year);
      expect(a.authors.slice(0, 3)).toEqual(ref.authors.slice(0, 3));
      expect(a.types).toEqual(expect.arrayContaining(ref.types));
      expect(a.abstract.length).toBeGreaterThan(200);
      expect(a.abstract.length).toBeLessThanOrEqual(1500);
    }
  });

  it('gives the same match verdicts as the recorded example data', () => {
    const martineau = EXAMPLE.runs[0]!.claims[0]!.sources![0]!;
    expect(judgeCandidates(martineau, arts)).toMatchObject({ status: 'verified', match: 'exact', pmid: '28202713', type: 'systematic-review' });
  });

  it('strips inline markup and decodes entities', () => {
    expect(plain('Effect of <i>vitamin D</i> &amp; CO<sub>2</sub> &#x3b1;')).toBe('Effect of vitamin D & CO2 α');
    expect(parseEfetchXml('<PubmedArticleSet></PubmedArticleSet>')).toEqual([]);
    expect(parseEfetchXml('<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>abc</PMID></MedlineCitation></PubmedArticle></PubmedArticleSet>')).toEqual([]);
  });
});

describe('E-utilities client', () => {
  function fakeFetch(responses: Response[]) {
    const urls: URL[] = [];
    const f = (async (u: URL | string) => {
      urls.push(new URL(String(u)));
      return responses.shift() ?? new Response('{}', { status: 200 });
    }) as typeof fetch;
    return { f, urls };
  }

  it('calls only eutils.ncbi.nlm.nih.gov, with tool, email and api_key', async () => {
    const { f, urls } = fakeFetch([new Response(JSON.stringify({ esearchresult: { idlist: ['123', 'x9', '456'] } }))]);
    const pm = createEutils({ email: 'ops@example.org', apiKey: 'k', fetchImpl: f });
    expect(await pm.search('"10.1/x"[aid]')).toEqual(['123', '456']);
    const u = urls[0]!;
    expect(u.origin + u.pathname).toBe('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi');
    expect(u.searchParams.get('tool')).toBe('trust-ledger');
    expect(u.searchParams.get('email')).toBe('ops@example.org');
    expect(u.searchParams.get('api_key')).toBe('k');
    expect(u.searchParams.get('term')).toBe('"10.1/x"[aid]');
  });

  it('retries a 429 and then succeeds', async () => {
    const { f, urls } = fakeFetch([new Response('slow down', { status: 429 }), new Response(xml)]);
    const pm = createEutils({ fetchImpl: f, apiKey: 'k' });
    const arts = await pm.fetch(['28202713', 'bad id', '36215226']);
    expect(arts).toHaveLength(3);
    expect(urls).toHaveLength(2);
    expect(urls[1]!.searchParams.get('id')).toBe('28202713,36215226');
  }, 10_000);

  it('stays under 3 requests a second without a key', async () => {
    const { f, urls } = fakeFetch([]);
    const pm = createEutils({ fetchImpl: f });
    const t0 = Date.now();
    await Promise.all([pm.search('a'), pm.search('b'), pm.search('c'), pm.search('d')]);
    expect(urls).toHaveLength(4);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(3 * 350);
  }, 10_000);
});

describe('checkItems', () => {
  it('checks the example sources: journal articles found, guidelines skipped', async () => {
    const { checks, arts } = await checkItems(uniqueSources(EXAMPLE), createMockPubMed());
    const vals = Object.values(checks);
    expect(vals.filter((c) => c.status === 'not_checked')).toHaveLength(2);
    expect(vals.filter((c) => c.status === 'verified').length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(arts).length).toBeGreaterThan(0);
  });

  it('marks a source not found when every query comes back empty, and errors when PubMed fails', async () => {
    const empty = { search: async () => [], fetch: async () => [] };
    const r = await checkItems({ a: { title: 'Made up paper about things', authors: 'Nobody X', year: 2020, type: 'peer-reviewed' } }, empty);
    expect(r.checks.a).toEqual({ status: 'not_found', candidates: 0 });
    const broken = { search: async () => { throw new Error('down'); }, fetch: async () => [] };
    const r2 = await checkItems({ a: { title: 'Made up paper', type: 'peer-reviewed' } }, broken);
    expect(r2.checks.a).toMatchObject({ status: 'error' });
  });
});
