import Link from 'next/link';
import { listDuplicateCandidates, type CatalogKind, type DuplicatePair } from '@/lib/catalog';
import { PairRow } from './PairRow';

export const metadata = { title: 'Duplicates · Soopien Admin' };
export const dynamic = 'force-dynamic';

const TABS: { kind: CatalogKind; label: string }[] = [
  { kind: 'publisher', label: 'Publishers' },
  { kind: 'author', label: 'People' },
];

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind: kindParam } = await searchParams;
  const kind: CatalogKind = kindParam === 'author' ? 'author' : 'publisher';

  let pairs: DuplicatePair[] = [];
  let error: string | null = null;
  try {
    pairs = await listDuplicateCandidates(kind);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Failed to load candidates';
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Duplicates</h1>
          <div className="sub">
            Spellings that differ only in Turkish letters, case, punctuation or a suffix like “Yayınları” are merged
            automatically. These are the near matches left for you to decide. Merging keeps the other spelling as an
            alias, so future imports land on the record you kept.
          </div>
        </div>
      </div>

      <div className="toolbar" style={{ gap: 6 }}>
        {TABS.map((t) => (
          <Link key={t.kind} href={`/duplicates?kind=${t.kind}`} className={`btn sm${t.kind === kind ? ' primary' : ''}`}>
            {t.label}
          </Link>
        ))}
      </div>

      {error ? <div className="error-banner">{error}</div> : null}

      {!error && pairs.length === 0 ? (
        <div className="card" style={{ padding: 18 }}>
          <span className="muted">No likely duplicates. To merge two records anyway, open one and use “Merge into…”.</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {pairs.map((p) => (
            <PairRow key={`${p.a_id}-${p.b_id}`} kind={kind} pair={p} />
          ))}
        </div>
      )}
    </div>
  );
}
