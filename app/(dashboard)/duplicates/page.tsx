import Link from 'next/link';
import {
  listBookDuplicates,
  listDuplicateCandidates,
  type BookPair,
  type BookTier,
  type DuplicatePair,
  type MergeKind,
} from '@/lib/catalog';
import { BookPairRow } from './BookPairRow';
import { PairRow } from './PairRow';

export const metadata = { title: 'Duplicates · Soopien Admin' };
export const dynamic = 'force-dynamic';

const TABS: { kind: MergeKind; label: string }[] = [
  { kind: 'book', label: 'Books' },
  { kind: 'publisher', label: 'Publishers' },
  { kind: 'author', label: 'People' },
];

const TIERS: { tier: BookTier; label: string; hint: string }[] = [
  { tier: 'same', label: 'Likely duplicates', hint: 'Same title, author and publisher. A different ISBN can be a later printing: compare the pages and covers.' },
  { tier: 'similar', label: 'Similar titles', hint: 'Same author, close titles. Often a sequel, a volume or a box set, so check before merging.' },
  { tier: 'edition', label: 'Other publishers', hint: 'Same title from another publisher or in another language. These are normally separate editions and stay apart.' },
];

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<{ kind?: string; tier?: string }> }) {
  const { kind: kindParam, tier: tierParam } = await searchParams;
  const kind: MergeKind = kindParam === 'author' || kindParam === 'publisher' ? kindParam : 'book';
  const tier = TIERS.find((t) => t.tier === tierParam) ?? TIERS[0]!;

  let pairs: DuplicatePair[] = [];
  let books: BookPair[] = [];
  let error: string | null = null;
  try {
    if (kind === 'book') books = await listBookDuplicates();
    else pairs = await listDuplicateCandidates(kind);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Failed to load candidates';
  }

  const shown = books.filter((p) => p.tier === tier.tier);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Duplicates</h1>
          <div className="sub">
            {kind === 'book' ? (
              <>
                Books that may have been added twice. Merging moves readers, clips, reviews and reading time to the book
                you keep, fills its empty fields, and removes the other. The removed ISBN keeps working when scanned.
              </>
            ) : (
              <>
            Spellings that differ only in Turkish letters, case, punctuation or a suffix like “Yayınları” are merged
            automatically. These are the near matches left for you to decide. Merging keeps the other spelling as an
            alias, so future imports land on the record you kept.
              </>
            )}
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

      {kind === 'book' && !error ? (
        <>
          <div className="toolbar" style={{ gap: 6, marginBottom: 6 }}>
            {TIERS.map((t) => (
              <Link
                key={t.tier}
                href={`/duplicates?kind=book&tier=${t.tier}`}
                className={`btn sm${t.tier === tier.tier ? ' primary' : ''}`}
              >
                {t.label} ({books.filter((p) => p.tier === t.tier).length})
              </Link>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 13, marginBottom: 12 }}>{tier.hint}</div>
        </>
      ) : null}

      {!error && (kind === 'book' ? shown.length : pairs.length) === 0 ? (
        <div className="card" style={{ padding: 18 }}>
          <span className="muted">No likely duplicates. To merge two records anyway, open one and use “Merge into…”.</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {kind === 'book'
            ? shown.map((p) => <BookPairRow key={`${p.a.id}-${p.b.id}`} pair={p} />)
            : pairs.map((p) => <PairRow key={`${p.a_id}-${p.b_id}`} kind={kind} pair={p} />)}
        </div>
      )}
    </div>
  );
}
