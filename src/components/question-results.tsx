/* Results for a question analysis. Port of renderResults / claimHtml in reference/prototype-app.js. */
import { identicalRuns } from '@/core/ledger';
import { scoreAnalysis, type QuestionScore, type ScoredClaim } from '@/core/score-question';
import type { QuestionAnalysis } from '@/core/types';
import { TIER, TIERS, TYPE, fmtDate, pct, plural, short } from '@/lib/format';
import { ForestFrame, PlotRow } from './forest';
import { SourceItem } from './source-item';

function CheckLine({ an, sc }: { an: QuestionAnalysis; sc: QuestionScore }) {
  const all = new Map<string, ScoredClaim['sources'][number]>();
  sc.claims.forEach((c) => c.sources.forEach((s) => all.set(s.key, s)));
  const list = [...all.values()];
  if (!list.length) return <p className="checkline">No run cited a source, so there was nothing to check.</p>;
  if (!an.checks?.length) return <p className="checkline">{plural(list.length, 'source')}, not checked.</p>;
  const n = { exact: 0, close: 0, nf: 0, nc: 0 };
  list.forEach((s) => {
    const k = s.check;
    if (k && k.status === 'verified') n[k.match === 'exact' ? 'exact' : 'close']++;
    else if (k && k.status === 'not_found') n.nf++;
    else n.nc++;
  });
  const rec = an.checks[an.checks.length - 1]!;
  return (
    <p className="checkline">
      Checked on PubMed {fmtDate(rec.checkedAt)}: <b className="ok">{n.exact + n.close} found</b>
      {n.close ? ` (${n.close} under a different title)` : ''}, <b className={n.nf ? 'bad' : ''}>{n.nf} not found</b>
      {n.nc ? `, ${n.nc} that PubMed doesn’t cover` : ''}. Open a claim to see each source.
    </p>
  );
}

function ClaimBody({ c, an }: { c: ScoredClaim; an: QuestionAnalysis }) {
  const conflict = c.conflictsWith.length ? an.consensus.clusters.find((x) => x.id === c.conflictsWith[0])?.statement ?? '' : '';
  return (
    <>
      <div className="runrow">
        <span>Runs:</span>
        {an.runs.map((r) => {
          const on = c.inRuns.includes(r.i), x = c.conflictRuns.includes(r.i);
          const label = `Run ${r.i}${on ? ' made this claim' : x ? ' said something incompatible' : ' didn’t mention it'}`;
          return (
            <span key={r.i} className={'rdot' + (on ? ' on' : x ? ' x' : '')} title={label} aria-label={label} role="img">
              {r.i}
            </span>
          );
        })}
      </div>
      {c.c > 0 && (
        <p className="runrow" style={{ color: 'var(--contested)' }}>
          {plural(c.c, 'run')} said something incompatible: “{conflict}”
        </p>
      )}
      {c.sources.length ? (
        <ul className="srcs">
          {c.sources.map(({ key, ...s }) => (
            <SourceItem key={key} {...s} />
          ))}
        </ul>
      ) : (
        <p className="nosrc">No sources cited for this claim.</p>
      )}
      <div className="maths">
        <span>
          <b>α</b> = 1 + {c.k} runs made it + {c.sup.toFixed(2)} from supporting sources = <b>{c.alpha.toFixed(2)}</b>
        </span>
        <span>
          <b>β</b> = 1 + 0.5 × {c.silent} silent + {c.c} incompatible + {c.con.toFixed(2)} from opposing sources
          {c.pen ? ` + ${c.pen.toFixed(2)} for sources not found` : ''} = <b>{c.beta.toFixed(2)}</b>
        </span>
        <span>
          trust = α/(α+β) = <b>{pct(c.mean)}%</b> · 90% band {pct(c.lo)}–{pct(c.hi)}% (Beta 5th–95th percentile)
        </span>
      </div>
    </>
  );
}

