/* The forest plot: one row per claim. Dot = trust estimate, bar = 90% band, dot size = amount of evidence.
 * Rows expand with <details>, so they work without JavaScript and with the keyboard. */
import type { CSSProperties, ReactNode } from 'react';
import { TIER, TIERS, pct } from '@/lib/format';
import type { Tier } from '@/core/types';

export function ForestFrame({ children }: { children: ReactNode }) {
  return (
    <div className="forest">
      <div className="forest-head">
        <div className="legend">
          <span><i className="lp" />trust estimate</span>
          <span><i className="lb" />90% band</span>
          {TIERS.map((t) => (
            <span key={t} className={'t-' + t}>
              <i className="lb" style={{ background: 'var(--tier)' }} />
              {TIER[t]}
            </span>
          ))}
        </div>
        <div className="grid-row axis" aria-hidden="true">
          <span className="lbl">Trust</span>
          <div className="ticks">
            {[0, 25, 50, 75, 100].map((v) => (
              <span key={v} style={{ left: v + '%' }}>{v === 100 ? '100%' : v}</span>
            ))}
          </div>
          <span />
        </div>
      </div>
      <ol className="claims">{children}</ol>
    </div>
  );
}

export interface PlotRowProps {
  id: string;
  index: number;
  tier: Tier;
  statement: string;
  pill: string;
  mean: number;
  lo: number;
  hi: number;
  /** α + β: how much evidence went in. */
  evidence: number;
  children: ReactNode;
}

export function PlotRow({ id, index, tier, statement, pill, mean, lo, hi, evidence, children }: PlotRowProps) {
  const sz = Math.round(7 + Math.min(11, evidence * 1.1));
  const band: CSSProperties & Record<string, string> = {
    left: (lo * 100).toFixed(1) + '%',
    width: ((hi - lo) * 100).toFixed(1) + '%',
    '--o': (((mean - lo) / Math.max(0.001, hi - lo)) * 100).toFixed(0) + '%',
    '--d': (index * 0.06).toFixed(2) + 's',
  };
  const pt: CSSProperties & Record<string, string> = { left: (mean * 100).toFixed(1) + '%', '--sz': sz + 'px' };
  return (
    <li className={'t-' + tier} id={'claim-' + id}>
      <details>
        <summary className="claim-head grid-row">
          <span className="ctext">
            <span>{statement}</span>
            <span className="pill">{pill}</span>
          </span>
          <span className="plot" aria-hidden="true">
            <span className="band" style={band} />
            <span className="pt" style={pt} />
          </span>
          <span className="num" aria-hidden="true">
            <b>{pct(mean)}</b>
            <small>{pct(lo)}–{pct(hi)}</small>
          </span>
          <span className="sr">
            {TIER[tier]}. Trust {pct(mean)} percent, 90 percent band {pct(lo)} to {pct(hi)}.
          </span>
        </summary>
        <div className="claim-body">{children}</div>
      </details>
    </li>
  );
}
