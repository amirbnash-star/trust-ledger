import Link from 'next/link';
import { AskPanel } from '@/components/ask-panel';
import { recentAnalyses } from '@/server/analyses';
import { db } from '@/server/db/client';
import { verifyLedger } from '@/server/ledger/state';
import { fmtDate, pct, short } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [v, recent] = await Promise.all([verifyLedger(db), recentAnalyses()]);
  const head = v.blocks.at(-1);
  return (
    <>
      <header className="mast">
        <p className="kicker">Trust bands for AI research</p>
        <h1>
          Trust <em>Ledger</em>
        </h1>
        <p className="dek">
          Ask a question. Claude answers it several times, each run starting fresh. The claims are matched up across runs, every cited
          paper is looked up on PubMed, and each claim gets a trust band from how often the runs agree and what they cite. Every step is
          sealed into a hash chain.
        </p>
        <p className="chainline">
          <span>Chain <b>{v.blocks.length}</b> blocks</span>
          <span>head <b>{short(head?.hash)}</b></span>
          <span className={v.ok ? 'ok' : 'bad'}>{v.ok ? '✓ verifies' : '✗ does not verify'}</span>
        </p>
      </header>

      <AskPanel />

      <section className="history" aria-labelledby="recent-h">
        <h2 id="recent-h">Recent analyses</h2>
        <ol className="hist">
          {recent.map((a) => (
            <li key={a.id}>
              <Link href={'/a/' + a.id} className="histlink">
                <span className="hq">
                  {a.example && <span className="badge">Example</span>} {a.title}
                </span>
                <span className="hm">
                  {a.runsN} runs · {a.summary?.claims ?? 0} claims · agreement {pct(a.summary?.agreement ?? 0)}% · {fmtDate(a.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <footer className="eyebrow">Source checks use PubMed (US National Library of Medicine), with a DOI link for every paper found.</footer>
    </>
  );
}
