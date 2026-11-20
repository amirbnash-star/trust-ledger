/* A fake PubMed for development and end-to-end tests: knows the example's records and nothing else. */
import { EXAMPLE_ARTICLES } from '@/data/example';
import type { PubMedClient } from '../pubmed/eutils';

export function createMockPubMed(): PubMedClient {
  const arts = Object.values(EXAMPLE_ARTICLES).map((a) => ({ ...a, abstract: `Abstract of “${a.title}”` }));
  return {
    async search(term) {
      const doi = term.match(/^"(.+)"\[aid\]$/)?.[1]?.toLowerCase();
      if (doi) return arts.filter((a) => a.doi.toLowerCase() === doi).map((a) => a.pmid);
      const words = term.toLowerCase().replace(/\[[^\]]*\]|\d{4}:\d{4}/g, ' ').split(/\W+/).filter((w) => w.length > 3 && w !== 'and');
      return arts.filter((a) => words.length && words.every((w) => (a.title + ' ' + a.authors.join(' ')).toLowerCase().includes(w))).map((a) => a.pmid);
    },
    async fetch(pmids) {
      return arts.filter((a) => pmids.includes(a.pmid));
    },
  };
}
