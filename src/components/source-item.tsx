/* One cited source with its PubMed verdict. Model text is rendered as plain text; the only links are
 * PubMed and DOI URLs built from validated identifiers. */
import { TYPE, doiUrl, plural, pubmedUrl } from '@/lib/format';
import type { SourceCheck, SourceType, Stance } from '@/core/types';

export interface SourceItemProps {
  title: string;
  authors?: string;
  year?: number | string;
  venue?: string;
  type: SourceType;
  quotedType?: SourceType;
  check: SourceCheck | null;
  weight: number;
  penalty?: number;
  stance?: Stance;
  recurrence?: number;
  marker?: string;
}

export function CheckChips({ check }: { check: SourceCheck | null }) {
  if (!check) return <span className="chip">not checked yet</span>;
  if (check.status === 'verified') {
    const pm = pubmedUrl(check.pmid), doi = doiUrl(check.doi);
    return (
      <>
        {pm && (
          <a className="chip ok" href={pm} target="_blank" rel="noopener noreferrer">
            ✓ found on PubMed{check.match === 'close' ? ', title differs' : ''}
          </a>
        )}
        {doi && (
          <a className="chip" href={doi} target="_blank" rel="noopener noreferrer">
            DOI {check.doi}
          </a>
        )}
      </>
    );
  }
  if (check.status === 'not_found') return <span className="chip con">✗ not found on PubMed</span>;
  if (check.status === 'not_checked') return <span className="chip">can’t be checked on PubMed</span>;
  return <span className="chip">check failed</span>;
}

export function SourceItem(s: SourceItemProps) {
  const k = s.check;
  return (
    <li>
      <span className="st">{s.title}</span>
      <span className="sm">
        {s.authors}
        {s.year ? ` (${s.year})` : ''}
        {s.venue ? ` · ${s.venue}` : ''}
      </span>
      {k && k.status === 'verified' && k.match === 'close' && (
        <span className="sm real">
          Real title on PubMed: {k.title} {k.journal}
          {k.year ? `, ${k.year}` : ''}
        </span>
      )}
      <span className="chips">
        <CheckChips check={k} />
        {s.quotedType && s.quotedType !== s.type ? (
          <span className="chip">
            {TYPE[s.type]} per PubMed (Claude said {TYPE[s.quotedType].toLowerCase()})
          </span>
        ) : (
          <span className="chip">{TYPE[s.type]}</span>
        )}
        {s.stance && <span className={'chip ' + (s.stance === 'supports' ? 'sup' : s.stance === 'contradicts' ? 'con' : '')}>{s.stance}</span>}
        {s.marker && <span className="chip">reference {s.marker}</span>}
        {s.recurrence != null && <span className="chip">cited in {plural(s.recurrence, 'run')}</span>}
        <span className="chip">
          weight {s.weight.toFixed(2)}
          {s.penalty ? `, −${s.penalty} vote` : ''}
        </span>
      </span>
    </li>
  );
}
