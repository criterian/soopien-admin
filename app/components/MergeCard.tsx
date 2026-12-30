'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { mergeEntities } from '../(dashboard)/duplicates/actions';
import type { Alias, MergeKind } from '@/lib/catalog';

/**
 * "Merge into…" for an author, publisher or book page: covers the matches no rule can
 * see (YKY ↔ Yapı Kredi). This record is removed; its books/films, its empty
 * fields and its name (as an alias) go to the one picked.
 */
export function MergeCard({
  kind,
  id,
  name,
  options,
  aliases,
}: {
  kind: MergeKind;
  id: string;
  name: string;
  options: { id: string; name: string }[];
  aliases: Alias[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const listId = `merge-${kind}-options`;

  const others = useMemo(() => options.filter((o) => o.id !== id), [options, id]);
  const match = others.find((o) => o.name === target.trim()) ?? null;
  const base = kind === 'author' ? '/authors' : kind === 'publisher' ? '/publishers' : '/books';

  function merge() {
    if (!match) return;
    if (!window.confirm(`Merge “${name}” into “${match.name}”? This record is removed and its links move over.`)) return;
    setError(null);
    start(async () => {
      const res = await mergeEntities(kind, match.id, id);
      if ('error' in res && res.error) setError(res.error);
      else router.push(`${base}/${match.id}`);
    });
  }

  return (
    <div className="card" style={{ padding: 18 }}>
      <h2 style={{ fontSize: 15, marginBottom: 6 }}>Merge into…</h2>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        For a duplicate under another name. This record is removed; everything linked to it moves to the one you pick.
      </div>
      {error ? <div className="error-banner" style={{ marginBottom: 8 }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          list={listId}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder={kind === 'author' ? 'Search people…' : kind === 'publisher' ? 'Search publishers…' : 'Search title, author or ISBN…'}
          style={{ flex: 1, minWidth: 0 }}
        />
        <datalist id={listId}>
          {others.map((o) => (
            <option key={o.id} value={o.name} />
          ))}
        </datalist>
        <button className="btn sm" disabled={pending || !match} onClick={merge}>
          {pending ? 'Merging…' : 'Merge'}
        </button>
      </div>

      <h2 style={{ fontSize: 15, margin: '16px 0 6px' }}>{kind === 'book' ? 'Other ISBNs' : 'Other spellings'}</h2>
      {aliases.length === 0 ? (
        <div className="muted" style={{ fontSize: 12 }}>{kind === 'book' ? 'None yet. ISBNs of merged books show up here and still match when scanned.' : 'None yet. Merged names show up here and match on import.'}</div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {aliases.map((a) => (
            <span key={a.alias_key} className="chip">
              {a.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
