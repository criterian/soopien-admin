'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createBook, extractBookFromUrl } from '../books/actions';
import {
  loadBookSuggestions,
  markBookSuggestionAdded,
  moreBookSuggestions,
  rejectBookSuggestions,
  saveBookSuggestionsPerDay,
  type BookSuggestion,
  type BookSuggestionsState,
} from './actions';

type Filter = 'all' | 'edition' | 'noedition' | 'turkish';
type Draft = NonNullable<Awaited<ReturnType<typeof extractBookFromUrl>>['draft']>;

/** A shop search in the admin's own browser; nothing is fetched from the shop here. */
const shopSearch = (s: BookSuggestion) =>
  `https://www.google.com/search?q=${encodeURIComponent(`site:idefix.com ${s.title} ${s.author ?? ''}`)}`;

export function BookSuggestions() {
  const [state, setState] = useState<BookSuggestionsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; title: string; reason: string }[]>([]);
  const [perDay, setPerDay] = useState('');
  const [more, setMore] = useState('50');
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [draft, setDraft] = useState<{ id: string; draft: Draft } | null>(null);
  const stop = useRef(false);

  async function refresh() {
    const r = await loadBookSuggestions();
    if (r.data) {
      setState(r.data);
      setPerDay((p) => p || String(r.data!.perDay));
      if (r.data.buildError) setError(`Today's list could not be built: ${r.data.buildError}`);
    } else if (r.error) setError(r.error);
  }

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, []);

  const pending = state?.pending ?? [];
  const visible = useMemo(
    () =>
      pending.filter((s) =>
        filter === 'all'
          ? true
          : filter === 'edition'
            ? !!s.edition
            : filter === 'noedition'
              ? !s.edition
              : s.source === 'wd_turkish',
      ),
    [pending, filter],
  );
  const withEdition = pending.filter((s) => s.edition).length;
  const turkishCount = pending.filter((s) => s.source === 'wd_turkish').length;
  const selectedVisible = visible.filter((s) => selected.has(s.id));
  const allVisibleSelected = visible.length > 0 && selectedVisible.length === visible.length;

  const removeIds = (ids: string[]) => {
    const gone = new Set(ids);
    setState((s) => (s ? { ...s, pending: s.pending.filter((x) => !gone.has(x.id)) } : s));
    setSelected((sel) => new Set([...sel].filter((id) => !gone.has(id))));
  };

  /** Add one suggestion's book; returns an error message or null. */
  async function addOne(s: BookSuggestion, from?: Draft): Promise<string | null> {
    const e = s.edition;
    const input = from
      ? {
          title: from.title || s.title,
          author: from.author ?? s.author ?? undefined,
          isbn: from.isbn ?? undefined,
          publisher: from.publisher,
          pageCount: from.pageCount,
          language: from.language,
          synopsis: from.synopsis,
          coverFrontUrl: from.coverUrl,
        }
      : e
        ? {
            title: s.title,
            author: s.author ?? e.author ?? undefined,
            isbn: e.isbn,
            publisher: e.publisher,
            pageCount: e.pageCount,
            language: 'tr',
            coverFrontUrl: e.coverUrl,
          }
        : null;
    if (!input) return 'no edition: paste a shop link';
    const r = await createBook(input);
    if ('error' in r && r.error) return r.error;
    if (!('bookId' in r) || !r.bookId) return 'no book id';
    const m = await markBookSuggestionAdded(s.id, r.bookId);
    if ('error' in m && m.error) return m.error;
    return null;
  }

  async function addSelected() {
    const list = selectedVisible.filter((s) => s.edition);
    const skipped = selectedVisible.length - list.length;
    if (!list.length) {
      setError('None of the selected have a Turkish edition yet: paste a shop link on each.');
      return;
    }
    stop.current = false;
    setError(null);
    setMessage(null);
    let added = 0;
    const fails: typeof failed = [];
    try {
      for (const s of list) {
        if (stop.current) break;
        setBusy(`Adding… ${added + fails.length} of ${list.length}`);
        const err = await addOne(s);
        if (err) fails.push({ id: s.id, title: s.title, reason: err });
        else {
          added++;
          removeIds([s.id]);
        }
      }
    } finally {
      setBusy(null);
      setFailed((f) => [...f, ...fails]);
      setMessage(
        `${added} added${fails.length ? `, ${fails.length} failed` : ''}${skipped ? `; ${skipped} selected had no edition and were left` : ''}. Their search copy is written in the background.`,
      );
      await refresh();
    }
  }

  async function addSingle(s: BookSuggestion, from?: Draft) {
    setBusy(`Adding ${s.title}…`);
    setError(null);
    const err = await addOne(s, from);
    setBusy(null);
    if (err) return setError(`${s.title}: ${err}`);
    removeIds([s.id]);
    setDraft(null);
    setLinkFor(null);
    setLink('');
    setState((st) => (st ? { ...st, addedToday: st.addedToday + 1, addedTotal: st.addedTotal + 1 } : st));
  }

  async function readLink(s: BookSuggestion) {
    setBusy('Reading the link…');
    setError(null);
    const r = await extractBookFromUrl(link);
    setBusy(null);
    if (r.error || !r.draft) return setError(r.error ?? 'Could not read the link');
    setDraft({ id: s.id, draft: r.draft });
  }

  async function reject(ids: string[]) {
    if (!ids.length) return;
    setBusy('Rejecting…');
    setError(null);
    const r = await rejectBookSuggestions(ids);
    setBusy(null);
    if ('error' in r) return setError(r.error ?? 'Reject failed');
    removeIds(ids);
    setState((s) => (s ? { ...s, rejectedToday: s.rejectedToday + r.rejected } : s));
  }

  async function getMore() {
    const n = Number(more);
    if (!Number.isFinite(n) || n < 1) return;
    setBusy('Finding works and their Turkish editions… (up to a minute)');
    setError(null);
    const r = await moreBookSuggestions(n);
    setBusy(null);
    if ('error' in r) return setError(r.error ?? 'Failed');
    setMessage(r.built ? `${r.built} new suggestions.` : 'Nothing new left in the lists for now.');
    await refresh();
  }

  async function savePerDay() {
    const n = Number(perDay);
    if (!Number.isFinite(n) || n < 0) return;
    const r = await saveBookSuggestionsPerDay(n);
    if ('error' in r) return setError(r.error ?? 'Save failed');
    setPerDay(String(r.perDay));
    setState((s) => (s ? { ...s, perDay: r.perDay } : s));
    setMessage(`Saved: ${r.perDay} new books a day, from tomorrow's list.`);
  }

  const toggle = (id: string) =>
    setSelected((sel) => {
      const next = new Set(sel);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (loading) {
    return <div className="muted">Loading… The first visit of the day builds today&apos;s list: finding works and their Turkish editions takes up to a minute.</div>;
  }
  if (!state) return <div className="error-banner">{error ?? 'Could not load suggestions.'}</div>;

  return (
    <div>
      <div className="card" style={{ padding: 14, marginBottom: 16, fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <span>
          <strong>{pending.length}</strong> waiting ({withEdition} with a Turkish edition found) · {state.addedToday} added today ·{' '}
          {state.rejectedToday} rejected today · {state.addedTotal} added in all
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="muted">New a day</span>
          <input className="search-input" style={{ width: 70 }} type="number" min={0} max={state.maxPerDay} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
          <button type="button" className="btn sm" onClick={savePerDay} disabled={!!busy || Number(perDay) === state.perDay}>
            Save
          </button>
        </span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input className="search-input" style={{ width: 70 }} type="number" min={1} max={state.maxPerDay} value={more} onChange={(e) => setMore(e.target.value)} />
          <button type="button" className="btn sm" onClick={getMore} disabled={!!busy}>
            Get more now
          </button>
        </span>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        {(
          [
            ['all', `All (${pending.length})`],
            ['edition', `Edition found (${withEdition})`],
            ['noedition', `Needs a link (${pending.length - withEdition})`],
            ['turkish', `Turkish (${turkishCount})`],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <button key={f} type="button" className={`btn sm${filter === f ? ' primary' : ''}`} onClick={() => setFilter(f)}>
            {label}
          </button>
        ))}
        <label style={{ marginLeft: 12, display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={() =>
              setSelected((sel) => {
                const next = new Set(sel);
                for (const s of visible) {
                  if (allVisibleSelected) next.delete(s.id);
                  else next.add(s.id);
                }
                return next;
              })
            }
          />
          Select all shown
        </label>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {busy?.startsWith('Adding…') ? (
            <button type="button" className="btn sm" onClick={() => (stop.current = true)}>
              Stop
            </button>
          ) : null}
          <button type="button" className="btn sm primary" disabled={!!busy || !selectedVisible.some((s) => s.edition)} onClick={addSelected}>
            Add selected with edition ({selectedVisible.filter((s) => s.edition).length})
          </button>
          <button type="button" className="btn sm danger" disabled={!!busy || !selectedVisible.length} onClick={() => reject(selectedVisible.map((s) => s.id))}>
            Reject selected
          </button>
        </span>
      </div>

      {busy ? <div className="muted" style={{ marginBottom: 10 }}>{busy}</div> : null}
      {message ? <div className="muted" style={{ marginBottom: 10 }}>{message}</div> : null}
      {error ? <div className="error-banner" style={{ marginBottom: 10 }}>{error}</div> : null}
      {failed.length > 0 && (
        <details style={{ marginBottom: 10, fontSize: 13 }}>
          <summary className="muted">{failed.length} could not be added</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {failed.map((f) => (
              <li key={f.id}>
                {f.title} <span className="muted">({f.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {visible.length === 0 ? (
        <div className="empty">Nothing here. Tomorrow&apos;s list comes the first time you open this tab tomorrow, or press Get more now.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
          {visible.map((s) => {
            const on = selected.has(s.id);
            const e = s.edition;
            const d = draft?.id === s.id ? draft.draft : null;
            return (
              <div
                key={s.id}
                className="card"
                style={{ padding: 0, overflow: 'hidden', outline: on ? '2px solid var(--accent, #4f7cff)' : 'none', display: 'flex', flexDirection: 'column' }}
              >
                <button
                  type="button"
                  onClick={() => toggle(s.id)}
                  style={{ position: 'relative', padding: 0, border: 0, background: '#1a1a1a', cursor: 'pointer', height: 170 }}
                >
                  {s.poster_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.poster_url} alt="" loading="lazy" style={{ height: '100%', maxWidth: '100%', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
                  ) : (
                    <span className="muted" style={{ fontSize: 12 }}>
                      no cover
                    </span>
                  )}
                  <input type="checkbox" checked={on} readOnly style={{ position: 'absolute', top: 8, left: 8, width: 18, height: 18, pointerEvents: 'none' }} />
                  <span className="chip" style={{ position: 'absolute', top: 8, right: 8 }}>
                    {s.source === 'wd_turkish' ? 'Turkish' : 'World'}
                  </span>
                </button>
                <div style={{ padding: 10, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                  <a href={`https://www.wikidata.org/wiki/${s.external_id.slice(3)}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600, lineHeight: 1.3 }}>
                    {s.title}
                  </a>
                  {s.original_title ? <span className="muted">{s.original_title}</span> : null}
                  <span className="muted">
                    {s.author ?? '—'}
                    {s.year ? ` · ${s.year}` : ''}
                    {s.sitelinks ? ` · ${s.sitelinks} Wikipedias` : ''}
                  </span>
                  {e ? (
                    <span style={{ fontSize: 12 }}>
                      Edition: {e.publisher ?? 'publisher ?'}
                      {e.year ? `, ${e.year}` : ''} · {e.isbn}
                      {e.pageCount ? ` · ${e.pageCount} p.` : ''} <span className="muted">({e.source === 'google' ? 'Google Books' : 'Open Library'})</span>
                    </span>
                  ) : (
                    <span className="muted" style={{ fontSize: 12 }}>
                      No Turkish edition found.{' '}
                      <a href={shopSearch(s)} target="_blank" rel="noreferrer">
                        Search idefix
                      </a>
                    </span>
                  )}

                  {linkFor === s.id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      <input
                        className="search-input"
                        placeholder="Paste a shop link"
                        value={link}
                        onChange={(ev) => setLink(ev.target.value)}
                        style={{ width: '100%' }}
                      />
                      {d ? (
                        <span style={{ fontSize: 12 }}>
                          {d.title} · {d.author ?? '—'} · {d.publisher ?? '—'} · {d.isbn ?? 'no ISBN'}
                          {d.note ? <span className="muted"> ({d.note})</span> : null}
                        </span>
                      ) : null}
                      <span style={{ display: 'flex', gap: 6 }}>
                        {d ? (
                          <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => addSingle(s, d)}>
                            Add this edition
                          </button>
                        ) : (
                          <button type="button" className="btn sm primary" disabled={!!busy || !link.trim()} onClick={() => readLink(s)}>
                            Read link
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            setLinkFor(null);
                            setLink('');
                            setDraft(null);
                          }}
                        >
                          Cancel
                        </button>
                      </span>
                    </div>
                  ) : (
                    <span style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, flexWrap: 'wrap' }}>
                      {e ? (
                        <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => addSingle(s)}>
                          Add
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn sm"
                        disabled={!!busy}
                        onClick={() => {
                          setLinkFor(s.id);
                          setLink('');
                          setDraft(null);
                        }}
                      >
                        {e ? 'Other edition' : 'Paste link'}
                      </button>
                      <button type="button" className="btn sm" disabled={!!busy} onClick={() => reject([s.id])}>
                        Reject
                      </button>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
