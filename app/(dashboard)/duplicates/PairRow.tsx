'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { CatalogKind, DuplicatePair } from '@/lib/catalog';
import { markNotDuplicates, mergeEntities } from './actions';

const refsLabel = (kind: CatalogKind, n: number) =>
  kind === 'author' ? `${n} credit${n === 1 ? '' : 's'}` : `${n} book${n === 1 ? '' : 's'}`;

export function PairRow({ kind, pair }: { kind: CatalogKind; pair: DuplicatePair }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const base = kind === 'author' ? '/authors' : '/publishers';

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if ('error' in res && res.error) setError(res.error);
      else router.refresh();
    });
  };

  const side = (id: string, name: string, refs: number, other: string, otherName: string) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <Link href={`${base}/${id}`} style={{ color: 'var(--text)', fontWeight: 500 }}>
        {name}
      </Link>
      <div className="muted" style={{ fontSize: 12, margin: '2px 0 8px' }}>
        {refsLabel(kind, refs)}
      </div>
      <button
        className="btn sm"
        disabled={pending}
        title={`"${otherName}" is merged into this one and removed`}
        onClick={() => run(() => mergeEntities(kind, id, other))}
      >
        Keep this
      </button>
    </div>
  );

  return (
    <div className="card" style={{ padding: 14 }}>
      {error ? <div className="error-banner" style={{ marginBottom: 10 }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        {side(pair.a_id, pair.a_name, pair.a_refs, pair.b_id, pair.b_name)}
        {side(pair.b_id, pair.b_name, pair.b_refs, pair.a_id, pair.a_name)}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <span className="chip" title="Similarity of the two names">{Math.round(pair.score * 100)}%</span>
          <button className="btn sm" disabled={pending} onClick={() => run(() => markNotDuplicates(kind, pair.a_id, pair.b_id))}>
            Not duplicates
          </button>
        </div>
      </div>
    </div>
  );
}
