'use client';
/* Ask a question: access code (once), question, number of runs, then live progress while the job runs. */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const EXAMPLE_Q = 'Does vitamin D supplementation prevent respiratory infections?';
const RUNS = [3, 5, 7] as const;

type StepState = 'wait' | 'busy' | 'done' | 'fail';
interface QuestionProgress { stage: 'runs' | 'match' | 'pubmed' | 'seal'; runs: StepState[]; checkDone?: number; checkTotal?: number }
interface JobView { status: 'queued' | 'running' | 'done' | 'failed'; progress: QuestionProgress | null; error: string | null; analysisId: string | null }

const STAGES: { key: QuestionProgress['stage']; label: string }[] = [
  { key: 'runs', label: 'Runs' },
  { key: 'match', label: 'Match' },
  { key: 'pubmed', label: 'PubMed' },
  { key: 'seal', label: 'Seal' },
];

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

export function AskPanel() {
  const router = useRouter();
  const [access, setAccess] = useState<{ configured: boolean; unlocked: boolean } | null>(null);
  const [code, setCode] = useState('');
  const [question, setQuestion] = useState(EXAMPLE_Q);
  const [runs, setRuns] = useState<(typeof RUNS)[number]>(5);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [job, setJob] = useState<JobView | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetch('/api/access').then((r) => r.json()).then(setAccess).catch(() => setAccess({ configured: false, unlocked: false }));
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await post('/api/access', { code });
    if (r.ok) { setAccess({ configured: true, unlocked: true }); setCode(''); }
    else setMsg(String(r.data.error ?? 'That didn’t work.'));
  }

  function poll(id: string) {
    fetch('/api/jobs/' + id, { cache: 'no-store' })
      .then((r) => r.json() as Promise<JobView>)
      .then((j) => {
        setJob(j);
        if (j.status === 'done' && j.analysisId) router.push('/a/' + j.analysisId);
        else if (j.status === 'failed') { setBusy(false); setMsg(j.error ?? 'The analysis failed. Try again.'); }
        else timer.current = setTimeout(() => poll(id), 1500);
      })
      .catch(() => { timer.current = setTimeout(() => poll(id), 3000); });
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const q = question.trim();
    if (q.length < 10) { setMsg('Write a full question, at least 10 characters.'); return; }
    setBusy(true);
    setMsg(null);
    setJob(null);
    const r = await post('/api/analyses', { question: q, runs });
    if (!r.ok) {
      setBusy(false);
      setMsg(String(r.data.error ?? 'Couldn’t start the analysis.'));
      if (r.data.error && String(r.data.error).includes('access code')) setAccess((a) => (a ? { ...a, unlocked: false } : a));
      return;
    }
    poll(String(r.data.jobId));
  }

  const p = job?.progress;
  const at = p ? STAGES.findIndex((s) => s.key === p.stage) : 0;

  return (
    <section className="ask" aria-labelledby="ask-h">
      <h2 id="ask-h" className="lab">Ask a question</h2>
      {access && !access.unlocked && (
        access.configured ? (
          <form className="controls" onSubmit={unlock}>
            <label className="sr" htmlFor="code">Access code</label>
            <input id="code" className="codein" type="password" autoComplete="off" placeholder="Access code" value={code}
              onChange={(e) => setCode(e.target.value)} maxLength={200} />
            <button className="btn" type="submit">Unlock</button>
            <p className="note" style={{ flexBasis: '100%' }}>Anyone can read the results. Running a new analysis costs money, so it needs the demo access code.</p>
          </form>
        ) : (
          <p className="note">Running new analyses is turned off on this server. You can still browse the results below.</p>
        )
      )}
      <form onSubmit={run} className="grid gap-3">
        <label className="sr" htmlFor="q">Question</label>
        <textarea id="q" rows={3} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder={'For example: ' + EXAMPLE_Q} disabled={busy} />
        <div className="controls">
          <div className="seg" role="radiogroup" aria-label="Number of runs">
            {RUNS.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={runs === n} onClick={() => setRuns(n)} disabled={busy}>
                {n} runs
              </button>
            ))}
          </div>
          <button className="go" type="submit" disabled={busy || !access?.unlocked}>
            {busy ? 'Running…' : 'Run analysis'}
          </button>
        </div>
      </form>
      <div className="askstate" aria-live="polite">
        {busy && (
          <>
            <ol className="dots" aria-label="Progress">
              {STAGES.map((s, i) => (
                <li key={s.key} className={'s-' + (i < at ? 'done' : i === at ? 'busy' : 'wait')}>
                  {s.label}{i < at ? ' ✓' : ''}
                </li>
              ))}
            </ol>
            {p?.stage === 'runs' && (
              <ol className="dots" aria-label="Runs">
                {p.runs.map((st, i) => (
                  <li key={i} className={'s-' + st}>Run {i + 1}{st === 'done' ? ' ✓' : st === 'fail' ? ' ✗' : ''}</li>
                ))}
              </ol>
            )}
            <p>
              {!p || p.stage === 'runs' ? `Claude is answering the question ${runs} separate times…`
                : p.stage === 'match' ? 'Matching claims across runs…'
                : p.stage === 'pubmed' ? `Looking up the cited sources on PubMed…${p.checkTotal ? ` ${p.checkDone ?? 0} of ${p.checkTotal}` : ''}`
                : 'Scoring and sealing into the ledger…'}
            </p>
          </>
        )}
        {msg && <p className="warn">{msg}</p>}
      </div>
      <p className="note">
        After the runs, every source that looks like a journal article is looked up on PubMed. A source that can’t be found counts for nothing.
      </p>
    </section>
  );
}