export function QuestionResults({ an, notes, model }: { an: QuestionAnalysis; notes: string[]; model: string | null }) {
  const sc = scoreAnalysis(an), N = sc.N;
  return (
    <article className="result">
      <header>
        <p className="eyebrow">
          {an.example ? 'Example analysis · ' : ''}
          {fmtDate(an.createdAt)} · {N} runs · {model ?? an.runs[0]?.model}
        </p>
        <h1 className="q">{an.question}</h1>
        <p className="summary">{an.consensus.summary}</p>
        {identicalRuns(an) && (
          <div className="warnbox">
            <p>
              <b>All {an.runs.length} runs came back word for word the same.</b> The runs weren’t independent, so the agreement and trust
              scores here don’t mean anything.
            </p>
          </div>
        )}
        {notes.map((t) => (
          <p key={t} className="checkline">{t}</p>
        ))}
        <CheckLine an={an} sc={sc} />
      </header>

      <dl className="stats">
        <div><dt>Run agreement</dt><dd>{pct(sc.agreement)}%</dd></div>
        <div><dt>Distinct claims</dt><dd>{sc.claims.length}</dd></div>
        <div>
          <dt>By trust</dt>
          <dd className="tiers">
            {TIERS.map((t) => (
              <span key={t} className={'t-' + t}>{sc.counts[t]} {TIER[t].toLowerCase()}</span>
            ))}
          </dd>
        </div>
        <div><dt>Merkle root of runs</dt><dd className="small">{short(an.seal?.merkleRoot)}</dd></div>
      </dl>

      <section className="sec" aria-labelledby="claims-h">
        <h2 id="claims-h">Claims, ranked by trust</h2>
        <p className="lede">
          Each row is one claim. The dot is the trust estimate and the bar is its 90% band; a bigger dot means more evidence went in. Open a
          claim to see which runs made it, what they cited and the arithmetic.
        </p>
        <ForestFrame>
          {sc.claims.map((c, idx) => (
            <PlotRow key={c.id} id={c.id} index={idx} tier={c.tier} statement={c.statement} pill={`${TIER[c.tier]} · ${c.k} of ${N} runs`}
              mean={c.mean} lo={c.lo} hi={c.hi} evidence={c.alpha + c.beta}>
              <ClaimBody c={c} an={an} />
            </PlotRow>
          ))}
        </ForestFrame>
      </section>

      <section className="sec" aria-labelledby="credit-h">
        <h2 id="credit-h">Credit</h2>
        <div className="two">
          <div className="sec">
            <h3>Sources</h3>
            <p className="lede">Each claim’s trust is shared among the sources that supported it, in proportion to their weight.</p>
            {sc.sourceCredit.length ? (
              <ol className="credits">
                {sc.sourceCredit.map((s) => (
                  <li key={s.key}>
                    <div className="cr-top">
                      <span>{s.authors || s.title}{s.year ? ' ' + s.year : ''}</span>
                      <b>{pct(s.share)}%</b>
                    </div>
                    <div className="bar"><i style={{ width: (s.share * 100).toFixed(1) + '%' }} /></div>
                    <div className="cr-sub">
                      {s.venue}{s.venue ? ' · ' : ''}{TYPE[s.type]} · {plural(s.claims, 'claim')}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="nosrc">No run cited a source.</p>
            )}
          </div>
          <div className="sec">
            <h3>Runs</h3>
            <p className="lede">Reliability is the average trust of the claims a run made. Open a run to read its answer.</p>
            <ol className="runs">
              {sc.runReliability.map((r) => {
                const run = an.runs.find((x) => x.i === r.i)!;
                return (
                  <li key={r.i}>
                    <details>
                      <summary className="run-head">
                        <div className="cr-top"><span>Run {r.i}</span><b>{pct(r.reliability)}%</b></div>
                        <div className="bar"><i style={{ width: (r.reliability * 100).toFixed(1) + '%' }} /></div>
                        <div className="cr-sub">{plural(r.n, 'claim')} · {r.unique} made by no other run</div>
                      </summary>
                      <div className="run-body">
                        <p>{run.answer}</p>
                        <ul>
                          {run.claims.map((c) => (
                            <li key={c.id}>
                              {c.text} · {(c.sources?.length ?? 0) || 'no'} {(c.sources?.length ?? 0) === 1 ? 'source' : 'sources'}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>
    </article>
  );
}
