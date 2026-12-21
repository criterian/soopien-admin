'use client';

import { useMemo, useRef, useState } from 'react';
import {
  addFilmSuggestionsBatch,
  loadFilmSuggestions,
  moreFilmSuggestions,
  rejectFilmSuggestions,
  saveFilmSuggestionsPerDay,
  type FilmSuggestion,
  type SuggestionsState,
} from './actions';

const SOURCE_LABEL: Record<FilmSuggestion['source'], string> = {
  tmdb_popular: 'Popular',
  tmdb_top_rated: 'Top rated',
  tmdb_popular_tr: 'Turkish · popular',
  tmdb_top_rated_tr: 'Turkish · top rated',
};

type Filter = 'all' | 'turkish' | 'other';

export function FilmSuggestions({ initial }: { initial: SuggestionsState }) {
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initial.buildError);
  const [failed, setFailed] = useState<{ id: string; title: string; reason: string }[]>([]);
  const [perDay, setPerDay] = useState(String(initial.perDay));
  const [more, setMore] = useState(String(initial.perDay || 50));
  const stop = useRef(false);

  const visible = useMemo(
    () =>
      state.pending.filter((s) =>
        filter === 'all' ? true : filter === 'turkish' ? s.source.endsWith('_tr') : !s.source.endsWith('_tr'),
      ),
    [state.pending, filter],
  );
  const turkishCount = state.pending.filter((s) => s.source.endsWith('_tr')).length;
  const selectedVisible = visible.filter((s) => selected.has(s.id));
  const allVisibleSelected = visible.length > 0 && selectedVisible.length === visible.length;

  const removeIds = (ids: string[]) => {
    const gone = new Set(ids);
    setState((s) => ({ ...s, pending: s.pending.filter((x) => !gone.has(x.id)) }));
    setSelected((sel) => new Set([...sel].filter((id) => !gone.has(id))));
  };

  async function refresh() {
    const r = await loadFilmSuggestions();
    if (r.data) setState(r.data);
    else if (r.error) setError(r.error);
  }

  async function add(ids: string[]) {
    if (!ids.length) return;
    stop.current = false;
    setError(null);
    setMessage(null);
    let added = 0;
    const fails: typeof failed = [];
    try {
      for (let i = 0; i < ids.length && !stop.current; i += 10) {
        setBusy(`Adding… ${added} of ${ids.length}`);
        const chunk = ids.slice(i, i + 10);
        const r = await addFilmSuggestionsBatch(chunk);
        if ('error' in r) {
          setError(r.error ?? 'Add failed');
          break;
        }
        added += r.added.length;
        fails.push(...r.failed);
        removeIds([...r.added.map((a) => a.id), ...r.failed.map((f) => f.id)]);
      }
    } finally {
      setBusy(null);
      setFailed((f) => [...f, ...fails]);
      setMessage(
        `${added} added${fails.length ? `, ${fails.length} failed` : ''}. Their synopsis and translations are written in the background, two films at a time.`,
      );
      await refresh();
    }
  }

  async function reject(ids: string[]) {
    if (!ids.length) return;
    setBusy('Rejecting…');
    setError(null);
    const r = await rejectFilmSuggestions(ids);
    setBusy(null);
    if ('error' in r) return setError(r.error ?? 'Reject failed');
    removeIds(ids);
    setState((s) => ({ ...s, rejectedToday: s.rejectedToday + r.rejected }));
  }

  async function getMore() {
    const n = Number(more);
    if (!Number.isFinite(n) || n < 1) return;
    setBusy('Fetching suggestions…');
    setError(null);
    const r = await moreFilmSuggestions(n);
    setBusy(null);
    if ('error' in r) return setError(r.error ?? 'Failed');
    setMessage(r.built ? `${r.built} new suggestions.` : 'TMDB lists have nothing new left for now.');
    await refresh();
  }

  async function savePerDay() {
    const n = Number(perDay);
    if (!Number.isFinite(n) || n < 0) return;
    const r = await saveFilmSuggestionsPerDay(n);
    if ('error' in r) return setError(r.error ?? 'Save failed');
    setPerDay(String(r.perDay));
    setState((s) => ({ ...s, perDay: r.perDay }));
    setMessage(`Saved: ${r.perDay} new films a day, from tomorrow's list.`);
  }

  const toggle = (id: string) =>
    setSelected((sel) => {
      const next = new Set(sel);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div>
      <div className="card" style={{ padding: 14, marginBottom: 16, fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <span>
          <strong>{state.pending.length}</strong> waiting · {state.addedToday} added today · {state.rejectedToday} rejected today ·{' '}
          {state.addedTotal} added in all
          {state.copyBacklog > 0 ? <span className="muted"> · copy queue: {state.copyBacklog} films</span> : null}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="muted">New a day</span>
          <input
            className="search-input"
            style={{ width: 70 }}
            type="number"
            min={0}
            max={state.maxPerDay}
            value={perDay}
            onChange={(e) => setPerDay(e.target.value)}
          />
          <button type="button" className="btn sm" onClick={savePerDay} disabled={!!busy || Number(perDay) === state.perDay}>
            Save
          </button>
        </span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            className="search-input"
            style={{ width: 70 }}
            type="number"
            min={1}
            max={state.maxPerDay}
            value={more}
            onChange={(e) => setMore(e.target.value)}
          />
          <button type="button" className="btn sm" onClick={getMore} disabled={!!busy}>
            Get more now
          </button>
        </span>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        {(['all', 'other', 'turkish'] as Filter[]).map((f) => (
          <button key={f} type="button" className={`btn sm${filter === f ? ' primary' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? `All (${state.pending.length})` : f === 'turkish' ? `Turkish (${turkishCount})` : `Others (${state.pending.length - turkishCount})`}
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
          {busy?.startsWith('Adding') ? (
            <button type="button" className="btn sm" onClick={() => (stop.current = true)}>
              Stop after this batch
            </button>
          ) : null}
          <button
            type="button"
            className="btn sm primary"
            disabled={!!busy || !selectedVisible.length}
            onClick={() => add(selectedVisible.map((s) => s.id))}
          >
            Add selected ({selectedVisible.length})
          </button>
          <button
            type="button"
            className="btn sm danger"
            disabled={!!busy || !selectedVisible.length}
            onClick={() => reject(selectedVisible.map((s) => s.id))}
          >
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
        <div className="empty">Nothing waiting. Tomorrow&apos;s list comes the first time you open this page tomorrow, or press Get more now.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
          {visible.map((s) => {
            const on = selected.has(s.id);
            return (
              <div
                key={s.id}
                className="card"
                style={{ padding: 0, overflow: 'hidden', outline: on ? '2px solid var(--accent, #4f7cff)' : 'none', display: 'flex', flexDirection: 'column' }}
              >
                <button
                  type="button"
                  onClick={() => toggle(s.id)}
                  title={s.overview ?? undefined}
                  style={{ position: 'relative', padding: 0, border: 0, background: '#111', cursor: 'pointer', aspectRatio: '2 / 3' }}
                >
                  {s.poster_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.poster_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  ) : null}
                  <input
                    type="checkbox"
                    checked={on}
                    readOnly
                    style={{ position: 'absolute', top: 8, left: 8, width: 18, height: 18, pointerEvents: 'none' }}
                  />
                  <span className="chip" style={{ position: 'absolute', top: 8, right: 8 }}>
                    {SOURCE_LABEL[s.source]}
                  </span>
                </button>
                <div style={{ padding: 10, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                  <a
                    href={`https://www.themoviedb.org/${s.external_id.replace(':', '/')}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontWeight: 600, lineHeight: 1.3 }}
                  >
                    {s.title}
                  </a>
                  {s.original_title && s.original_title !== s.title ? <span className="muted">{s.original_title}</span> : null}
                  <span className="muted">
                    {s.year ?? '—'} · ★ {s.vote_average ?? '—'} <span style={{ opacity: 0.7 }}>({s.vote_count?.toLocaleString('tr-TR') ?? 0})</span>
                    {s.language ? ` · ${s.language.toUpperCase()}` : ''}
                  </span>
                  <span style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                    <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => add([s.id])}>
                      Add
                    </button>
                    <button type="button" className="btn sm" disabled={!!busy} onClick={() => reject([s.id])}>
                      Reject
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
