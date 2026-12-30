'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { BookPair, BookSide } from '@/lib/catalog';
import { languageLabel } from '@/lib/languages';
import { fmtDate } from '@/lib/format';
import { markNotDuplicates, mergeEntities } from './actions';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const edition = (b: BookSide) => [b.publisher ?? 'no publisher', b.isbn ?? 'no ISBN'].join(', ');

/** Two books side by side, with what tells an edition from a duplicate; differing values are marked. */
export function BookPairRow({ pair }: { pair: BookPair }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if ('error' in res && res.error) setError(res.error);
      else router.refresh();
    });
  };

  const keep = (b: BookSide, other: BookSide) => {
    const warn = pair.tier === 'edition' ? 'These look like different editions.\n\n' : '';
    const ok = window.confirm(
      `${warn}Keep “${b.title}” (${edition(b)}) and remove “${other.title}” (${edition(other)})?\n\n` +
        `${count(other.readers, 'reader')}, ${count(other.clips, 'clip')} and ${count(other.reviews, 'review')} move over. This can’t be undone.`,
    );
    if (ok) run(() => mergeEntities('book', b.id, other.id));
  };

  const field = (label: string, value: string, otherValue: string) => (
    <div style={{ display: 'flex', gap: 8, fontSize: 12.5 }}>
      <span className="muted" style={{ width: 66, flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: value === otherValue ? 400 : 600, overflowWrap: 'anywhere' }}>{value}</span>
    </div>
  );

  const side = (b: BookSide, other: BookSide) => {
    const rows: [string, (x: BookSide) => string][] = [
      ['Author', (x) => x.author ?? '—'],
      ['Publisher', (x) => x.publisher ?? '—'],
      ['ISBN', (x) => x.isbn ?? '—'],
      ['Pages', (x) => (x.page_count ? String(x.page_count) : '—')],
      ['Language', (x) => (x.language ? languageLabel(x.language) : '—')],
    ];
    return (
      <div style={{ flex: '1 1 280px', minWidth: 0, display: 'flex', gap: 12 }}>
        {b.cover ? (
          <img src={b.cover} alt="" style={{ width: 64, height: 94, borderRadius: 4, objectFit: 'cover', background: 'var(--fill)', flexShrink: 0 }} />
        ) : (
          <div style={{ width: 64, height: 94, borderRadius: 4, background: 'var(--fill)', flexShrink: 0 }} />
        )}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Link href={`/books/${b.id}`} style={{ color: 'var(--text)', fontWeight: 500 }}>
            {b.title}
          </Link>
          {rows.map(([label, get]) => (
            <div key={label}>{field(label, get(b), get(other))}</div>
          ))}
          <div className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>
            {count(b.readers, 'reader')} · {count(b.clips, 'clip')} · {count(b.reviews, 'review')} · added {fmtDate(b.created_at)}
            {b.added_by ? ` by @${b.added_by}` : ''}
          </div>
          <div>
            <button className="btn sm" disabled={pending} onClick={() => keep(b, other)}>
              Keep this
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="card" style={{ padding: 14 }}>
      {error ? <div className="error-banner" style={{ marginBottom: 10 }}>{error}</div> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        {side(pair.a, pair.b)}
        {side(pair.b, pair.a)}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <span className="chip" title="Similarity of the two titles">{Math.round(pair.score * 100)}%</span>
          <button className="btn sm" disabled={pending} onClick={() => run(() => markNotDuplicates('book', pair.a.id, pair.b.id))}>
            Not duplicates
          </button>
        </div>
      </div>
    </div>
  );
}
