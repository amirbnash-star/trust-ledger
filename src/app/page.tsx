import { db } from '@/server/db/client';
import { verifyLedger } from '@/server/ledger/state';

export const dynamic = 'force-dynamic';

const short = (h?: string) => (h ? h.slice(0, 10) + '…' + h.slice(-4) : '');

interface Summary { claims: number; agreement: number; counts: Record<string, number> }

export default async function Home() {
  const [v, recent] = await Promise.all([
    verifyLedger(db),
    db.analysis.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);
  const head = v.blocks.at(-1);
  return (
    <>
      <header className="mast">
        <p className="kicker">Trust Ledger</p>
        <h1>
          How much can you <em>trust</em> it?
        </h1>
        <p className="dek">
          Ask a question several times, or check a document, and see how much each claim deserves to be trusted, with its sources checked on
          PubMed and every step sealed in a tamper-evident hash chain.
        </p>
        <p className="chainline">
          <span>
            Chain <b>{v.blocks.length}</b> blocks
          </span>
          <span>
            head <b>{short(head?.hash)}</b>
          </span>
          <span className={v.ok ? 'ok' : 'bad'}>{v.ok ? '✓ verifies' : '✗ does not verify'}</span>
        </p>
      </header>

      <section className="history">
        <h2>Analyses</h2>
        <ol className="hist">
          {recent.map((a) => {
            const s = a.summary as Summary | null;
            return (
              <li key={a.id}>
                <div className="rounded-lg border border-rule px-3 py-2">
                  <span className="hq">
                    {a.example && <span className="badge">Example</span>} {a.title}
                  </span>
                  <span className="hm block">
                    {a.runsN} runs · {s?.claims ?? 0} claims · agreement {Math.round((s?.agreement ?? 0) * 100)}% ·{' '}
                    {a.createdAt.toISOString().slice(0, 10)}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <footer className="eyebrow">Source checks use PubMed (US National Library of Medicine).</footer>
    </>
  );
}
