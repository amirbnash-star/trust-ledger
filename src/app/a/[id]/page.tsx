import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { QuestionResults } from '@/components/question-results';
import { getAnalysis } from '@/server/analyses';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await getAnalysis((await params).id);
  if (!a || a.deleted) return { title: 'Analysis · Trust Ledger' };
  return { title: `${a.title.slice(0, 80)} · Trust Ledger`, description: 'Claim-by-claim trust scores, with sources checked on PubMed and every step sealed in a hash chain.' };
}

export default async function AnalysisPage({ params }: Props) {
  const a = await getAnalysis((await params).id);
  if (!a) notFound();
  return (
    <>
      <nav className="eyebrow"><Link href="/">← Trust Ledger</Link></nav>
      {a.deleted || !a.an ? (
        <section className="sec">
          <h1 className="q">This analysis was removed</h1>
          <p className="lede">Its content was deleted by an administrator. Its blocks stay in the ledger as tombstones, so the chain still verifies.</p>
        </section>
      ) : a.an.kind === 'document' ? (
        <p className="lede">Document results arrive in phase 3.</p>
      ) : (
        <QuestionResults an={a.an} notes={a.summary?.notes ?? []} model={a.model} />
      )}
      <footer className="eyebrow">Source checks use PubMed (US National Library of Medicine), with a DOI link for every paper found.</footer>
    </>
  );
}
